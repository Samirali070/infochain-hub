import { createHmac, timingSafeEqual } from "crypto";

const sign = (v: string) => createHmac("sha256", process.env.SESSION_SECRET!).update(v).digest("hex");
export const makeToken = (address: string) => {
  const v = `${address}.${Date.now() + 86400000}`;
  return `${v}.${sign(v)}`;
};
export function session(token?: string): string | null {
  if (!token || !process.env.SESSION_SECRET) return null;
  const [address, exp, mac] = token.split(".");
  const good = Buffer.from(sign(`${address}.${exp}`));
  const got = Buffer.from(mac ?? "");
  return good.length === got.length && timingSafeEqual(good, got) && Number(exp) > Date.now() ? address : null;
}
