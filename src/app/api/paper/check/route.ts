import {NextRequest} from "next/server";
import {GmxApiSdk} from "@gmx-io/sdk/v2";
import {authorized,db,json,previewScheduleConfigured,sameOrigin} from "../../strategies/store";
import {scanPaperRuns} from "../../../paperWorker";
export const runtime="nodejs";
export const maxDuration=60;
const sdk=new GmxApiSdk({chainId:421614});
export async function POST(req:NextRequest){
  if(!previewScheduleConfigured())return json({error:"Preview paper monitor unavailable."},503);
  const wallet=authorized(req);
  if(!wallet||!sameOrigin(req)||req.headers.get("x-infochain-wallet")?.toLowerCase()!==wallet)return json({error:"Unauthorized."},403);
  try{return json(await scanPaperRuns(wallet,db,p=>sdk.fetchOhlcv(p)));}
  catch{return json({error:"Paper monitor unavailable."},502);}
}
