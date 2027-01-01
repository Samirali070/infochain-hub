import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { session } from "../auth";
export const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
export const owner=()=>/^0x[0-9a-f]{40}$/i.test(process.env.OWNER_ADDRESS??"")?process.env.OWNER_ADDRESS!.toLowerCase():null;
function dbUrl(){
  try{
    const url=new URL(process.env.INFOCHAIN_STRATEGIES_SUPABASE_URL??"");
    return url.protocol==="https:"&&/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)&&url.port===""&&url.pathname==="/"&&!url.search&&!url.hash&&!url.username&&!url.password?url.origin:null;
  }catch{return null;}
}
export const configured=()=>process.env.VERCEL_ENV==="preview"&&process.env.INFOCHAIN_STRATEGIES_ENABLED==="true"&&!!owner()&&!!process.env.SESSION_SECRET&&!!dbUrl()&&Boolean(process.env.INFOCHAIN_STRATEGIES_SUPABASE_SECRET_KEY?.startsWith("sb_secret_"));
export const monitorEnabled=()=>configured()&&process.env.INFOCHAIN_MONITOR_ENABLED==="true"&&(process.env.INFOCHAIN_MONITOR_SECRET?.length??0)>=32;
// Schedule installation is known only for the isolated pilot; this is not a live health probe.
export const previewScheduleConfigured=()=>monitorEnabled()&&dbUrl()==="https://kgwfpqqltxfinkwfddil.supabase.co";
export function authorized(req:NextRequest){
  const wallet=session(req.cookies.get("ic")?.value)?.toLowerCase();
  return wallet&&wallet===owner()?wallet:null;
}
export function sameOrigin(req:NextRequest){
  try{return new URL(req.headers.get("origin")??"").host===req.headers.get("host");}catch{return false;}
}
export function schedulerAuthorized(req:NextRequest){
  if(!monitorEnabled())return false;
  const got=Buffer.from(req.headers.get("authorization")??"");
  const expected=Buffer.from("Bearer "+process.env.INFOCHAIN_MONITOR_SECRET);
  return got.length===expected.length&&timingSafeEqual(got,expected);
}
export async function boundedBody(req:NextRequest){
  const reader=req.body?.getReader();
  if(!reader)throw new Error("Missing request.");
  const decoder=new TextDecoder();let size=0,body="";
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();throw new Error("Request too large.");}body+=decoder.decode(value,{stream:true});}return JSON.parse(body+decoder.decode());}
  finally{reader.releaseLock();}
}
export class StoreError extends Error{constructor(public status:number){super("Strategy database unavailable.");}}
export async function db<T>(table:"infochain_strategies"|"infochain_signal_events"|"rpc/infochain_finish_scan"|"infochain_paper_runs"|"infochain_ai_budget"|"infochain_telegram_links"|"infochain_telegram_outbox"|"infochain_agent_ledger",query:Record<string,string>={},init:RequestInit={}):Promise<T>{
  if(!configured())throw new StoreError(503);
  const r=await fetch(dbUrl()+"/rest/v1/"+table+"?"+new URLSearchParams(query),{
    ...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{apikey:process.env.INFOCHAIN_STRATEGIES_SUPABASE_SECRET_KEY!,"Content-Type":"application/json",Prefer:"return=representation",...init.headers}
  });
  if(!r.ok)throw new StoreError(r.status);
  return r.json() as Promise<T>;
}
