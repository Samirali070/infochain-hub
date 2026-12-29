import {test} from "node:test";
import assert from "node:assert/strict";
import {discoverScanSymbols,scanMarketBatch,scanStatus,MAX_SCAN_MARKETS,SCAN_CONCURRENCY} from "../src/app/marketScanner.ts";
const market=(symbol,index="1",extra={})=>({symbol,isListed:true,isSpotOnly:false,indexTokenAddress:"0x"+index.repeat(40),...extra});
test("listed USD perps only; deduplicate pools and exclude ambiguous index symbols",()=>{
  assert.deepEqual(discoverScanSymbols([
    market("BTC/USD [WBTC-USDC.SG]"),market("BTC/USD [WBTC-WBTC]"),
    market("ETH/USD [WETH-USDC.SG]","2"),market("LINK/USD [LINK-USDC.SG]","3"),
    market("SOL/USD [SOL-USDC.SG]","4",{isListed:false}),market("ABC/USD","5",{isSpotOnly:true}),
    market("BAD/EUR","6"),market("ARB/USD","7"),market("ARB/USD","8"),
    market("INJECT/USD","9",{indexTokenAddress:"invalid"}),null
  ]),["BTC","ETH","LINK"]);
  assert.throws(()=>discoverScanSymbols(null));
});
test("scanner bounds history and concurrency and retains other results when one market fails",async()=>{
  let active=0,peak=0;
  const symbols=["BTC","ETH","LINK","SOL","ARB","AVAX","DOGE"];
  const rows=await scanMarketBatch(symbols,500,async(symbol,limit)=>{
    assert.equal(limit,500);
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,2));active--;
    if(symbol==="LINK")throw new Error("Missing candle");
    return {symbol};
  });
  assert.equal(peak,SCAN_CONCURRENCY);
  assert.deepEqual(rows.map(r=>r.symbol),symbols);
  assert.deepEqual(rows[2],{symbol:"LINK",ok:false,error:"Missing candle"});
  assert.equal(rows.filter(r=>r.ok).length,6);
  await assert.rejects(scanMarketBatch(["BTC"],2000,async()=>0));
  await assert.rejects(scanMarketBatch(Array.from({length:MAX_SCAN_MARKETS+1},(_,i)=>"M"+i),250,async()=>0));
  await assert.rejects(scanMarketBatch(["BTC","BTC"],250,async()=>0));
});
test("current match is distinct from historical or incomplete candle",()=>{
  const duration=3600000, now=Date.UTC(2026,0,1,12,30), ts=Date.UTC(2026,0,1,11);
  assert.equal(scanStatus({timestamp:ts,matched:true},duration,now),"MATCH");
  assert.equal(scanStatus({timestamp:ts,matched:false},duration,now),"WAIT");
  assert.equal(scanStatus({timestamp:ts-duration,matched:true},duration,now),"STALE");
  assert.equal(scanStatus({timestamp:ts+duration,matched:true},duration,now),"STALE");
});
