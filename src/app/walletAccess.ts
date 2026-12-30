import {BrowserProvider,JsonRpcSigner,hexlify,toUtf8Bytes} from "ethers";

type Wallet = NonNullable<Window["ethereum"]>;
export async function assertWalletContext(eth:Wallet|undefined,user:string){
  if(!eth||!/^0x[0-9a-f]{40}$/i.test(user))throw Error("Connect your testnet wallet.");
  const accounts=await eth.request({method:"eth_accounts"});
  if(accounts[0]?.toLowerCase()!==user.toLowerCase()||await eth.request({method:"eth_chainId"})!=="0x66eee")throw Error("Wallet or network changed. Select Arbitrum Sepolia.");
}
export async function strictSigner(user:string){
  const eth=window.ethereum;
  await assertWalletContext(eth,user);
  const signer=new JsonRpcSigner(new BrowserProvider(eth!),user);
  await assertWalletContext(eth,user);
  if((await signer.getAddress()).toLowerCase()!==user.toLowerCase())throw Error("Wallet changed.");
  return signer;
}
let pending:Promise<void>|null=null;
let pendingWallet="";
export function ensureWalletLogin(address:string):Promise<void>{
  const user=address.toLowerCase();
  if(pending)return pendingWallet===user?pending:Promise.reject(Error("Another wallet login is pending."));
  pendingWallet=user;
  pending=(async()=>{
    const eth=window.ethereum;
    await assertWalletContext(eth,user);
    const status=await fetch("/api/login?address="+encodeURIComponent(user),{cache:"no-store"});
    if(!status.ok)throw Error("Login status unavailable.");
    if((await status.json()).authorized===true)return;
    await assertWalletContext(eth,user);
    const time=Date.now();
    const message=`InfoChain login on ${location.host}\nAddress: ${user}\nTime: ${time}`;
    const signature=await eth!.request({method:"personal_sign",params:[hexlify(toUtf8Bytes(message)),user]});
    await assertWalletContext(eth,user);
    const result=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({address:user,time,signature})});
    if(!result.ok)throw Error("Wallet login failed.");
  })().finally(()=>{pending=null;pendingWallet="";});
  return pending;
}
