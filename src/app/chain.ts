import { BrowserProvider, Contract, parseUnits } from "ethers";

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

export async function setChainKill(killed: boolean) {
  const c = await contract();
  await (await c.setKill(killed, fees())).wait();
}
