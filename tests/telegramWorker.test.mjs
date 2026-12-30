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
 const run={id:"r",strategy:{market:"BTC",direction:"LONG"},data_status:"OK",state:{equity:101,realized:1,position:null,trades:[{entryAt:now-100000,exitBar:now-60000,netPnl:1,reason:"TP"},{entryAt:1,exitBar:2,netPnl:32,reason:"TP"}]}};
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
 const bot=async(method,body)=>{calls.push(body.text);if(calls.length===1)throw Error("timeout");return {};};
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
