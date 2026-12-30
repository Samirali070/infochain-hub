import {NextRequest} from "next/server";
import {authorized,db,json,previewScheduleConfigured,sameOrigin,boundedBody,StoreError} from "../../strategies/store";
import {parseLimits,reserveBudget,verifyReservationSignal,type Budget} from "../../../aiBudget";
export const runtime="nodejs";
const walletFor=(req:NextRequest)=>{const w=authorized(req);return w&&req.headers.get("x-infochain-wallet")?.toLowerCase()===w?w:null;};
const load=async(wallet:string)=>(await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,limit:"1",select:"revision,limits,day,spent_cents,last_attempt,signals"}))[0]??null;
const unavailable=()=>json({error:"Preview AI budget unavailable."},503);
export async function GET(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=walletFor(req);if(!wallet)return json({error:"Owner login required."},401);
  try{return json({budget:await load(wallet)});}catch{return unavailable();}
}
export async function PUT(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let limits,revision;
  try{const b=await boundedBody(req);if(!b||Object.keys(b).length!==2||!(b.revision===null||Number.isSafeInteger(b.revision)&&b.revision>=0))throw Error();limits=parseLimits(b.limits);revision=b.revision;}catch{return json({error:"Invalid saved limits."},400);}
  try{
    const existing=await load(wallet);
    if((existing?.revision??null)!==revision)return json({error:"Limits or reservations changed. Refresh first."},409);
    if(!existing)await db("infochain_ai_budget",{},{method:"POST",body:JSON.stringify({wallet,limits})});
    else if(!(await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,revision:"eq."+revision},{method:"PATCH",body:JSON.stringify({limits,revision:revision+1})})).length)return json({error:"Limits changed. Refresh first."},409);
    return json({budget:await load(wallet)});
  }catch(e){return e instanceof StoreError&&e.status===409?json({error:"Limits changed. Refresh first."},409):unavailable();}
}
export async function POST(req:NextRequest){
  if(!previewScheduleConfigured()||process.env.INFOCHAIN_AI_EXECUTION_ENABLED!=="true"||process.env.INFOCHAIN_AI_ENABLED!=="true")return unavailable();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let body;try{body=await boundedBody(req);if(!body||Object.keys(body).length!==4)throw Error();}catch{return json({error:"Invalid reservation."},400);}
  try{
    const b=await load(wallet);if(!b)return json({error:"Save AI limits first."},409);
    let patch;try{
      // Cheap policy checks first. A failed or stale server signal never reserves budget.
      reserveBudget(b,body.intent,body.slippage,body.signalKey,Date.now());
      await verifyReservationSignal(body.signal,body.signalKey,async ({symbol,timeframe,limit})=>{
        try{
          const r=await fetch("https://arbitrum-sepolia-test.gmxapi.ai/v1/prices/ohlcv?"+new URLSearchParams({symbol,timeframe,limit:String(limit)}),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000)});
          if(!r.ok)throw Error();
          return await r.json();
        }catch{throw Error("Server candle data unavailable. No reservation made.");}
      });
      patch=reserveBudget(b,body.intent,body.slippage,body.signalKey,Date.now());
    }catch(e){return json({error:e instanceof Error?e.message:"Reservation blocked."},409);}
    const rows=await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,revision:"eq."+b.revision},{method:"PATCH",body:JSON.stringify(patch)});
    return rows.length?json({ok:true}):json({error:"Concurrent reservation. Review history."},409);
  }catch{return unavailable();}
}
