import {test} from "node:test";
import assert from "node:assert/strict";
import {challengeHash,matchingChat,paperNotifications,scanTelegram,readPolicyKill} from "../src/app/telegramWorker.ts";
const now=Date.parse("2026-12-30T12:00:00Z");
const wallet="0x"+"a".repeat(40);
const link={wallet,revision:0,challenge_hash:null,issued_at:now-60000,chat_id:"123",linked_at:now-120000,daily:true,trades:true,kill_alerts:true,last_killed:false,kill_changed_at:0,last_worker_at:0};
const site="https://example.invalid";
test("pairing accepts only fresh one-time code in private non-bot chat",async()=>{
 const code="a".repeat(32), row={...link,chat_id:null,challenge_hash:await challengeHash(code)};
 const update={update_id:1,message:{text:"/start "+code,chat:{type:"private",id:123},from:{id:123,is_bot:false},date:now/1000}};
 assert.equal(await matchingChat([update],row,now),"123");
 assert.equal(await matchingChat([{...update,message:{...update.message,chat:{type:"group",id:123}}}],row,now),null);
 assert.equal(await matchingChat([update],{...row,issued_at:now-16*60000},now),null);
 assert.equal(await matchingChat([update],{...row,challenge_hash:null},now),null);
 assert.equal(await matchingChat([{...update,message:{...update.message,text:"/start "+"b".repeat(32)}}],row,now),null);
});
test("daily and realized alerts are clearly virtual and no pre-link trades",()=>{
 const run={id:"r",name:"Test",settings:{balance:100},status:"RUNNING",strategy:{market:"BTC",direction:"LONG"},data_status:"OK",state:{equity:101,realized:1,count:1,wins:1,queuedEntry:null,position:null,trades:[{entryAt:now-100000,exitBar:now-60000,netPnl:1,reason:"TP"},{entryAt:1,exitBar:2,netPnl:32,reason:"TP"}]}};
 const events=paperNotifications([run],link,now,site);
 assert.equal(events.length,2);assert.ok(events.every(e=>e.text.includes("virtual only")));
 assert.match(events[1].text,/\$1\.00/);
 assert.equal(paperNotifications([run],{...link,daily:false,trades:false},now,site).length,0);
});
test("worker claims once, reports policy transitions, does not retry uncertain send",async()=>{
 let row={...link},outbox=new Map(),calls=[];
 const db=async(table,q,init={})=>{
   assert.ok(!q.wallet||q.wallet==="eq."+wallet);
   if(table==="infochain_telegram_links"){
     if(q.revision!==undefined&&q.revision!=="eq."+row.revision)return [];
     if(init.method==="PATCH")row={...row,...JSON.parse(init.body)};
     return [structuredClone(row)];
   }
   if(table==="infochain_paper_runs")return [];
   if(init.method==="POST"){const obj=JSON.parse(init.body);if(outbox.has(obj.event_key))throw Error();outbox.set(obj.event_key,obj);return [obj];}
   if(init.method==="PATCH"){const k=q.event_key.slice(3);outbox.set(k,{...outbox.get(k),...JSON.parse(init.body)});return [];}
   return [...outbox.values()];
 };
 const bot=async(method,body)=>{if(method==="getUpdates")return [];calls.push(body.text);if(calls.length===1)throw Error("timeout");return {};};
 const first=await scanTelegram(wallet,db,bot,site,()=>now,async()=>true);
 assert.equal(first.unconfirmed,1);assert.equal(first.sent,2);assert.equal(calls.length,3);assert.match(calls[0],/STOPPED/);
 assert.ok([...outbox.values()].some(e=>e.status==="unconfirmed"));
 await scanTelegram(wallet,db,bot,site,()=>now+300000,async()=>true);
 assert.equal(calls.length,3);
});
test("kill state decoding fails closed on malformed RPC response",async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({result:"0x"+"0".repeat(191)+"1"});assert.equal(await readPolicyKill(wallet),true);
  globalThis.fetch=async()=>Response.json({result:"0x"+"0".repeat(191)+"2"});await assert.rejects(readPolicyKill(wallet));
 }finally{globalThis.fetch=original;}
});

test("partial alerts retain identical key after final close, daily digest labels aggregate and per-run PnL",()=>{
  const p={bar:now-60000,price:105,notional:50,netPnl:2.5,fees:0};
  const run={id:"r",name:"Agent",settings:{balance:100},status:"RUNNING",strategy:{market:"BTC",direction:"LONG"},data_status:"OK",state:{equity:105,realized:2.5,count:0,wins:0,queuedEntry:null,position:{entryAt:now-100000,partial:p},trades:[]}};
  const a=paperNotifications([run],link,now,site);
  assert.match(a[0].text,/Agent · BTC LONG/);assert.match(a[0].text,/Open net\*: \$2\.50/);assert.match(a[1].text,/partial TP/);
  const b=paperNotifications([{...run,state:{...run.state,position:null,trades:[{entryAt:now-100000,exitBar:now,netPnl:5,reason:"TARGET",partial:p}]}}],link,now,site);
  assert.equal(a[1].key,b[1].key);assert.match(b[2].text,/includes partial/);
  assert.equal(paperNotifications([run],{...link,daily:false,linked_at:now-1000},now,site).length,0);
});
test("RADAR only accepts fresh private linked commands and preserves unclaimed command backlog",async()=>{
 const {linkedCommands}=await import("../src/app/telegramWorker.ts");
 const update=(id,text,chat=123,date=now/1000)=>({update_id:id,message:{text,chat:{type:"private",id:chat},from:{id:chat,is_bot:false},date}});
 const updates=[update(1,"/portfolio"),update(2,"/agents"),update(3,"/help"),update(4,"/kill"),update(5,"/status",456),update(6,"/status",123,now/1000-1000)];
 assert.deepEqual(linkedCommands(updates,link,now).map(x=>x.command),["portfolio","agents","help"]);
 let row={...link,daily:false,kill_alerts:false},outbox=new Map(),sent=[],acks=[];
 const db=async(table,q,init={})=>{
   if(table==="infochain_telegram_links"){
     if(q.revision!==undefined&&q.revision!=="eq."+row.revision)return [];
     if(init.method==="PATCH")row={...row,...JSON.parse(init.body)};
     return [structuredClone(row)];
   }
   if(table==="infochain_paper_runs")return [];
   if(init.method==="POST"){const obj=JSON.parse(init.body);if(outbox.has(obj.event_key))throw Error();outbox.set(obj.event_key,obj);return [obj];}
   if(init.method==="PATCH"){const k=q.event_key.slice(3);outbox.set(k,{...outbox.get(k),...JSON.parse(init.body)});return [];}
   return [...outbox.values()];
 };
 const bot=async(method,body)=>{
   if(method==="getUpdates"){if(body.offset!==undefined)acks.push(body.offset);return updates;}
   assert.equal(body.chat_id,"123");sent.push(body.text);return {};
 };
 await scanTelegram(wallet,db,bot,site,()=>now);
 assert.equal(acks.at(-1),3);assert.equal(sent.length,3);assert.match(sent[1],/virtual only/);
 await scanTelegram(wallet,db,bot,site,()=>now+300000);
 assert.equal(acks.at(-1),7);assert.equal(sent.length,4);assert.match(sent[3],/Trading, approval and kill controls stay/);
});
