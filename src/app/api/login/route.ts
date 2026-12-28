import { verifyMessage } from "ethers";
import { NextRequest, NextResponse } from "next/server";
import { makeToken } from "../auth";

export async function POST(req: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!process.env.SESSION_SECRET) return fail("Login is not set up yet.", 503);
  try {
    const { address, time, signature } = await req.json();
    const user = String(address).toLowerCase();
    if (Math.abs(Date.now() - Number(time)) > 300000) return fail("Login expired.", 401);
    const message = `InfoChain login on ${req.headers.get("host")}\nAddress: ${user}\nTime: ${time}`;
    if (verifyMessage(message, signature).toLowerCase() !== user) return fail("Bad signature.", 401);
    let logged = "database unreachable";
    try {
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
