import { verifyMessage } from "ethers";
import { NextRequest, NextResponse } from "next/server";
import { makeToken, session } from "../auth";
import {parseLogin} from "./validation";
import {boundedBody,sameOrigin} from "../strategies/store";

export async function GET(req:NextRequest){
  const address=req.nextUrl.searchParams.get("address")?.toLowerCase();
  return NextResponse.json({authorized:!!address&&/^0x[0-9a-f]{40}$/.test(address)&&session(req.cookies.get("ic")?.value)===address},{headers:{"Cache-Control":"no-store"}});
}

export async function POST(req: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!process.env.SESSION_SECRET) return fail("Login is not set up yet.", 503);
  try {
    if(!sameOrigin(req))return fail("Invalid request origin.",403);
    const {user,time,signature}=parseLogin(await boundedBody(req));
    const message = `InfoChain login on ${req.headers.get("host")}\nAddress: ${user}\nTime: ${time}`;
    if (verifyMessage(message, signature).toLowerCase() !== user) return fail("Bad signature.", 401);
    let logged = "preview audit storage not configured";
    if(process.env.VERCEL_ENV==="production")try {
      logged="database unreachable";
      const key = process.env.SUPABASE_SECRET_KEY!;
      const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/logs`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ address: user, action: "login" }),
      });
      logged = r.ok ? "ok" : `database error ${r.status}`;
    } catch {}
    const res = NextResponse.json({ ok: true, logged });
    res.cookies.set("ic", makeToken(user), { httpOnly: true, secure: true, sameSite: "strict", maxAge: 86400, path: "/" });
    return res;
  } catch {
    return fail("Login failed.", 400);
  }
}
