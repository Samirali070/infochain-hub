import {parseSavedDraft,type SavedStrategy,type SignalEvent} from "./savedStrategy.ts";
import {frameMs,parseStrategyProposal} from "./strategyEngine.ts";
import {strategyEntry,parseOrderSettings} from "./orderSettings.ts";
import {parseLimits,reserveBudget,type Budget} from "./aiBudget.ts";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function parseScope(raw:unknown,now:number){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid scope.");
 const s=raw as Record<string,unknown>;
 if(Object.keys(s).length!==6||typeof s.strategyId!=="string"||!uuid.test(s.strategyId)||typeof s.expiresAt!=="number"||!Number.isSafeInteger(s.expiresAt)||s.expiresAt<=now||s.expiresAt>now+86400000||typeof s.maxActions!=="number"||!Number.isSafeInteger(s.maxActions)||s.maxActions<2||s.maxActions>20)throw Error("Scope needs an expiry within 24h and 2–20 order actions.");
 const caps=parseOrderSettings({amount:s.maxCollateral,leverage:s.maxLeverage,slippage:s.maxSlippage},"perp");
 return {strategyId:s.strategyId,expiresAt:s.expiresAt,maxActions:s.maxActions,maxCollateral:caps.amount!,maxLeverage:caps.leverage!,maxSlippage:caps.slippage!};
}
export function planSavedSignal(raw:unknown,row:SavedStrategy,event:SignalEvent|null,budget:Budget,now:number){
 const scope=parseScope(raw,now);
 if(row.id!==scope.strategyId||!row.enabled)throw Error("Saved strategy is paused or unavailable.");
 const draft=parseSavedDraft({name:row.name,prompt:row.prompt,proposal:row.proposal,settings:row.settings,history_limit:row.history_limit},parseStrategyProposal);
 const strategy=draft.proposal.strategy!;
 const limits=parseLimits(budget.limits);
 const {amount,leverage,stopLoss,slippage,noStop}=draft.settings;
 if(!amount||!leverage||!stopLoss||noStop)throw Error("Saved strategy needs collateral, leverage and an explicit stop loss.");
 const cap=Math.min(limits.maxSlippage,scope.maxSlippage);
 const entry=strategyEntry(strategy,{amount:Number(amount),leverage:Number(leverage),stopLoss:Number(stopLoss),...(slippage?{slippage:Number(slippage)}:{})},cap,false);
 if(entry.intent.collateral_usdc>scope.maxCollateral||entry.intent.leverage>scope.maxLeverage||scope.maxActions<2)throw Error("Draft scope blocks this order.");
 if(limits.stopped||!limits.gmxEnabled||entry.intent.collateral_usdc>limits.maxTrade||entry.intent.leverage>limits.maxLeverage)throw Error("Saved AI limits block this order.");
 const interval=frameMs[strategy.timeframe],timestamp=Math.floor(now/interval)*interval-interval;
 if(row.last_status!=="MATCH"||row.last_checked_candle!==timestamp||!event||event.strategy_id!==row.id||event.candle_open!==timestamp||!Number.isFinite(event.close_price)||event.close_price<=0)return {status:"WAIT" as const,scope};
 const signalKey=`${strategy.market}:${strategy.direction}:${strategy.timeframe}:${timestamp}`;
 const signal={strategy,historyLimit:draft.history_limit,close:event.close_price};
 const patch=reserveBudget(budget,entry.intent,entry.slippage,signalKey,now);
 return {status:"CANDIDATE" as const,scope,entry,signalKey,signal,remaining:Math.round(limits.dailyCap*100-patch.spent_cents)/100};
}
