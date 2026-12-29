import { BrowserProvider, Contract, JsonRpcProvider, parseUnits } from "ethers";

const ADDRESS = "0x1969eDF8B47506D91f6733E8f3d7DE9c19272d05";
const ABI = ["function setLimits(uint256,uint8)", "function setKill(bool)"];
const fees = () => ({ maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.01", "gwei") });

async function contract() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eth = (window as any).ethereum;
  if (!eth) throw new Error("Install MetaMask first.");
  await eth.request({ method: "eth_requestAccounts" });
  await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x66eee" }] });
  return new Contract(ADDRESS, ABI, await new BrowserProvider(eth).getSigner());
}

export async function saveChainLimits(usd: number, leverage: number) {
  const c = await contract();
  await (await c.setLimits(BigInt(Math.round(usd)), Math.min(leverage, 10), fees())).wait();
}

export async function setChainKill(killed: boolean, user: string) {
  const eth = window.ethereum;
  if (!eth || !/^0x[0-9a-f]{40}$/i.test(user)) throw new Error("Connect a testnet wallet.");
  const accounts = await eth.request({method:"eth_accounts"});
  if (accounts[0]?.toLowerCase() !== user.toLowerCase() || await eth.request({method:"eth_chainId"}) !== "0x66eee") throw new Error("Wallet or network changed.");
  const signer = await new BrowserProvider(eth).getSigner(user);
  if ((await signer.getAddress()).toLowerCase() !== user.toLowerCase()) throw new Error("Wallet changed.");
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
