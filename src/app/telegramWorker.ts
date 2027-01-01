import type {PaperRun} from "./paperEngine.ts";
export type TelegramLink={wallet:string;revision:number;challenge_hash:string|null;issued_at:number;chat_id:string|null;linked_at:number;daily:boolean;trades:boolean;kill_alerts:boolean;last_killed:boolean|null;kill_changed_at:number;last_worker_at:number};
export type TelegramDb=<T>(table:"infochain_telegram_links"|"infochain_telegram_outbox"|"infochain_paper_runs",query:Record<string,string>,init?:RequestInit)=>Promise<T>;
type Bot=(method:"getUpdates"|"sendMessage",body:Record<string,unknown>)=>Promise<unknown>;
export const PAIR_MS=15*60*1000;
const iso=(n:number)=>new Date(n).toISOString();
const money=(n:number)=>Number.isFinite(n)?(n<0?"-":"")+"$"+Math.abs(n).toFixed(2):"unavailable";
export async function challengeHash(code:string){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code))),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function matchingChat(raw:unknown,link:TelegramLink,now:number){
  if(!Array.isArray(raw)||!link.challenge_hash||now<link.issued_at||now-link.issued_at>PAIR_MS)return null;
  for(const u of raw){
    const m=u?.message;
    if(m?.chat?.type!=="private"||!Number.isSafeInteger(m.chat.id)||m.chat.id<=0||m.from?.id!==m.chat.id||m.from?.is_bot!==false||!Number.isSafeInteger(m.date)||m.date*1000<link.issued_at-999||m.date*1000>now)continue;
    const match=typeof m.text==="string"&&/^\/start ([A-Za-z0-9_-]{32})$/.exec(m.text);
    if(match&&await challengeHash(match[1])===link.challenge_hash)return String(m.chat.id);
  }
  return null;
}
function portfolioText(runs:PaperRun[],now:number){
    const valid=runs.every(r=>Number.isFinite(r.state.equity)&&Number.isFinite(r.state.realized)&&Number.isFinite(r.settings?.balance)&&Number.isSafeInteger(r.state.count)&&Number.isSafeInteger(r.state.wins)&&typeof r.name==="string");
    const sum=(f:(r:PaperRun)=>number)=>runs.reduce((a,r)=>a+f(r),0);
    const net=valid?sum(r=>r.state.equity-r.settings.balance):0,realized=sum(r=>r.state.realized),closed=sum(r=>r.state.count);
    return runs.length&&valid?
      `Daily portfolio · ${iso(now).slice(0,10)} UTC\nEquity: ${money(sum(r=>r.state.equity))} · Net: ${money(net)}\nRealized: ${money(realized)} · Open net*: ${money(net-realized)}\nClosed campaigns: ${closed} · Win rate: ${closed?(sum(r=>r.state.wins)/closed*100).toFixed(1)+"%":"—"}\n`+
      runs.map(r=>`${r.name.replace(/[\r\n\t]/g," ").slice(0,80)} · ${r.strategy.market} ${r.strategy.direction} · ${r.status}\n${money(r.state.equity-r.settings.balance)} net · ${r.state.position?"open":r.state.queuedEntry!==null?"queued":"flat"}${r.data_status!=="OK"?" · data pending/unavailable":""}`).join("\n")+
      "\n*Modeled after estimated costs; marks may be delayed.":
      "Daily portfolio · "+(runs.length?"Data unavailable.":"No retained paper runs.");
}

type Command={id:number;command:"help"|"start"|"status"|"portfolio"|"agents"};
export function linkedCommands(raw:unknown,link:TelegramLink,now:number):Command[]{
  if(!Array.isArray(raw)||!link.chat_id)return [];
  const commands=new Map<number,Command>();
  for(const u of raw.slice(0,100)){
    const m=u?.message,id=u?.update_id;
    if(!Number.isSafeInteger(id)||id<0||m?.chat?.type!=="private"||!Number.isSafeInteger(m.chat.id)||
      String(m.chat.id)!==link.chat_id||m.from?.id!==m.chat.id||m.from?.is_bot!==false||
      !Number.isSafeInteger(m.date)||m.date*1000<link.linked_at-999||m.date*1000<now-PAIR_MS||m.date*1000>now)continue;
    const match=typeof m.text==="string"&&/^\/(help|start|status|portfolio|agents)$/.exec(m.text.trim());
    if(match)commands.set(id,{id,command:match[1] as Command["command"]});
  }
  return [...commands.values()].sort((a,b)=>a.id-b.id);
}
function commandReply(command:Command["command"],runs:PaperRun[],link:TelegramLink,now:number,site:string){
  const prefix="INFOCHAIN // RADAR · SEPOLIA\n",suffix="\nOpen InfoChain: "+site;
  const help="/status — connection and alert status\n/portfolio — virtual portfolio\n/agents — paper agent overview\n/help — available commands\nTrading, approval and kill controls stay in InfoChain.";
  if(command==="help"||command==="start")return prefix+help+suffix;
  if(command==="portfolio")return prefix+"PAPER (virtual only)\n"+portfolioText(runs,now).replace("Daily portfolio","Portfolio snapshot")+suffix;
  if(command==="agents")return prefix+"PAPER AGENTS (virtual only)\n"+(runs.length?runs.map(r=>r.name.replace(/[\r\n\t]/g," ").slice(0,80)+" · "+r.strategy.market+" "+r.strategy.direction+" · "+r.status+" · "+(r.state.position?"open":r.state.queuedEntry!==null?"queued":"flat")+" · data "+r.data_status).join("\n"):"No retained paper runs.")+suffix;
  return prefix+"Connected · paper alerts only\nDaily: "+(link.daily?"ON":"OFF")+" · Exits: "+(link.trades?"ON":"OFF")+" · Policy alerts: "+(link.kill_alerts?"ON":"OFF")+"\nPolicy: "+(link.kill_alerts&&link.last_killed!==null?(link.last_killed?"STOPPED":"RESUMED")+" (last observed; not live verification)":"not reported")+"\nNo trade permissions."+suffix;
}
export function paperNotifications(runs:PaperRun[],link:TelegramLink,now:number,site:string){
  const prefix="InfoChain · Sepolia PAPER (virtual only)\n",suffix="\nReview in InfoChain: "+site;
  const events:{key:string;text:string}[]=[];
  if(link.daily&&new Date(now).getUTCHours()>=8){
    const text=portfolioText(runs,now);
    events.push({key:"daily:"+iso(now).slice(0,10),text:prefix+text+suffix});
  }
  if(link.trades)for(const r of runs){
    const partial=(entryAt:number,p:NonNullable<PaperRun["state"]["trades"][number]["partial"]>)=>{
      if(p.bar<link.linked_at||p.bar>now||!Number.isFinite(p.netPnl))return;
      events.push({key:`partial:${r.id}:${entryAt}:${p.bar}`,text:prefix+`${r.strategy.market} ${r.strategy.direction} · virtual partial TP\nRealized modeled PnL: ${money(p.netPnl)}\nClosed notional: ${money(p.notional)} · Fill: ${money(p.price)}\nCandle: ${iso(p.bar)}`+suffix});
    };
    if(r.state.position?.partial)partial(r.state.position.entryAt,r.state.position.partial);
    for(const t of r.state.trades){
      if(t.partial)partial(t.entryAt,t.partial);
      // No historical backfill; only exits whose candle started after linking.
      if(t.exitBar<link.linked_at||t.exitBar>now||!Number.isFinite(t.netPnl))continue;
      events.push({key:`exit:${r.id}:${t.entryAt}:${t.exitBar}`,text:prefix+`${r.strategy.market} ${r.strategy.direction} · virtual exit\n${t.partial?"Total campaign modeled PnL (includes partial)":"Realized modeled PnL"}: ${money(t.netPnl)}\nReason: ${t.reason}${t.entries?" · Entries: "+t.entries:""}\nExit candle: ${iso(t.exitBar)}`+suffix});
    }
  }
  return events;
}
export function telegramBot(token:string):Bot{
  if(!/^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(token))throw Error("Telegram configuration invalid.");
  return async(method,body)=>{
    // Never log upstream URLs, response content, or exceptions; token is in the URL.
    try{
      const r=await fetch("https://api.telegram.org/bot"+token+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(6000)});
      const data=await r.json();
      if(!r.ok||data.ok!==true)throw Error();
      return data.result;
    }catch{throw Error("Telegram request unavailable.");}
  };
}
export async function readPolicyKill(wallet:string):Promise<boolean>{
  if(!/^0x[0-9a-f]{40}$/.test(wallet))throw Error("Invalid owner.");
  const r=await fetch("https://sepolia-rollup.arbitrum.io/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_call",params:[{to:"0x1969eDF8B47506D91f6733E8f3d7DE9c19272d05",data:"0x20d7bec1"+wallet.slice(2).padStart(64,"0")},"latest"]}),redirect:"error",signal:AbortSignal.timeout(6000)});
  const data=await r.json();if(!r.ok||typeof data.result!=="string"||!/^0x[0-9a-f]{192}$/i.test(data.result))throw Error("Policy unavailable.");
  const flag=BigInt("0x"+data.result.slice(-64));if(flag!==BigInt(0)&&flag!==BigInt(1))throw Error("Policy unavailable.");
  return flag===BigInt(1);
}
export async function scanTelegram(wallet:string,db:TelegramDb,bot:Bot,site:string,clock=Date.now,readKill?:(wallet:string)=>Promise<boolean>){
  if(!/^0x[0-9a-f]{40}$/.test(wallet))throw Error("Invalid owner.");
  const q={wallet:"eq."+wallet,limit:"1"};
  let [link]=await db<TelegramLink[]>("infochain_telegram_links",q);
  if(!link)return {configured:true,checked:0,sent:0,unconfirmed:0};
  const now=clock();
  // CAS lease prevents concurrent polls and ordinary overlapping dispatches.
  if(now-link.last_worker_at<120000)return {configured:true,checked:0,sent:0,unconfirmed:0};
  const [claimed]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision},{method:"PATCH",body:JSON.stringify({revision:link.revision+1,last_worker_at:now})});
  if(!claimed)return {configured:true,checked:0,sent:0,unconfirmed:0};
  link=claimed;
  if(!link.chat_id&&link.challenge_hash&&now-link.issued_at<=PAIR_MS){
    const updates=await bot("getUpdates",{limit:100,timeout:0,allowed_updates:["message"]});
    if(!Array.isArray(updates))throw Error("Telegram unavailable.");
    const chat=await matchingChat(updates,link,now);
    if(chat){
      // A newer pairing or disconnect wins the revision race.
      const [paired]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision},{method:"PATCH",body:JSON.stringify({revision:link.revision+1,chat_id:chat,linked_at:now,challenge_hash:null,last_killed:null,kill_changed_at:0})});
      if(!paired)return {configured:true,checked:1,sent:0,unconfirmed:0};
      link=paired;
    }
    const ids=updates.map(u=>u?.update_id).filter(v=>Number.isSafeInteger(v)&&v>=0);
    // Ack only the batch already examined. A dedicated InfoChain bot is required.
    if(ids.length)await bot("getUpdates",{offset:Math.max(...ids)+1,limit:1,timeout:0,allowed_updates:["message"]});
  }
  if(!link.chat_id)return {configured:true,checked:1,sent:0,unconfirmed:0};
  if(link.kill_alerts&&readKill){
    let killed:boolean|undefined;
    try{killed=await readKill(wallet);}catch{/* No fabricated state on RPC failure. */}
    if(killed!==undefined&&killed!==link.last_killed){
      const [updated]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision},{method:"PATCH",body:JSON.stringify({revision:link.revision+1,last_killed:killed,kill_changed_at:link.last_killed===null?0:now})});
      if(!updated)return {configured:true,checked:1,sent:0,unconfirmed:0};
      link=updated;
    }
  }
  const runs=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,limit:"4"});
  // Poll linked private commands, but keep scheduled notifications available if polling fails.
  let updates:unknown[]=[];
  try{const raw=await bot("getUpdates",{limit:100,timeout:0,allowed_updates:["message"]});if(Array.isArray(raw))updates=raw.slice(0,100);}catch{/* Existing alerts can still be dispatched. */}
  const commands=linkedCommands(updates,link,now);
  const commandEvents=commands.map(c=>({key:"cmd:"+c.id,text:commandReply(c.command,runs,link,now,site)}));
  const events=[{key:"linked:"+link.linked_at,text:"InfoChain · Telegram connected. Paper alerts only. Manage notifications in InfoChain: "+site},...commandEvents,...paperNotifications(runs,link,now,site)];
  if(link.kill_alerts&&link.kill_changed_at>0)events.unshift({key:"policy:"+link.kill_changed_at,text:"InfoChain · Sepolia policy "+(link.last_killed?"STOPPED":"RESUMED")+" (observed by monitor). GMX pending orders, positions and session keys are not verified. Review in InfoChain: "+site});
  let sent=0,unconfirmed=0,commandClaims=0;
  const known=new Set<string>();
  // Query only current candidate keys; no unbounded history scan or pagination cap.
  for(let i=0;i<events.length;i+=25){
    const keys=events.slice(i,i+25).map(e=>link.linked_at+":"+e.key);
    const rows=await db<{event_key:string}[]>("infochain_telegram_outbox",{wallet:"eq."+wallet,event_key:"in.("+keys.join(",")+")",select:"event_key"});
    for(const row of rows)known.add(row.event_key);
  }
  // Bounded work. Claim once before contacting Telegram; uncertain sends are not retried.
  for(const event of events.slice(0,430)){
    const key=link.linked_at+":"+event.key;
    if(known.has(key))continue;
    if(event.key.startsWith("cmd:")&&commandClaims>=2)continue;
    const [active]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision});
    if(!active||active.chat_id!==link.chat_id)break;
    try{await db("infochain_telegram_outbox",{}, {method:"POST",body:JSON.stringify({wallet,event_key:key,status:"claimed"})});}
    catch{break;} // Fail closed on concurrent claim or DB failure.
    known.add(key);
    if(event.key.startsWith("cmd:"))commandClaims++;
    let status:"sent"|"unconfirmed"|"skipped"="unconfirmed";
    try{
      const [current]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision});
      if(!current||current.chat_id!==link.chat_id){status="skipped";}
      else {await bot("sendMessage",{chat_id:link.chat_id,text:event.text,link_preview_options:{is_disabled:true}});status="sent";sent++;}
    }catch{unconfirmed++;}
    await db("infochain_telegram_outbox",{wallet:"eq."+wallet,event_key:"eq."+key,status:"eq.claimed"},{method:"PATCH",body:JSON.stringify({status})});
    if(sent+unconfirmed>=5)break;
  }
  // Advance only through the prefix of updates already examined and durably claimed.
  // Leave over-cap commands queued for the next scheduled check.
  const pending=new Set(commands.filter(c=>!known.has(link.linked_at+":cmd:"+c.id)).map(c=>c.id));
  const ids=updates.map((u:any)=>u?.update_id).filter(v=>Number.isSafeInteger(v)&&v>=0).sort((a,b)=>a-b);
  let offset:number|undefined;
  for(const id of ids){if(pending.has(id))break;offset=id+1;}
  if(offset!==undefined){
    const [active]=await db<TelegramLink[]>("infochain_telegram_links",{...q,revision:"eq."+link.revision});
    if(active?.chat_id===link.chat_id)try{await bot("getUpdates",{offset,limit:1,timeout:0,allowed_updates:["message"]});}catch{/* Already-claimed replies won't resend. */}
  }
  return {configured:true,checked:1,sent,unconfirmed};
}
