import { NextRequest, NextResponse } from "next/server";
import { session } from "../auth";

const db = (query: string, init: RequestInit = {}) =>
  fetch(`${process.env.SUPABASE_URL}/rest/v1/logs${query}`, {
    ...init, cache: "no-store",
    headers: { apikey: process.env.SUPABASE_SECRET_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`, "Content-Type": "application/json" },
  });
const no = (status: number) => NextResponse.json({ error: "unavailable" }, { status });

export async function GET(req: NextRequest) {
  const user = session(req.cookies.get("ic")?.value);
  if (!user || req.nextUrl.searchParams.get("address")?.toLowerCase() !== user) return no(401);
  const owner = user === process.env.OWNER_ADDRESS?.toLowerCase();
  if(process.env.VERCEL_ENV!=="production")return NextResponse.json({owner,logs:[],available:false},{headers:{"Cache-Control":"no-store"}});
  const r = await db(`?select=*&order=id.desc&limit=50${owner ? "" : `&address=eq.${user}`}`);
  return r.ok ? NextResponse.json({ owner, logs: await r.json() }) : no(502);
}

export async function POST(req: NextRequest) {
  if(process.env.VERCEL_ENV!=="production")return no(503);
  const user = session(req.cookies.get("ic")?.value);
  if (!user) return no(401);
  const { action } = await req.json();
  const r = await db("", { method: "POST", body: JSON.stringify({ address: user, action: String(action).slice(0, 200) }) });
  return r.ok ? NextResponse.json({ ok: true }) : no(502);
}
