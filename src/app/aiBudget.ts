import {validateAiIntent,type ProposalPolicy,type TradingIntent} from "./aiIntent.ts";
import {allowedSlippage,parseOrderSettings} from "./orderSettings.ts";
import {frameMs,type Strategy} from "./strategyEngine.ts";

export type SavedLimits=Pick<ProposalPolicy,"maxTrade"|"dailyCap"|"maxLeverage"|"maxSlippage"|"mandatoryStopLoss"|"stopped"> & {gmxEnabled:boolean};
export type Budget={revision:number;limits:SavedLimits;day:string;spent_cents:number;last_attempt:number;signals:{key:string;at:number}[]};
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
  return {day,spent_cents:spent+amount,last_attempt:now,signals:[...signals,{key:key as string,at:now}],revision:b.revision+1};
}
