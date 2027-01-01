/** Server-only call path uses a pinned Sepolia RPC and the existing app policy.
 * This is an application gate; it does not confer authority over GMX. */
import {Interface} from "ethers";
const RPC="https://sepolia-rollup.arbitrum.io/rpc";
const ADDRESS="0x1969eDF8B47506D91f6733E8f3d7DE9c19272d05";
const abi=new Interface(["function limits(address) view returns (uint256,uint8,bool)","function isAllowed(address,uint256,uint8) view returns (bool)"]);
export function decodePolicy(raw:unknown) {
  if(typeof raw!=="string"||!/^0x[0-9a-f]{192}$/i.test(raw))throw Error("On-chain policy unavailable.");
  const [cap,lev,kill]=[2,66,130].map(i=>BigInt("0x"+raw.slice(i,i+64)));
  if(cap>BigInt(Number.MAX_SAFE_INTEGER)||lev>BigInt(255)||(kill!==BigInt(0)&&kill!==BigInt(1)))throw Error("On-chain policy unavailable.");
  return {maxTrade:Number(cap),maxLeverage:Number(lev),killed:kill===BigInt(1)};
}
export function enforcePolicy(policy:ReturnType<typeof decodePolicy>,amount:number,leverage:number,allowed:unknown){
  if(typeof allowed!=="string"||!/^0x[0-9a-f]{64}$/i.test(allowed)||BigInt(allowed)>BigInt(1))throw Error("On-chain policy unavailable.");
  if(!Number.isFinite(amount)||amount<=0||!Number.isFinite(leverage)||leverage<1||policy.killed||
      Math.ceil(amount)>policy.maxTrade||Math.ceil(leverage)>policy.maxLeverage||BigInt(allowed)!==BigInt(1))
    throw Error("On-chain limits or kill switch block this order.");
}
export async function verifyChainPolicy(wallet:string,amount:number,leverage:number){
  if(!/^0x[0-9a-f]{40}$/i.test(wallet)||!Number.isFinite(amount)||amount<=0||!Number.isFinite(leverage)||leverage<1||leverage>10)throw Error("Invalid policy review.");
  async function call(method:string,params:unknown[]){
    try{
      const response=await fetch(RPC,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
      const body=await response.json();
      if(!response.ok||body.error||body.id!==1||typeof body.result!=="string")throw Error();
      return body.result as string;
    }catch{throw Error("On-chain policy unavailable.");}
  }
  const chain=await call("eth_chainId",[]);
  if(chain.toLowerCase()!=="0x66eee")throw Error("On-chain policy unavailable.");
  // Both reads at the same block; rechecked after the candle verification.
  const block=await call("eth_blockNumber",[]);
  if(!/^0x[0-9a-f]+$/i.test(block))throw Error("On-chain policy unavailable.");
  const read=(name:string,args:unknown[])=>call("eth_call",[{to:ADDRESS,data:abi.encodeFunctionData(name,args)},block]);
  const [limits,allowed]=await Promise.all([read("limits",[wallet]),read("isAllowed",[wallet,BigInt(Math.ceil(amount)),Math.ceil(leverage)])]);
  enforcePolicy(decodePolicy(limits),amount,leverage,allowed);
}
