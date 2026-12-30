import { Contract, JsonRpcProvider, parseUnits } from "ethers";

import {strictSigner,assertWalletContext} from "./walletAccess";

const ADDRESS = "0x1969eDF8B47506D91f6733E8f3d7DE9c19272d05";
const ABI = ["function setLimits(uint256,uint8)", "function setKill(bool)"];
const fees = () => ({ maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.01", "gwei") });

export async function saveChainLimits(usd:number,leverage:number,user:string){
  if(!Number.isSafeInteger(usd)||usd<=0||!Number.isInteger(leverage)||leverage<1||leverage>10)throw Error("Invalid policy limits.");
  await assertWalletContext(window.ethereum,user);
  const existing=await readChain(user);
  if(existing.maxTrade===usd&&existing.maxLev===leverage)return {changed:false,state:existing};
  const c=new Contract(ADDRESS,ABI,await strictSigner(user));
  const tx=await c.setLimits(BigInt(usd),leverage,fees());
  if((await tx.wait())?.status!==1)throw Error("Policy receipt unverified.");
  const state=await readChain(user);
  if(state.maxTrade!==usd||state.maxLev!==leverage)throw Error("Policy limits unverified.");
  return {changed:true,state};
}

export async function setChainKill(killed:boolean,user:string){
  await assertWalletContext(window.ethereum,user);
  const existing=await readChain(user);
  if(existing.killed===killed)return {hash:null,state:existing};
  const signer=await strictSigner(user);
  const tx = await new Contract(ADDRESS, ABI, signer).setKill(killed, fees());
  const receipt = await tx.wait();
  if (receipt?.status !== 1) throw new Error(`Policy receipt unverified. Check ${tx.hash}.`);
  const state = await readChain(user);
  if (state.killed !== killed) throw new Error(`Policy state unverified. Check ${tx.hash}.`);
  return { hash:tx.hash as string, state };
}

const READ_ABI = [
  "function limits(address) view returns (uint256 maxTradeUsd, uint8 maxLeverage, bool killed)",
  "function isAllowed(address,uint256,uint8) view returns (bool)",
];
const reader = () => new Contract(ADDRESS, READ_ABI, new JsonRpcProvider("https://sepolia-rollup.arbitrum.io/rpc"));

export async function readChain(user: string) {
  const l = await reader().limits(user);
  return { maxTrade: Number(l.maxTradeUsd), maxLev: Number(l.maxLeverage), killed: Boolean(l.killed) };
}

export async function chainAllows(user: string, usd: number, leverage: number): Promise<boolean> {
  return reader().isAllowed(user, BigInt(Math.ceil(usd)), Math.min(255, Math.ceil(leverage)));
}
