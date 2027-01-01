import {validateAiIntent,type ProposalPolicy,type TradingIntent} from "./aiIntent.ts";
import {allowedSlippage,parseOrderSettings} from "./orderSettings.ts";
import {frameMs,assessStrategy,closedCandles,fetchStrategyCandles,higherCandles,parseStrategyProposal,requireCurrentSignal,type Strategy} from "./strategyEngine.ts";

import {SCAN_LIMITS,type ScanLimit} from "./marketScanner.ts";

export type SavedLimits=Pick<ProposalPolicy,"maxTrade"|"dailyCap"|"maxLeverage"|"maxSlippage"|"mandatoryStopLoss"|"stopped"> & {gmxEnabled:boolean};
export type Attempt={key:string;at:number;intent?:Extract<TradingIntent,{action:"OPEN_PERP"}>;slippage?:number;hashes?:string[]};
export type Budget={revision:number;limits:SavedLimits;day:string;spent_cents:number;last_attempt:number;signals:Attempt[]};
export function parseLimits(raw:unknown):SavedLimits {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid limits.");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).length!==7||!["mandatoryStopLoss","stopped","gmxEnabled"].every(k=>typeof r[k]==="boolean"))throw Error("Invalid limits.");
  const money=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1_000_000&&Math.abs(x*100-Math.round(x*100))<1e-6;
  if(!money(r.maxTrade)||!money(r.dailyCap)||typeof r.maxLeverage!=="number"||r.maxLeverage<1||r.maxLeverage>10||!Number.isFinite(r.maxLeverage)||!allowedSlippage(r.maxSlippage as number,5))throw Error("Invalid limits.");
  return r as SavedLimits;
}
export function localLimits(p:ProposalPolicy):SavedLimits {
  return parseLimits({maxTrade:p.maxTrade,dailyCap:p.dailyCap,maxLeverage:p.maxLeverage,maxSlippage:p.maxSlippage,mandatoryStopLoss:p.mandatoryStopLoss,stopped:p.stopped,gmxEnabled:p.enabledDexs.includes("GMX V2")});
}
export function dayKey(now:number){return new Date(now).toISOString().slice(0,10);}
export function combinedPolicy(p:ProposalPolicy,b:Budget|null,now=Date.now()):ProposalPolicy {
  if(!b)return p;
  const l=b.limits;
  return {...p,maxTrade:Math.min(p.maxTrade,l.maxTrade),dailyCap:Math.min(p.dailyCap,l.dailyCap),dailySpent:Math.max(p.dailySpent,b.day===dayKey(now)?b.spent_cents/100:0),maxLeverage:Math.min(p.maxLeverage,l.maxLeverage),maxSlippage:Math.min(p.maxSlippage,l.maxSlippage),mandatoryStopLoss:p.mandatoryStopLoss||l.mandatoryStopLoss,stopped:p.stopped||l.stopped,enabledDexs:l.gmxEnabled?p.enabledDexs:p.enabledDexs.filter(x=>x!=="GMX V2")};
}
export function reserveBudget(b:Budget,raw:unknown,slippage:unknown,key:unknown,now:number) {
  const limits=parseLimits(b.limits),intent=validateAiIntent(raw,"perp") as Extract<TradingIntent,{action:"OPEN_PERP"}>;
  parseOrderSettings({amount:intent.collateral_usdc,leverage:intent.leverage,...(intent.stop_loss===null?{}:{stopLoss:intent.stop_loss}),slippage},"perp");
  const m=typeof key==="string"&&key.match(/^(BTC|ETH|LINK):(LONG|SHORT):(15m|1h|4h|1d):([0-9]{13})$/);
  if(!m||m[1]+"-USD"!==intent.pair||m[2]!==intent.side)throw Error("Invalid signal identity.");
  const step=frameMs[m[3] as Strategy["timeframe"]];
  if(Number(m[4])!==Math.floor(now/step)*step-step)throw Error("Signal expired.");
  if(limits.stopped||!limits.gmxEnabled||intent.collateral_usdc>limits.maxTrade||intent.leverage>limits.maxLeverage||!allowedSlippage(slippage as number,limits.maxSlippage)||(limits.mandatoryStopLoss&&intent.stop_loss===null))throw Error("Saved AI limits block this order.");
  const day=dayKey(now),spent=b.day===day?b.spent_cents:0,amount=Math.round(intent.collateral_usdc*100);
  if(!Number.isSafeInteger(spent)||spent<0||spent+amount>Math.round(limits.dailyCap*100))throw Error("Daily AI reservation cap reached.");
  if(now-b.last_attempt<120000)throw Error("Recent attempt. Check history before retrying.");
  const signals=b.signals.filter(s=>now-s.at<172800000);
  if(signals.some(s=>s.key===key)||signals.length>=1440)throw Error("Signal already attempted or reservation limit reached.");
  return {day,spent_cents:spent+amount,last_attempt:now,signals:[...signals,{key:key as string,at:now,intent,slippage:slippage as number,hashes:[]}],revision:b.revision+1};
}

/** Re-evaluate the exact reviewed rules and bar using independent server-fetched data.
 * This verifies a caller-selected strategy, not an on-chain authorization or saved strategy signature. */
export async function verifyReservationSignal(
  raw:unknown,key:unknown,
  fetchCandles:(p:{symbol:Strategy["market"];timeframe:Strategy["timeframe"];limit:ScanLimit})=>Promise<unknown>,
  clock=Date.now
){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid signal review.");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).length!==3||!SCAN_LIMITS.includes(r.historyLimit as ScanLimit)||typeof r.close!=="number"||!Number.isFinite(r.close)||r.close<=0)throw Error("Invalid signal review.");
  const strategy=parseStrategyProposal({strategy:r.strategy,reason:"Server signal review"}).strategy;
  if(!strategy||typeof key!=="string")throw Error("Invalid signal review.");
  const duration=frameMs[strategy.timeframe];
  const timestamp=Math.floor(clock()/duration)*duration-duration;
  if(key!==`${strategy.market}:${strategy.direction}:${strategy.timeframe}:${timestamp}`)throw Error("Signal identity changed or expired.");
  const candles=await fetchStrategyCandles(strategy,strategy.market,r.historyLimit as ScanLimit,fetchCandles);
  const now=clock();
  const assessment=assessStrategy(strategy,closedCandles(candles[strategy.timeframe],strategy.timeframe,now),higherCandles(strategy,candles,now));
  requireCurrentSignal(strategy,assessment.latest,now,{timestamp,close:r.close});
}

/** An explicit review request never reserves funds. Legacy four-field requests remain submission attempts. */
export function parseBudgetAction(raw:unknown) {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid reservation.");
  const r=raw as Record<string,unknown>,keys=["intent","slippage","signalKey","signal"];
  if(!keys.every(k=>Object.hasOwn(r,k)))throw Error("Invalid reservation.");
  const allowed=[...keys,"mode","strategyId"];
  if(Object.keys(r).some(k=>!allowed.includes(k))||Object.hasOwn(r,"mode")&&r.mode!=="check"||Object.hasOwn(r,"strategyId")&&(typeof r.strategyId!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.strategyId)))throw Error("Invalid reservation.");
  return {mode:r.mode==="check"?"check" as const:"reserve" as const,intent:r.intent,slippage:r.slippage,signalKey:r.signalKey,signal:r.signal,strategyId:r.strategyId as string|undefined};
}

export async function checkBudgetAction(
  budget:Budget,action:ReturnType<typeof parseBudgetAction>,executionEnabled:boolean,
  fetchCandles:Parameters<typeof verifyReservationSignal>[2],
  commit:(patch:ReturnType<typeof reserveBudget>)=>Promise<boolean>,clock=Date.now,
  verifyPolicy:(intent:Extract<TradingIntent,{action:"OPEN_PERP"}>)=>Promise<void>
) {
  if(action.mode==="reserve"&&!executionEnabled)throw Error("AI execution pilot disabled.");
  const {intent,slippage,signalKey,signal}=action;
  reserveBudget(budget,intent,slippage,signalKey,clock());
  await verifyReservationSignal(signal,signalKey,fetchCandles,clock);
  await verifyPolicy(validateAiIntent(intent,"perp") as Extract<TradingIntent,{action:"OPEN_PERP"}>);
  const patch=reserveBudget(budget,intent,slippage,signalKey,clock());
  if(action.mode==="check")return {ok:true,reviewOnly:true} as const;
  if(!await commit(patch))throw Error("Concurrent reservation. Review history.");
  return {ok:true} as const;
}


/** Reported hashes are untrusted wallet-client evidence, never verified receipts or fills. */
export function reportAttemptHash(b:Budget,raw:unknown,now=Date.now()){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid transaction report.");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).length!==2||typeof r.signalKey!=="string"||typeof r.hash!=="string"||!/^0x[0-9a-f]{64}$/i.test(r.hash))throw Error("Invalid transaction report.");
  const hash=r.hash.toLowerCase(),attempt=b.signals.find(a=>a.key===r.signalKey);
  if(!attempt||!attempt.intent||now-attempt.at>=172800000||attempt.at>now)throw Error("Reservation unavailable.");
  if(attempt.hashes?.includes(hash))return null;
  if((attempt.hashes?.length??0)>=2||b.signals.some(a=>a.hashes?.includes(hash)))throw Error("Conflicting transaction report.");
  return {revision:b.revision+1,signals:b.signals.map(a=>a.key===attempt.key?{...a,hashes:[...(a.hashes??[]),hash]}:a)};
}
