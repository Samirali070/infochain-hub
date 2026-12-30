import {NextRequest} from "next/server";
import {randomBytes} from "node:crypto";
import {authorized,boundedBody,db,json,previewScheduleConfigured,sameOrigin} from "../strategies/store";
import {challengeHash,PAIR_MS,type TelegramLink} from "../../telegramWorker";
const username=()=>/^[A-Za-z0-9_]{5,32}$/.test(process.env.INFOCHAIN_TELEGRAM_BOT_USERNAME??"")?process.env.INFOCHAIN_TELEGRAM_BOT_USERNAME!:null;
const allowed=(req:NextRequest)=>{const wallet=authorized(req);return wallet&&req.headers.get("x-infochain-wallet")?.toLowerCase()===wallet?wallet:null;};
const query=(wallet:string)=>({wallet:"eq."+wallet,limit:"1"});
const unavailable=()=>json({error:"Preview Telegram storage unavailable."},503);
export async function GET(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=allowed(req);if(!wallet)return json({error:"Owner login required."},401);
  try{
    const [row]=await db<TelegramLink[]>("infochain_telegram_links",query(wallet));
    const deliveries=await db<{status:string;created_at:string}[]>("infochain_telegram_outbox",{wallet:"eq."+wallet,select:"status,created_at",order:"created_at.desc",limit:"1"});
    return json({username:username(),linked:!!row?.chat_id,pending:!!row?.challenge_hash&&Date.now()-row.issued_at<=PAIR_MS,daily:row?.daily??true,trades:row?.trades??true,killAlerts:row?.kill_alerts??true,checkedAt:row?.last_worker_at??0,lastDelivery:deliveries[0]??null});
  }catch{return unavailable();}
}
export async function POST(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=allowed(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let body:Record<string,unknown>;
  try{body=await boundedBody(req);if(!body||typeof body!=="object"||Array.isArray(body))throw Error();}catch{return json({error:"Invalid request."},400);}
  try{
    const [row]=await db<TelegramLink[]>("infochain_telegram_links",query(wallet));
    let patch:Partial<TelegramLink>,code:string|undefined;
    if(body.action==="pair"&&Object.keys(body).length===1){
      if(!username())return json({error:"Bot username not configured."},503);
      if(row?.chat_id)return json({error:"Disconnect before pairing another chat."},409);
      if(row&&Date.now()-row.issued_at<30000)return json({error:"Please wait 30 seconds before generating another code."},429);
      code=randomBytes(24).toString("base64url");
      patch={challenge_hash:await challengeHash(code),issued_at:Date.now(),chat_id:null,linked_at:0};
    }else if(body.action==="disconnect"&&Object.keys(body).length===1){
      patch={challenge_hash:null,chat_id:null,linked_at:0};
    }else if(body.action==="preferences"&&Object.keys(body).length===4&&typeof body.killAlerts==="boolean"&&typeof body.daily==="boolean"&&typeof body.trades==="boolean"&&row?.chat_id){
      patch={daily:body.daily,trades:body.trades,kill_alerts:body.killAlerts,...(body.killAlerts!==row.kill_alerts?{last_killed:null,kill_changed_at:0}:{})};
    }else return json({error:"Invalid notification action."},400);
    if(!row){
      if(!code)return json({ok:true});
      await db("infochain_telegram_links",{}, {method:"POST",body:JSON.stringify({wallet,...patch})});
    }else{
      const updated=await db<TelegramLink[]>("infochain_telegram_links",{...query(wallet),revision:"eq."+row.revision},{method:"PATCH",body:JSON.stringify({...patch,revision:row.revision+1})});
      if(!updated.length)return json({error:"Settings changed. Refresh and retry."},409);
    }
    return json({ok:true,...(code?{link:"https://t.me/"+username()+"?start="+code,expiresIn:PAIR_MS/1000}:{})});
  }catch{return unavailable();}
}
