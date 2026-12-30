/** Forward-only virtual candle execution. No wallet or live order dependencies. */
import {completedOhlc,validateBacktestSettings,closeValue,positionMargin,canFundEntry,fillEntry,wantsAdd,processPosition,type BacktestSettings,type SimPosition,type SimTrade} from "./backtest.ts";
import {assessStrategy,frameMs,parseStrategyProposal,type Strategy,type CandleFrames} from "./strategyEngine.ts";
import type {ScanLimit} from "./marketScanner.ts";
export const MAX_PAPER_RUNS=4;
export type PaperStatus="RUNNING"|"DRAINING"|"STOPPED";
export type PaperState={cash:number;equity:number;peak:number;drawdown:number;checkpoint:number|null;queuedEntry:number|null;position:SimPosition|null;trades:SimTrade[];count:number;wins:number;realized:number;mark:number|null};
export type PaperRun={id:string;name:string;strategy:Strategy;settings:BacktestSettings;history_limit:ScanLimit;state:PaperState;created_at:string;checked_at:string|null;next_check_at:string;status:PaperStatus;revision:number;data_status:"WAIT"|"OK"|"UNAVAILABLE"};
export function initialPaperState(settings:BacktestSettings):PaperState{
  return {cash:settings.balance,equity:settings.balance,peak:settings.balance,drawdown:0,checkpoint:null,queuedEntry:null,position:null,trades:[],count:0,wins:0,realized:0,mark:null};
}
export function stopPaper(run:PaperRun){
  return {status:run.state.position?"DRAINING" as const:"STOPPED" as const,state:{...run.state,queuedEntry:null}};
}
export function advancePaper(run:PaperRun,raw:unknown,now:number,higher:CandleFrames={}){
  const strategy=parseStrategyProposal({strategy:run.strategy,reason:"Paper simulation"}).strategy!;
  const cfg=validateBacktestSettings(run.settings,strategy.direction);
  const step=frameMs[strategy.timeframe],bars=completedOhlc(raw,strategy.timeframe,now);
  const scan=assessStrategy(strategy,bars,higher),latest=bars.at(-1)!;
  // Never create a new order from stale historical data. Existing positions may catch up
  // only with contiguous observed candles from the last committed checkpoint.
  if(latest.timestamp!==Math.floor(now/step)*step-step)throw new Error("Latest completed candle unavailable.");
  const state=structuredClone(run.state);
  let status=run.status;
  if(status==="STOPPED")return {state,status};
  if(state.checkpoint!==null&&latest.timestamp<state.checkpoint)throw new Error("Candle data moved backward.");
  if(state.checkpoint===latest.timestamp)return {state,status};
  if(state.checkpoint!==null&&!bars.some(b=>b.timestamp===state.checkpoint))throw new Error("Checkpoint no longer available; simulation blocked.");
  const side=strategy.direction==="LONG"?1:-1,fee=cfg.feeBps/10000,slippage=cfg.slippageBps/10000;
  // On first observation, do not backfill any positions. Only previously queued entries
  // are allowed, and their open is strictly after the actual time of signal observation.
  const newer=state.checkpoint===null?[]:bars.filter(b=>b.timestamp>state.checkpoint!);
  for(const b of newer){
    if(state.queuedEntry!==null&&b.timestamp>=state.queuedEntry){
      if(status==="RUNNING"&&b.timestamp===state.queuedEntry){
        const fill=fillEntry(state.position,b,side,cfg,0,state.cash);
        if(fill){state.position=fill.position;state.cash-=fill.entryFee;}
      }
      state.queuedEntry=null;
    }
    if(state.position){
      const next=processPosition(state.position,b,side,cfg,(b.timestamp-state.position.entryAt)/step+1);
      state.cash=Math.max(0,state.cash+next.cashDelta);state.realized+=next.realizedDelta;state.position=next.position;
      if(next.closed){
        state.count++;if(next.closed.netPnl>0)state.wins++;
        state.trades=[next.closed,...state.trades].slice(0,40);
        // A queued add belongs to the old campaign; never convert it into a fresh entry.
        state.queuedEntry=null;
      }else if(state.position?.partial)state.queuedEntry=null;
    }
    state.equity=Math.max(0,state.cash+(state.position?closeValue(state.position,b.close,side,slippage,fee,positionMargin(state.position,cfg)).pnl:0));
    state.peak=Math.max(state.peak,state.equity);
    state.drawdown=Math.max(state.drawdown,(state.peak-state.equity)/state.peak*100);
  }
  state.checkpoint=latest.timestamp;state.mark=latest.close;
  if(status==="DRAINING"&&!state.position)status="STOPPED";
  // Queue only the latest newly observed signal, never historical matches while offline.
  if(status==="RUNNING"&&state.queuedEntry===null&&canFundEntry(state.position,state.cash,cfg)&&(state.position?wantsAdd(state.position,latest,step,side,cfg):scan.latest.matched)){
    state.queuedEntry=(Math.floor(now/step)+1)*step;
  }
  return {state,status};
}
