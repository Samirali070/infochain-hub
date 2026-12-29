import test from "node:test";
import assert from "node:assert/strict";
// Local synthetic runtime: no live credentials or external requests.
const env={SUPABASE_URL:"https://kgwfpqqltxfinkwfddil.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-only"};
let handler;
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn;}};
await import("../supabase/functions/infochain-preview-monitor/index.ts");
const req=(token,method="POST")=>new Request("https://example.invalid",{method,headers:{"x-infochain-ticket":token}});
test("edge worker rejects bad method, missing ticket, and non-preview configuration before fetch",async()=>{
  const prior=globalThis.fetch;
  globalThis.fetch=async()=>{assert.fail("Unexpected network request");};
  try{
    assert.equal((await handler(req("","GET"))).status,405);
    assert.equal((await handler(req(""))).status,401);
    env.SUPABASE_URL="https://other.supabase.co";
    assert.equal((await handler(req("a".repeat(64)))).status,503);
  }finally{env.SUPABASE_URL="https://kgwfpqqltxfinkwfddil.supabase.co";globalThis.fetch=prior;}
});
test("edge worker requires consumed ticket and does not trust body or requester wallet",async()=>{
  const prior=globalThis.fetch;let calls=0;
  globalThis.fetch=async(url,init)=>{
    calls++;assert.match(url,/\/rpc\/infochain_consume_monitor_ticket\?/);assert.equal(JSON.parse(init.body).p_ticket,"a".repeat(64));
    return Response.json(null);
  };
  try{assert.equal((await handler(req("a".repeat(64)))).status,401);assert.equal(calls,1);}
  finally{globalThis.fetch=prior;}
});
