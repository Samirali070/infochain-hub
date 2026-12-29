import { NextRequest } from "next/server";
import { GmxApiSdk } from "@gmx-io/sdk/v2";
import { scanDueStrategies } from "../../../strategyMonitor";
import { authorized,db,json,monitorEnabled,owner,sameOrigin,schedulerAuthorized } from "../store";
export const runtime="nodejs";
export const maxDuration=60;
const sdk=new GmxApiSdk({chainId:421614});
export async function POST(req:NextRequest){
  if(!monitorEnabled())return json({error:"Preview monitor not configured."},503);
  if(!schedulerAuthorized(req)&&!(authorized(req)&&sameOrigin(req)))return json({error:"Unauthorized."},401);
  try{return json(await scanDueStrategies(owner()!,db,p=>sdk.fetchOhlcv(p)));}
  catch{return json({error:"Monitor database unavailable."},502);}
}
