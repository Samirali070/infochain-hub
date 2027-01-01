import {parseSavedDraft,type SavedStrategy} from "./savedStrategy.ts";
import {parseStrategyProposal} from "./strategyEngine.ts";
import {strategyEntry} from "./orderSettings.ts";
import {validateAiIntent,type TradingIntent} from "./aiIntent.ts";
import {parseUnits} from "ethers";
import type {CreatedOrder} from "./receiptEvidence.ts";
export const strategyIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type PerpIntent=Extract<TradingIntent,{action:"OPEN_PERP"}>;
export type Performance={netUnits:string;depositUnits:string;payoutUnits:string;decimals:number;gasWei:string;closedAt:number;entryFill:string;exitFill:string};
export type LedgerRow={signal_key:string;strategy_id:string;strategy_name:string;reserved_at:number;intent:PerpIntent;market:string;collateral:string;collateral_decimals:number;index_decimals:number;reported_hashes:string[];revision:number;verified_entry:string|null;verified_exit:string|null;performance:Performance|null};
export function verifySavedAttribution(row:SavedStrategy,rawSignal:unknown,rawIntent:unknown,slippage:unknown,cap:number){
 const draft=parseSavedDraft({name:row.name,prompt:row.prompt,proposal:row.proposal,settings:row.settings,history_limit:row.history_limit},parseStrategyProposal);
 const proof=rawSignal as {strategy:unknown;historyLimit:unknown};
 const strategy=parseStrategyProposal({strategy:proof?.strategy,reason:"Attribution"}).strategy;
 if(!strategy||JSON.stringify(strategy)!==JSON.stringify(draft.proposal.strategy)||proof.historyLimit!==draft.history_limit)throw Error("Saved strategy changed. Reload before reviewing.");
 const {amount,leverage,stopLoss,slippage:slip,noStop}=draft.settings;
 if(!amount||!leverage||!stopLoss||noStop)throw Error("Attribution requires saved size, leverage and stop.");
 // Blank slippage permits the reviewed value, but never above saved policy.
 const expected=strategyEntry(strategy,{amount:Number(amount),leverage:Number(leverage),stopLoss:Number(stopLoss),slippage:slip?Number(slip):Number(slippage)},cap,false);
 const intent=validateAiIntent(rawIntent,"perp");
 if(intent.action!=="OPEN_PERP"||expected.intent.pair!==intent.pair||expected.intent.side!==intent.side||expected.intent.collateral_usdc!==intent.collateral_usdc||expected.intent.leverage!==intent.leverage||expected.intent.stop_loss!==intent.stop_loss||expected.slippage!==slippage)throw Error("Order differs from saved strategy. Save or reload before reviewing.");
 return {id:row.id,name:draft.name,intent};
}
export function matchesReservedEntry(row:LedgerRow,orders:CreatedOrder[]){
 const i=validateAiIntent(row.intent,"perp") as PerpIntent;
 const qty=parseUnits((i.collateral_usdc*i.leverage).toFixed(2),30),margin=parseUnits(i.collateral_usdc.toFixed(2),row.collateral_decimals);
 const match=(o:CreatedOrder)=>o.market===row.market&&o.collateral===row.collateral&&o.isLong===(i.side==="LONG")&&o.size===qty;
 if(orders.length!==2||i.stop_loss===null)throw Error("Expected one entry and its full-size stop.");
 const entry=orders.find(o=>o.type===2),stop=orders.find(o=>o.type===6);
 if(!entry||!stop||!match(entry)||!match(stop)||entry.margin!==margin||entry.trigger!==BigInt(0)||stop.margin!==BigInt(0)||stop.trigger!==parseUnits(i.stop_loss.toFixed(2),30)/(BigInt(10)**BigInt(row.index_decimals)))throw Error("Request does not match the saved reservation.");
 return {entry,stop,margin};
}
