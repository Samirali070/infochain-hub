/** Read-only research universe. A listed market is not a guarantee of candle availability or execution eligibility. */
type MarketRecord={symbol:unknown;isListed:unknown;isSpotOnly:unknown;indexTokenAddress:unknown};
export const SCAN_LIMITS=[250,500,1000] as const;
export type ScanLimit=typeof SCAN_LIMITS[number];
export const MAX_SCAN_MARKETS=12;
export const SCAN_CONCURRENCY=3;

export function discoverScanSymbols(raw:unknown):string[]{
  if(!Array.isArray(raw))throw new Error("GMX market list unavailable.");
  const bySymbol=new Map<string,{symbol:string;indices:Set<string>}>();
  for(const entry of raw){
    if(!entry||typeof entry!=="object")continue;
    const m=entry as MarketRecord;
    if(m.isListed!==true||m.isSpotOnly!==false||typeof m.symbol!=="string"||typeof m.indexTokenAddress!=="string"||!/^0x[0-9a-f]{40}$/i.test(m.indexTokenAddress))continue;
    const match=m.symbol.match(/^([A-Za-z0-9][A-Za-z0-9._-]{0,24})\/USD(?:\s|\[|$)/);
    if(!match)continue;
    const symbol=match[1], key=symbol.toUpperCase();
    const group=bySymbol.get(key)??{symbol,indices:new Set<string>()};
    group.indices.add(m.indexTokenAddress.toLowerCase());
    bySymbol.set(key,group);
  }
  // Distinct index tokens with the same candle symbol cannot be disambiguated.
  return [...bySymbol.values()].filter(x=>x.indices.size===1).map(x=>x.symbol).sort((a,b)=>a.localeCompare(b));
}

export type ScanRow<T>={symbol:string;ok:true;value:T}|{symbol:string;ok:false;error:string};
export async function scanMarketBatch<T>(symbols:readonly string[],limit:ScanLimit,scan:(symbol:string,limit:ScanLimit)=>Promise<T>):Promise<ScanRow<T>[]>{
  if(!SCAN_LIMITS.includes(limit)||symbols.length<1||symbols.length>MAX_SCAN_MARKETS||
    new Set(symbols).size!==symbols.length||symbols.some(s=>!/^([A-Za-z0-9][A-Za-z0-9._-]{0,24})$/.test(s)))throw new Error("Invalid scanner selection.");
  const results:ScanRow<T>[]=[];
  for(let i=0;i<symbols.length;i+=SCAN_CONCURRENCY){
    const batch=await Promise.all(symbols.slice(i,i+SCAN_CONCURRENCY).map(async(symbol):Promise<ScanRow<T>>=>{
      try{return {symbol,ok:true,value:await scan(symbol,limit)};}
      catch(e){return {symbol,ok:false,error:e instanceof Error?e.message.slice(0,200):"Candle data unavailable."};}
    }));
    results.push(...batch);
  }
  return results;
}
export function scanStatus(latest:{timestamp:number;matched:boolean},interval:number,now=Date.now()):"MATCH"|"WAIT"|"STALE"{
  if(!Number.isFinite(interval)||interval<=0||!Number.isFinite(now)||latest.timestamp!==Math.floor(now/interval)*interval-interval)return "STALE";
  return latest.matched?"MATCH":"WAIT";
}
