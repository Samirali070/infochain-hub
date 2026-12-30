import type {PaperRun} from "./paperEngine.ts";

/** Totals across independent virtual accounts; no actual wallet balances or fills. */
export function paperStats(runs: readonly PaperRun[]) {
  const sums=runs.reduce((a,r)=>{
    a.initial+=r.settings.balance;
    a.equity+=r.state.equity;
    a.realized+=r.state.realized;
    a.closed+=r.state.count;
    a.wins+=r.state.wins;
    a.open+=Number(r.state.position!==null);
    a.queued+=Number(r.state.queuedEntry!==null);
    a.unavailable+=Number(r.data_status==="UNAVAILABLE");
    return a;
  },{initial:0,equity:0,realized:0,closed:0,wins:0,open:0,queued:0,unavailable:0});
  const net=sums.equity-sums.initial;
  return {...sums,net,openNet:net-sums.realized,winRate:sums.closed?sums.wins/sums.closed*100:null};
}
