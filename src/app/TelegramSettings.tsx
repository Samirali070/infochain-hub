"use client";
import {useEffect,useRef,useState} from "react";
import {ensureWalletLogin} from "./walletAccess";
type Status={username:string|null;linked:boolean;pending:boolean;daily:boolean;trades:boolean;killAlerts:boolean;checkedAt:number;lastDelivery:{status:string;created_at:string}|null};
export default function TelegramSettings({address}:{address:string}){
  const [open,setOpen]=useState(false),[status,setStatus]=useState<Status|null>(null),[link,setLink]=useState(""),[message,setMessage]=useState(""),[login,setLogin]=useState(false),[busy,setBusy]=useState(false);
  const lock=useRef(false);
  const headers={"x-infochain-wallet":address,"Content-Type":"application/json"};
  async function refresh(){
    try{
      const r=await fetch("/api/telegram",{headers,cache:"no-store"});
      setLogin(r.status===401);if(!r.ok){setStatus(null);throw Error(r.status===401?"Wallet login required.":"Telegram available in configured preview only.");}
      const next=await r.json() as Status;setStatus(next);if(next.linked||!next.pending)setLink("");setMessage("");
    }catch(e){setMessage(e instanceof Error?e.message:"Status unavailable.");}
  }
  useEffect(()=>{if(!open||!address)return;void refresh();const t=setInterval(()=>{if(!lock.current)void refresh();},15000);return()=>clearInterval(t);},[open,address]);
  async function action(body:Record<string,unknown>){
    if(lock.current)return;lock.current=true;setBusy(true);setMessage("");
    try{
      if(body.action==="login"){await ensureWalletLogin(address);await refresh();return;}
      const r=await fetch("/api/telegram",{method:"POST",headers,body:JSON.stringify(body)});
      const data=await r.json();if(!r.ok)throw Error(data.error||"Settings unavailable.");
      await refresh();if(data.link)setLink(data.link);else setLink("");
    }catch(e){setMessage(e instanceof Error?e.message:"Request unavailable.");}
    finally{lock.current=false;setBusy(false);}
  }
  if(!address)return null;
  return <section className="border border-zinc-800 bg-[#0c0f13] text-[10px]">
    <button className="w-full flex items-center justify-between p-3 font-bold tracking-wider text-zinc-200" aria-expanded={open} onClick={()=>setOpen(!open)}><span>TELEGRAM</span><span className="text-cyan-300">{status?.linked?"CONNECTED":open?"−":"+"}</span></button>
    {open&&<div className="px-3 pb-3 space-y-3">
      <p className="text-zinc-400">Private paper and policy alerts. RADAR: /help, /status, /portfolio, /agents (up to 5 min). Trading stays in InfoChain.</p>
      {login&&<button disabled={busy} onClick={()=>action({action:"login"})} className="border border-zinc-700 p-2">LOG IN</button>}
      {status&&!status.username&&<p className="text-amber-300">Bot setup pending.</p>}
      {status?.username&&!status.linked&&<><button disabled={busy} onClick={()=>action({action:"pair"})} className="border border-cyan-800 text-cyan-200 px-3 py-2">{status.pending?"NEW LINK":"CONNECT TELEGRAM"}</button>{link&&<a href={link} target="_blank" rel="noopener noreferrer" className="block text-cyan-300 underline">Open bot and press Start (valid 15 min)</a>}{status.pending&&<p className="text-zinc-400">Waiting for background pairing (up to 5 min when configured).</p>}</>}
      {status?.linked&&<><label className="flex items-center gap-2"><input type="checkbox" checked={status.daily} disabled={busy} onChange={e=>action({action:"preferences",daily:e.target.checked,trades:status.trades,killAlerts:status.killAlerts})}/>Daily paper portfolio</label><label className="flex items-center gap-2"><input type="checkbox" checked={status.trades} disabled={busy} onChange={e=>action({action:"preferences",daily:status.daily,trades:e.target.checked,killAlerts:status.killAlerts})}/>Virtual realized PnL</label><label className="flex items-center gap-2"><input type="checkbox" checked={status.killAlerts} disabled={busy} onChange={e=>action({action:"preferences",daily:status.daily,trades:status.trades,killAlerts:e.target.checked})}/>Verified policy stop / resume</label><button disabled={busy} onClick={()=>action({action:"disconnect"})} className="border border-zinc-700 px-3 py-1">DISCONNECT</button></>}
      {status?.checkedAt? <p className="text-zinc-500">Last worker check: {new Date(status.checkedAt).toLocaleString()}</p>:null}
      {status?.lastDelivery&&<p className="text-zinc-400">Last delivery: {status.lastDelivery.status==="sent"?"Telegram accepted":status.lastDelivery.status==="claimed"?"Unverified":status.lastDelivery.status}</p>}
      {message&&<p role="status" className="text-amber-300">{message}</p>}
    </div>}
  </section>;
}
