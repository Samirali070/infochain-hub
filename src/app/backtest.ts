/** Deterministic candle simulation, not GMX fills, wallet permissions or a trading recommendation. */
import {assessStrategy,closedCandles,frameMs,parseStrategyProposal,type Candle,type Strategy,type CandleFrames} from "./strategyEngine.ts";

export type Ohlc=Candle & {open:number;high:number;low:number};
export type BacktestSettings={balance:number;collateral:number;leverage:number;stopPct:number;targetPct:number;maxBars:number;feeBps:number;slippageBps:number;breakEvenAfterPct?:number;trailPct?:number};
export const defaultBacktestSettings:BacktestSettings={balance:1000,collateral:100,leverage:1,stopPct:2,targetPct:4,maxBars:24,feeBps:10,slippageBps:5,breakEvenAfterPct:0,trailPct:0};
export type ExitReason="STOP"|"TARGET"|"TIME"|"END"|"MARGIN";
export type SimTrade={entryAt:number;exitBar:number;entryPrice:number;exitPrice:number;notional:number;netPnl:number;fees:number;reason:ExitReason;bars:number};
type EquityPoint={timestamp:number;equity:number};
export type BacktestResult={
  settings:BacktestSettings;from:number;to:number;received:number;completed:number;evaluated:number;signals:number;skippedCapital:number;
  trades:SimTrade[];equity:EquityPoint[];endingBalance:number;netPnl:number;returnPct:number;winRate:number|null;maxDrawdownPct:number;profitFactor:number|null;fees:number;
};
const range=(n:unknown,min:number,max:number)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
export function validateBacktestSettings(s:BacktestSettings,direction:Strategy["direction"]):BacktestSettings{
  if(!s||!range(s.balance,1,1e7)||!range(s.collateral,0.01,1e6)||s.collateral>s.balance||
    !range(s.leverage,1,10)||!range(s.stopPct,0.01,90)||!range(s.targetPct,0.01,direction==="SHORT"?99:500)||
    !range(s.maxBars,1,1000)||!Number.isInteger(s.maxBars)||!range(s.feeBps,0,100)||!range(s.slippageBps,0,500)||
    s.collateral*s.leverage>1e6||!range(s.breakEvenAfterPct===undefined?0:s.breakEvenAfterPct,0,90)||!range(s.trailPct===undefined?0:s.trailPct,0,90))throw new Error("Invalid simulation settings. Check balance, collateral, leverage, exits and costs.");
  return {...s};
}
function price(value:unknown){
  const n=typeof value==="string"&&value.trim()!==""?Number(value):value;
  if(!range(n,1e-8,1e12))throw new Error("Invalid OHLC price.");
  return n as number;
}
/** Reuse the signal engine's timestamp, freshness, continuity and completed-bar checks.
 * No inferred open/high/low; missing data blocks the simulation. */
export function completedOhlc(raw:unknown,timeframe:Strategy["timeframe"],now:number):Ohlc[]{
  const closed=closedCandles(raw,timeframe,now);
  const rows=raw as Record<string,unknown>[];
  const byTime=new Map(rows.map(r=>[Number(r.timestamp)<1e12?Number(r.timestamp)*1000:Number(r.timestamp),r]));
  return closed.map(c=>{
    const row=byTime.get(c.timestamp)!;
    const open=price(row.open),high=price(row.high),low=price(row.low),close=price(c.close);
    if(low>Math.min(open,close)||high<Math.max(open,close)||low>high)throw new Error("Inconsistent OHLC candle.");
    return {timestamp:c.timestamp,open,high,low,close};
  });
}
export type SimPosition={entryAt:number;entryIndex:number;entryPrice:number;quantity:number;notional:number;entryFee:number;stop:number;target:number;marginTrigger:number};
const exitFill=(raw:number,side:number,slippage:number)=>raw*(1-side*slippage);
export function closeValue(p:SimPosition,raw:number,side:number,slippage:number,fee:number,collateral:number){
  const fill=exitFill(raw,side,slippage);
  const exitFee=fill*p.quantity*fee;
  const uncapped=(fill-p.entryPrice)*p.quantity*side-exitFee;
  // Isolated collateral exhaustion approximation, not the GMX liquidation formula.
  return {fill,exitFee,pnl:Math.max(-collateral,uncapped),exhausted:uncapped<=-collateral+1e-8};
}
export function trigger(p:SimPosition,b:Ohlc,side:number):{raw:number;reason:ExitReason}|null{
  const adverse=(value:number,level:number)=>side===1?value<=level:value>=level;
  const favorable=(value:number,level:number)=>side===1?value>=level:value<=level;
  // Gaps through stops/margin levels are filled at the bar open, not the desired stop.
  if(adverse(b.open,p.marginTrigger))return {raw:b.open,reason:"MARGIN"};
  if(adverse(b.open,p.stop))return {raw:b.open,reason:"STOP"};
  if(favorable(b.open,p.target))return {raw:p.target,reason:"TARGET"};
  const worst=side===1?b.low:b.high,best=side===1?b.high:b.low;
  // Nearest adverse trigger wins. If both favorable and adverse touched, assume adverse first.
  const marginFirst=side===1?p.marginTrigger>=p.stop:p.marginTrigger<=p.stop;
  if(marginFirst&&adverse(worst,p.marginTrigger))return {raw:p.marginTrigger,reason:"MARGIN"};
  if(adverse(worst,p.stop))return {raw:p.stop,reason:"STOP"};
  if(adverse(worst,p.marginTrigger))return {raw:p.marginTrigger,reason:"MARGIN"};
  if(favorable(best,p.target))return {raw:p.target,reason:"TARGET"};
  return null;
}
/** Update the protective stop only after a completed candle survived existing exits.
 * Applies on the next candle, never retroactive intrabar. Gross entry break-even excludes costs. */
export function managedStop(p:SimPosition,close:number,side:number,cfg:BacktestSettings):SimPosition{
  const favorable=(close/p.entryPrice-1)*100*side;
  const be=cfg.breakEvenAfterPct??0,trail=cfg.trailPct??0;
  let stop=p.stop;
  const tighten=(level:number)=>{stop=side===1?Math.max(stop,level):Math.min(stop,level);};
  if(be>0&&favorable>=be-1e-10)tighten(p.entryPrice);
  if(trail>0&&favorable>=trail-1e-10)tighten(close*(1-side*trail/100));
  return stop===p.stop?p:{...p,stop};
}
export function runBacktest(raw:unknown,strategy:Strategy,input:BacktestSettings,now=Date.now(),higher:CandleFrames={}):BacktestResult{
  const s=parseStrategyProposal({strategy,reason:"Simulation"}).strategy!;
  const cfg=validateBacktestSettings(input,s.direction);
  const candles=completedOhlc(raw,s.timeframe,now);
  const scan=assessStrategy(s,candles,higher);
  const first=candles.length-scan.history.length;
  const matched=new Set(scan.history.filter(b=>b.matched).map(b=>b.timestamp));
  const side=s.direction==="LONG"?1:-1,fee=cfg.feeBps/10000,slippage=cfg.slippageBps/10000;
  const interval=frameMs[s.timeframe],notional=cfg.collateral*cfg.leverage;
  let cash=cfg.balance,position:SimPosition|null=null,skippedCapital=0;
  let peak=cash,maxDrawdownPct=0;
  const equity:EquityPoint[]=[{timestamp:candles[first].timestamp,equity:cash}],trades:SimTrade[]=[];
  for(let i=first;i<candles.length;i++){
    const b=candles[i];
    // Signal only known at the preceding close; entries always use the next open.
    if(!position&&i>first&&matched.has(candles[i-1].timestamp)){
      const entryFee=notional*fee;
      if(cash>=cfg.collateral+entryFee){
        const entryPrice=b.open*(1+side*slippage),quantity=notional/entryPrice;
        const marginFill=side===1?(entryPrice-cfg.collateral/quantity)/(1-fee):(entryPrice+cfg.collateral/quantity)/(1+fee);
        position={entryAt:b.timestamp,entryIndex:i,entryPrice,quantity,notional,entryFee,
          stop:entryPrice*(1-side*cfg.stopPct/100),target:entryPrice*(1+side*cfg.targetPct/100),
          marginTrigger:marginFill/(1-side*slippage)};
        cash-=entryFee;
      }else skippedCapital++;
    }
    if(position){
      const p=position,bars=i-p.entryIndex+1;
      const decision=trigger(p,b,side)??(bars>=cfg.maxBars?{raw:b.close,reason:"TIME" as const}:i===candles.length-1?{raw:b.close,reason:"END" as const}:null);
      if(decision){
        const v=closeValue(p,decision.raw,side,slippage,fee,cfg.collateral);
        cash=Math.max(0,cash+v.pnl);
        trades.push({entryAt:p.entryAt,exitBar:b.timestamp,entryPrice:p.entryPrice,exitPrice:v.fill,notional:p.notional,
          netPnl:v.pnl-p.entryFee,fees:p.entryFee+v.exitFee,reason:v.exhausted?"MARGIN":decision.reason,bars});
        position=null;
      }else position=managedStop(p,b.close,side,cfg);
    }
    const value=position?cash+closeValue(position,b.close,side,slippage,fee,cfg.collateral).pnl:cash;
    const marked=Math.max(0,value);
    peak=Math.max(peak,marked);
    maxDrawdownPct=Math.max(maxDrawdownPct,(peak-marked)/peak*100);
    equity.push({timestamp:b.timestamp+interval,equity:marked});
  }
  const netPnl=cash-cfg.balance;
  const gains=trades.reduce((n,t)=>n+Math.max(0,t.netPnl),0),losses=trades.reduce((n,t)=>n+Math.max(0,-t.netPnl),0);
  return {settings:cfg,from:candles[first].timestamp,to:candles.at(-1)!.timestamp+interval,received:(raw as unknown[]).length,completed:candles.length,evaluated:scan.history.length,
    signals:scan.matches,skippedCapital,trades,equity,endingBalance:cash,netPnl,returnPct:netPnl/cfg.balance*100,
    winRate:trades.length?trades.filter(t=>t.netPnl>0).length/trades.length*100:null,
    maxDrawdownPct,profitFactor:losses>0?gains/losses:null,fees:trades.reduce((n,t)=>n+t.fees,0)};
}
