import {scanDueStrategies,type MonitorDb} from "../../../src/app/strategyMonitor.ts";
import {scanPaperRuns,type PaperDb} from "../../../src/app/paperWorker.ts";

import {scanTelegram,telegramBot,readPolicyKill,type TelegramDb} from "../../../src/app/telegramWorker.ts";

// The scheduler is separate from Vercel and cannot execute trades.
// Pin this function to the dedicated preview project. Never log request bodies,
// runtime keys, raw database errors or unsanitized provider responses.
const PREVIEW_URL="https://kgwfpqqltxfinkwfddil.supabase.co";
const CANDLE_URL="https://arbitrum-sepolia-test.gmxapi.ai/v1/prices/ohlcv";
declare const Deno:{env:{get(name:string):string|undefined};serve(handler:(req:Request)=>Promise<Response>):unknown};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return json({error:"Method not allowed."},405);
  const token=req.headers.get("x-infochain-ticket")??"";
  if(!/^[a-f0-9]{64}$/.test(token))return json({error:"Unauthorized."},401);
  const url=Deno.env.get("SUPABASE_URL");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(url!==PREVIEW_URL||!key)return json({error:"Preview worker unavailable."},503);
  async function rest<T>(table:Parameters<MonitorDb>[0]|Parameters<PaperDb>[0]|Parameters<TelegramDb>[0]|"rpc/infochain_consume_monitor_ticket",query:Record<string,string>,init:RequestInit={}):Promise<T>{
    const r=await fetch(PREVIEW_URL+"/rest/v1/"+table+"?"+new URLSearchParams(query),{
      ...init,redirect:"error",signal:AbortSignal.timeout(8000),
      headers:{apikey:key!,Authorization:"Bearer "+key!,"Content-Type":"application/json",Prefer:"return=representation"}
    });
    if(!r.ok)throw new Error("Database unavailable.");
    return r.json() as Promise<T>;
  }
  try{
    // One-use, short-lived token issued by the database and bound to the preview owner.
    const wallet=await rest<string|null>("rpc/infochain_consume_monitor_ticket",{},{
      method:"POST",body:JSON.stringify({p_ticket:token})
    });
    if(typeof wallet!=="string"||!/^0x[0-9a-f]{40}$/.test(wallet))return json({error:"Unauthorized."},401);
    const fetchCandles=async (p:{symbol:string;timeframe:string;limit:number})=>{
      const r=await fetch(CANDLE_URL+"?"+new URLSearchParams({symbol:p.symbol,timeframe:p.timeframe,limit:String(p.limit)}),{
        redirect:"error",signal:AbortSignal.timeout(12000)
      });
      if(!r.ok)throw new Error("Candle data unavailable.");
      return r.json();
    };
    const [outcome,paper]=await Promise.all([scanDueStrategies(wallet,rest,fetchCandles),scanPaperRuns(wallet,rest,fetchCandles).catch(()=>({due:0,checked:0,unavailable:0,skipped:0,errors:1}))]);
    let telegram:unknown={configured:false};
    const botToken=Deno.env.get("INFOCHAIN_TELEGRAM_BOT_TOKEN");
    const site=Deno.env.get("INFOCHAIN_TELEGRAM_SITE_URL")??"";
    if(Deno.env.get("INFOCHAIN_TELEGRAM_ENABLED")==="true"&&botToken&&/^https:\/\/infochain-hub-dhvi-[a-z0-9-]+-agents-38af\.vercel\.app\/?$/.test(site)){
      try{telegram=await scanTelegram(wallet,rest,telegramBot(botToken),site,Date.now,readPolicyKill);}
      catch{telegram={configured:true,error:"Telegram check unavailable."};}
    }
    return json({...outcome,paper,telegram},outcome.errors>0||outcome.unavailable>0||paper.errors>0||paper.unavailable>0?502:200);
  }catch{return json({error:"Preview monitor unavailable."},502);}
});
