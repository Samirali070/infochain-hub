export function parseLogin(raw:unknown,now=Date.now()){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid login.");
  const {address,time,signature}=raw as Record<string,unknown>;
  if(typeof address!=="string"||!/^0x[0-9a-f]{40}$/i.test(address)||typeof time!=="number"||!Number.isSafeInteger(time)||Math.abs(now-time)>300000||typeof signature!=="string"||!/^0x[0-9a-f]{128,130}$/i.test(signature))throw Error("Invalid or expired login.");
  return {user:address.toLowerCase(),time,signature};
}
