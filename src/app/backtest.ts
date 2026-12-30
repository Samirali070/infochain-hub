/** Deterministic candle simulation, not GMX fills, wallet permissions or a trading recommendation. */
import {assessStrategy,closedCandles,frameMs,parseStrategyProposal,type Candle,type Strategy,type CandleFrames} from "./strategyEngine.ts";

export type Ohlc=Candle & {open:number;high:number;low:number};
export type BacktestSettings={balance:number;collateral:number;leverage:number;stopPct:number;targetPct:number;maxBars:number;feeBps:number;slippageBps:number;breakEvenAfterPct?:number;trailPct?:number;entryMode?:"SINGLE"|"DCA"|"GRID";entryCount?:number;entryIntervalBars?:number;gridStepPct?:number;partialTargetPct?:number;partialClosePct?:number};
export const defaultBacktestSettings:BacktestSettings={balance:1000,collateral:100,leverage:1,stopPct:2,targetPct:4,maxBars:24,feeBps:10,slippageBps:5,breakEvenAfterPct:0,trailPct:0,entryMode:"SINGLE",entryCount:3,entryIntervalBars:2,gridStepPct:.5,partialTargetPct:0,partialClosePct:50};
export type ExitReason="STOP"|"TARGET"|"TIME"|"END"|"MARGIN";
export type PartialExit={bar:number;price:number;netPnl:number;fees:number;notional:number};
export type SimTrade={entryAt:number;exitBar:number;entryPrice:number;exitPrice:number;notional:number;netPnl:number;fees:number;reason:ExitReason;bars:number;entries?:number;partial?:PartialExit};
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
  const mode=s.entryMode===undefined?"SINGLE":s.entryMode;
  const count=s.entryCount===undefined?3:s.entryCount,interval=s.entryIntervalBars===undefined?2:s.entryIntervalBars,grid=s.gridStepPct===undefined?.5:s.gridStepPct;
  const partial=s.partialTargetPct===undefined?0:s.partialTargetPct, fraction=s.partialClosePct===undefined?50:s.partialClosePct;
  if(!["SINGLE","DCA","GRID"].includes(mode)||!Number.isInteger(count)||!range(count,2,5)||!Number.isInteger(interval)||!range(interval,1,100)||!range(grid,.01,30)||
    (mode==="GRID"&&grid*(count-1)>=s.stopPct)||!range(partial,0,s.targetPct)||partial===s.targetPct||!range(fraction,1,99))
    throw new Error("Invalid ladder or partial exit. Grid levels must be inside the initial stop; partial target must precede final target.");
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
export type SimPosition={entryAt:number;entryIndex:number;entryPrice:number;quantity:number;notional:number;entryFee:number;stop:number;target:number;marginTrigger:number;collateral?:number;entries?:number;anchor?:number;lastEntryAt?:number;totalNotional?:number;partial?:PartialExit};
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
// A finite ladder shares one total margin cap; the simulator never replenishes a campaign after a partial exit.
export const trancheCount=(cfg:BacktestSettings)=>cfg.entryMode&&cfg.entryMode!=="SINGLE"?(cfg.entryCount??3):1;
export const positionMargin=(p:SimPosition,cfg:BacktestSettings)=>p.collateral??cfg.collateral;
const trancheMargin=(cfg:BacktestSettings)=>cfg.collateral/trancheCount(cfg);
export function canFundEntry(p:SimPosition|null,cash:number,cfg:BacktestSettings){
  const next=trancheMargin(cfg);
  return cash>=(p?positionMargin(p,cfg):0)+next+next*cfg.leverage*cfg.feeBps/10000;
}
export function wantsAdd(p:SimPosition,b:Ohlc,step:number,side:number,cfg:BacktestSettings){
  const entries=p.entries??1;
  if(p.partial||entries>=trancheCount(cfg))return false;
  if(cfg.entryMode==="DCA")return (b.timestamp-(p.lastEntryAt??p.entryAt))/step+1>=(cfg.entryIntervalBars??2);
  if(cfg.entryMode==="GRID")return side*(b.close/(p.anchor??p.entryPrice)-1)<=-(cfg.gridStepPct??.5)*entries/100+1e-10;
  return false;
}
export function fillEntry(p:SimPosition|null,b:Ohlc,side:number,cfg:BacktestSettings,index:number,cash:number){
  if(!canFundEntry(p,cash,cfg))return null;
  const slippage=cfg.slippageBps/10000,fee=cfg.feeBps/10000,margin=trancheMargin(cfg);
  // Never add to a position that has an exit at this opening price.
  if(p&&(p.partial||(p.entries??1)>=trancheCount(cfg)||trigger(p,{...b,high:b.open,low:b.open,close:b.open},side)||partialTouched(p,b.open,side,cfg)))return null;
  const notional=margin*cfg.leverage,entryFee=notional*fee,fill=b.open*(1+side*slippage);
  const quantity=(p?.quantity??0)+notional/fill,total=(p?.notional??0)+notional,collateral=(p?positionMargin(p,cfg):0)+margin,entryPrice=total/quantity;
  const marginFill=side===1?(entryPrice-collateral/quantity)/(1-fee):(entryPrice+collateral/quantity)/(1+fee);
  const rawStop=entryPrice*(1-side*cfg.stopPct/100);
  const stop=p?(side===1?Math.max(p.stop,rawStop):Math.min(p.stop,rawStop)):rawStop;
  const position:SimPosition={entryAt:p?.entryAt??b.timestamp,entryIndex:p?.entryIndex??index,entryPrice,quantity,notional:total,entryFee:(p?.entryFee??0)+entryFee,
    stop,target:entryPrice*(1+side*cfg.targetPct/100),marginTrigger:marginFill/(1-side*slippage)};
  if(trancheCount(cfg)>1)Object.assign(position,{collateral,entries:(p?.entries??0)+1,anchor:p?.anchor??fill,lastEntryAt:b.timestamp,totalNotional:total});
  return {position,entryFee};
}
function partialTouched(p:SimPosition,price:number,side:number,cfg:BacktestSettings){
  const pct=cfg.partialTargetPct??0;
  return pct>0&&!p.partial&&side*(price/p.entryPrice-1)>=pct/100-1e-10;
}
/** Single-bar accounting shared by historical and forward simulation. Partial fills are proportional
 * and remain part of the final campaign; realizedDelta includes only newly closed exposure. */
export function processPosition(position:SimPosition,b:Ohlc,side:number,cfg:BacktestSettings,bars:number,end=false){
  let p=position,cashDelta=0,realizedDelta=0;
  const fee=cfg.feeBps/10000,slippage=cfg.slippageBps/10000;
  const decision=trigger(p,b,side);
  if((!decision||decision.reason==="TARGET")&&partialTouched(p,side===1?b.high:b.low,side,cfg)){
    const fraction=(cfg.partialClosePct??50)/100,margin=positionMargin(p,cfg);
    const slice={...p,quantity:p.quantity*fraction,notional:p.notional*fraction,entryFee:p.entryFee*fraction};
    const v=closeValue(slice,p.entryPrice*(1+side*(cfg.partialTargetPct??0)/100),side,slippage,fee,margin*fraction);
    const partial:PartialExit={bar:b.timestamp,price:v.fill,netPnl:v.pnl-slice.entryFee,fees:slice.entryFee+v.exitFee,notional:slice.notional};
    cashDelta+=v.pnl;realizedDelta+=partial.netPnl;
    p={...p,quantity:p.quantity*(1-fraction),notional:p.notional*(1-fraction),entryFee:p.entryFee*(1-fraction),collateral:margin*(1-fraction),totalNotional:p.totalNotional??p.notional,partial};
  }
  const exit=decision??(bars>=cfg.maxBars?{raw:b.close,reason:"TIME" as const}:end?{raw:b.close,reason:"END" as const}:null);
  if(!exit)return {position:managedStop(p,b.close,side,cfg),cashDelta,realizedDelta,closed:null};
  const v=closeValue(p,exit.raw,side,slippage,fee,positionMargin(p,cfg)),legNet=v.pnl-p.entryFee;
  cashDelta+=v.pnl;realizedDelta+=legNet;
  const closed:SimTrade={entryAt:p.entryAt,exitBar:b.timestamp,entryPrice:p.entryPrice,exitPrice:v.fill,notional:p.totalNotional??p.notional,
    netPnl:legNet+(p.partial?.netPnl??0),fees:p.entryFee+v.exitFee+(p.partial?.fees??0),reason:v.exhausted?"MARGIN":exit.reason,bars};
  if(p.entries!==undefined)closed.entries=p.entries;
  if(p.partial)closed.partial=p.partial;
  return {position:null,cashDelta,realizedDelta,closed};
}
export function runBacktest(raw:unknown,strategy:Strategy,input:BacktestSettings,now=Date.now(),higher:CandleFrames={}):BacktestResult{
  const s=parseStrategyProposal({strategy,reason:"Simulation"}).strategy!;
  const cfg=validateBacktestSettings(input,s.direction);
  const candles=completedOhlc(raw,s.timeframe,now);
  const scan=assessStrategy(s,candles,higher);
  const first=candles.length-scan.history.length;
  const matched=new Set(scan.history.filter(b=>b.matched).map(b=>b.timestamp));
  const side=s.direction==="LONG"?1:-1,fee=cfg.feeBps/10000,slippage=cfg.slippageBps/10000;
  const interval=frameMs[s.timeframe];
  let cash=cfg.balance,position:SimPosition|null=null,skippedCapital=0;
  let peak=cash,maxDrawdownPct=0;
  const equity:EquityPoint[]=[{timestamp:candles[first].timestamp,equity:cash}],trades:SimTrade[]=[];
  for(let i=first;i<candles.length;i++){
    const b=candles[i];
    // Signal only known at the preceding close; entries always use the next open.
    const wantsEntry=i>first&&(!position?matched.has(candles[i-1].timestamp):wantsAdd(position,candles[i-1],interval,side,cfg));
    if(wantsEntry){
      if(!canFundEntry(position,cash,cfg))skippedCapital++;
      else{
        const fill=fillEntry(position,b,side,cfg,i,cash);
        if(fill){position=fill.position;cash-=fill.entryFee;}
      }
    }
    if(position){
      const next=processPosition(position,b,side,cfg,i-position.entryIndex+1,i===candles.length-1);
      cash=Math.max(0,cash+next.cashDelta);position=next.position;
      if(next.closed)trades.push(next.closed);
    }
    const value=position?cash+closeValue(position,b.close,side,slippage,fee,positionMargin(position,cfg)).pnl:cash;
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
