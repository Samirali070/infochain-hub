import { GmxApiSdk } from "@gmx-io/sdk/v2";
import {receiptOutcome} from "./txLifecycle";
import {strictSigner,assertWalletContext} from "./walletAccess";
import { chainAllows } from "./chain";
import { reviewCloseBatch, samePosition, positionSize, closeSize, requestedReductionObserved } from "./closeReview";
import { estimateEntryLiquidation, validateTriggers } from "./triggerValidation";
import { Contract, ZeroAddress, ZeroHash, parseUnits, type JsonRpcSigner } from "ethers";

export const sdk = new GmxApiSdk({ chainId: 421614 });
const ROUTER = "0x3Fb6d5429612588510341eA60AacC282dB264295";
const VAULT = "0x1b8AC606de71686fd2a1AEDEcb6E0EFba28909a2";
const SPENDER = "0x72F13a44C8ba16a678CAD549F17bc9e06d2B8bD2";
const ABI = [
  "function multicall(bytes[]) payable returns (bytes[])",
  "function sendWnt(address,uint256) payable",
  "function sendTokens(address,address,uint256) payable",
  "function createOrder(((address,address,address,address,address,address,address[]),(uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256),uint8,uint8,bool,bool,bool,bytes32,bytes32[])) payable returns (bytes32)",
];
const ERC20 = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
];
const gas = () => ({ maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.03", "gwei") });
import { exactCents, isFreshQuote, priceBound } from "./aiReview";
import { localProposalChecks, type TradingIntent, type ProposalPolicy } from "./aiIntent";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export type Position = { indexName: string; marketAddress: string; collateralTokenAddress: string; isLong: boolean; sizeInUsd: bigint | string; markPrice: bigint | string; liquidationPrice?: bigint | string | number };

export async function marketInfo(name: "BTC" | "ETH" | "LINK") {
  const [markets, tokens] = await Promise.all([sdk.fetchMarkets(), sdk.fetchTokens()]);
  const market = markets.find((m) => m.symbol.startsWith(`${name}/USD`) && m.symbol.includes("USDC.SG"));
  const usdc = tokens.find((t) => t.symbol === "USDC.SG");
  const index = tokens.find((t) => market && same(t.address, market.indexTokenAddress));
  if (!market || !usdc || !index) throw new Error(`${name} is not available on GMX testnet.`);
  const prices=await sdk.fetchTokenPrices({signal:AbortSignal.timeout(8000)});
  const stamp=prices.originTs<1e12?prices.originTs*1000:prices.originTs;
  const oracle=Object.entries(prices.prices).find(([address])=>same(address,index.address))?.[1];
  if(!oracle||!isFreshQuote(stamp)||oracle.minPrice<=BigInt(0)||oracle.maxPrice<oracle.minPrice)throw Error("GMX Sepolia oracle price unavailable or stale.");
  const price=Number((oracle.minPrice+oracle.maxPrice)/BigInt(2))/1e30;
  const factors=market.leverageTiers?.map(t=>Number(t.minCollateralFactor)/1e30)??[];
  const minCollateralFactor=factors.length?Math.max(...factors):NaN;
  const minPositionSizeUsd = Number(market.minPositionSizeUsd??NaN)/1e30;
  const minCollateralUsd = Number(market.minCollateralUsd??NaN)/1e30;
  return { market: market.marketTokenAddress, usdc, decimals: index.decimals, price, stamp, minCollateralFactor, minPositionSizeUsd, minCollateralUsd };
}

export async function usdcBalance(user: string) {
  const usdc=(await sdk.fetchTokens()).find(t=>t.symbol==="USDC.SG");
  if(!usdc)throw Error("GMX Sepolia collateral unavailable.");
  const signer = await strictSigner(user);
  return Number(await new Contract(usdc.address, ERC20, signer).balanceOf(user)) / 10 ** usdc.decimals;
}

type Order = { market: string; collateral: string; size: bigint; worst: bigint; trigger?: bigint; type: 2 | 3 | 4 | 5 | 6; isLong: boolean; margin: bigint };

const triggerLocks = new Set<string>();
const triggerCooldown = new Map<string, number>();

async function send(user: string, ...orders: Order[]) {
  const triggers = orders.filter(
    o => o.type === 5 || o.type === 6
  );

  if (!triggers.length) {
    return sendUnchecked(user, ...orders);
  }

  const keys = triggers.map(
    o => `${user.toLowerCase()}:${o.market.toLowerCase()}:${o.isLong}:${o.type}`
  );

  if (new Set(keys).size !== keys.length) {
    throw new Error("Duplicate SL/TP in transaction.");
  }

  const now = Date.now();

  if (keys.some(k =>
    triggerLocks.has(k) ||
    (triggerCooldown.get(k) ?? 0) > now
  )) {
    throw new Error("Recent SL/TP request. Wait and check open orders.");
  }

  keys.forEach(k => triggerLocks.add(k));

  let attempted = false;

  try {
    const raw = await sdk.fetchOrders({ address: user });

    if (!Array.isArray(raw)) {
      throw new Error("Could not verify existing GMX orders.");
    }

    const existing = raw as unknown as {
      marketAddress: string;
      isLong: boolean;
      orderType: number;
    }[];

    for (const e of existing) {
      if (
        typeof e.marketAddress !== "string" ||
        typeof e.isLong !== "boolean" ||
        !Number.isInteger(Number(e.orderType))
      ) {
        throw new Error("Invalid GMX order data.");
      }
    }

    for (const o of triggers) {
      const duplicate = existing.some(e =>
        same(e.marketAddress, o.market) &&
        e.isLong === o.isLong &&
        Number(e.orderType) === o.type
      );

      if (duplicate) {
        const label = o.type === 6
          ? "Stop loss"
          : "Take profit";

        throw new Error(
          `${label} already exists. Cancel the existing order first.`
        );
      }
    }

    attempted = true;
    return await sendUnchecked(user, ...orders);

  } finally {
    for (const key of keys) {
      triggerLocks.delete(key);
      if (attempted) {
        triggerCooldown.set(key, Date.now() + 120000);
      }
    }
  }
}

async function sendUnchecked(user: string, ...orders: Order[]) {
  return sendWithSigner(user, await strictSigner(user), orders);
}

async function sendWithSigner(user: string, signer: JsonRpcSigner, orders: Order[], beforeSend?: () => Promise<void>, onBroadcast?: (hash:string)=>Promise<void>) {
  const from = await signer.getAddress();

  if (!same(from, user)) {
    throw new Error("Wallet account changed.");
  }
  const router = new Contract(ROUTER, ABI, signer);
  let fee = parseUnits("0.001", "ether");
  for (let attempt = 0; attempt < 3; attempt++) {
    const z = ZeroAddress;
    const calls: string[] = [];
    for (const o of orders) {
      const trigger = o.type === 5 || o.type === 6;
      const order = [
        [from, z, z, z, o.market, o.collateral, []],
        [o.size, 0, o.trigger ?? 0, o.worst, fee, 0, 0, 0],
        o.type, 0, o.isLong, false, trigger, ZeroHash, [],
      ];
      calls.push(router.interface.encodeFunctionData("sendWnt", [VAULT, fee]));
      if (o.margin > BigInt(0)) calls.push(router.interface.encodeFunctionData("sendTokens", [o.collateral, VAULT, o.margin]));
      calls.push(router.interface.encodeFunctionData("createOrder", [order]));
    }
    let broadcast = false;
    try {
      if (beforeSend) await beforeSend();
      await assertWalletContext(window.ethereum,user);
      const tx = await router.multicall(calls, { value: fee * BigInt(orders.length), ...gas() });
      broadcast = true;
      // Record the reported hash before waiting for a receipt; logging failure cannot trigger a resend.
      if(onBroadcast)await onBroadcast(tx.hash).catch(()=>{});
      // Once broadcast, never retry a transaction on a receipt/wait error.
      // Keep its hash even if the RPC cannot confirm it.
      let receipt;
      try { receipt=await tx.wait(); }
      catch(error){return receiptOutcome(tx.hash,undefined,error);}
      return receiptOutcome(tx.hash,receipt);
    } catch (e) {
      if (broadcast || beforeSend) throw e;
      const data = String((e as { data?: string }).data ?? "");
      if (!data.startsWith("0x5dac504d")) throw e;
      fee = (BigInt("0x" + data.slice(10, 74)) * BigInt(13)) / BigInt(10);
      if (fee > parseUnits("0.01", "ether")) throw new Error("GMX fee too high right now.");
    }
  }
  throw new Error("Could not set the GMX fee.");
}

const worstPrice = (price30: bigint, decimals: number, buying: boolean) =>
  (price30 * BigInt(buying ? 102 : 98)) / BigInt(100) / BigInt("1" + "0".repeat(decimals));

export async function openPosition(user: string, name: "BTC" | "ETH" | "LINK", isLong: boolean, margin: number, leverage: number, stopLoss?: number, takeProfit?: number, limitPrice?: number) {
  if (!Number.isFinite(margin) || margin <= 0 ||
      !Number.isFinite(leverage) || leverage < 1) {
    throw new Error("Invalid margin or leverage.");
  }

  for (const price of [stopLoss, takeProfit, limitPrice]) {
    if (price !== undefined && (!Number.isFinite(price) || price <= 0)) {
      throw new Error("Invalid order price.");
    }
  }

  if (limitPrice && (stopLoss || takeProfit)) {
    throw new Error("Place the limit entry first, then set SL/TP after execution.");
  }

  if (!/^0x[0-9a-fA-F]{40}$/.test(user) || leverage > 10 || margin < 0.01) {
    throw new Error("Invalid wallet, margin or leverage.");
  }
  if (!(await chainAllows(user, margin, leverage))) throw new Error("Blocked by on-chain guardrails.");
  const m = await marketInfo(name);

  if (!Number.isFinite(m.price) || m.price <= 0) {
    throw new Error("Market price unavailable.");
  }

  if(!exactCents(margin)||!exactCents(margin*leverage)||!Number.isFinite(m.minCollateralUsd)||!Number.isFinite(m.minPositionSizeUsd)||margin<m.minCollateralUsd||margin*leverage<m.minPositionSizeUsd)throw Error("Exact cent collateral and size must meet GMX market minimums.");
  if (stopLoss || takeProfit) {
    const liquidation = estimateEntryLiquidation(m.price, leverage, m.minCollateralFactor, isLong);
    validateTriggers(isLong, m.price, liquidation, stopLoss ?? 0, takeProfit ?? 0);
    // An existing position may merge with the new size; a standalone estimate
    // cannot validate that combined position. Set its SL/TP after execution.
    const existing = (await sdk.fetchPositionsInfo({ address: user })).some(
      p => same(p.marketAddress, m.market) && same(p.collateralTokenAddress, m.usdc.address) &&
        p.isLong === isLong && BigInt(p.sizeInUsd) > BigInt(0)
    );
    if (existing) throw new Error("Position already exists. Set SL/TP after the increase executes.");
  }

  const signer = await strictSigner(user);
  if (!same(await signer.getAddress(), user)) throw new Error("Wrong wallet account selected.");
  const amount = parseUnits(margin.toFixed(2), m.usdc.decimals);
  const token = new Contract(m.usdc.address, ERC20, signer);
  if ((await token.balanceOf(user)) < amount) throw new Error("Not enough USDC.SG in your wallet.");
  if ((await token.allowance(user, SPENDER)) < amount) {
    await assertWalletContext(window.ethereum,user);
    const receipt=await (await token.approve(SPENDER, amount, gas())).wait();
    if(receipt?.status!==1)throw Error("Token approval not verified.");
  }
  if (!(await chainAllows(user, margin, leverage))) throw new Error("Blocked by on-chain guardrails.");
  // A collateral approval can leave the original price stale. Do not silently reprice an already reviewed order.
  if(!isFreshQuote(m.stamp))throw Error("Market quote expired. Review the current price before ordering.");
  if(stopLoss||takeProfit){
    const fresh=await marketInfo(name);
    if(!same(fresh.market,m.market)||!same(fresh.usdc.address,m.usdc.address)||!isFreshQuote(m.stamp))throw Error("Market changed. Review again.");
    validateTriggers(isLong,fresh.price,estimateEntryLiquidation(fresh.price,leverage,fresh.minCollateralFactor,isLong),stopLoss??0,takeProfit??0);
    const positions=await sdk.fetchPositionsInfo({address:user});
    if(!Array.isArray(positions)||positions.some(p=>!same(p.account,user)||same(p.marketAddress,m.market)&&same(p.collateralTokenAddress,m.usdc.address)&&p.isLong===isLong&&BigInt(p.sizeInUsd)>BigInt(0)))throw Error("Position changed or unavailable. Review again.");
  }
  if(!isFreshQuote(m.stamp))throw Error("Market quote expired. Review again.");
  const size = parseUnits((margin * leverage).toFixed(2), 30);
  const scale = BigInt("1" + "0".repeat(m.decimals));
  if (limitPrice && limitPrice > 0) {
    const trig30 = parseUnits(limitPrice.toFixed(2), 30);
    const submission = await send(user, {
      market: m.market, collateral: m.usdc.address, margin: amount, type: 3, isLong,
      size, trigger: trig30 / scale, worst: worstPrice(trig30, m.decimals, isLong),
    });
    return submission;
  }
  const orders: Order[] = [{
    market: m.market, collateral: m.usdc.address, margin: amount, type: 2, isLong, size,
    worst: worstPrice(parseUnits(m.price.toFixed(2), 30), m.decimals, isLong),
  }];
  for (const [type, price] of [[6, stopLoss], [5, takeProfit]] as const) {
    if (!price || price <= 0) continue;
    const t = parseUnits(price.toFixed(2), 30);
    orders.push({ market: m.market, collateral: m.usdc.address, margin: BigInt(0), type, isLong, size, trigger: t / scale, worst: worstPrice(t, m.decimals, !isLong) });
  }
  return send(user, ...orders);
}

const log = (action: string) =>
  void fetch("/api/logs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => {});

export type CloseResult = { hash: string; receiptConfirmed: boolean; reductionObserved: boolean };
const closeLocks = new Set<string>();
const closeCooldowns = new Map<string, number>();
export async function closePosition(p: Position, user: string, fraction = 1): Promise<CloseResult> {
  const key = `${user.toLowerCase()}:${p.marketAddress.toLowerCase()}:${p.collateralTokenAddress.toLowerCase()}:${p.isLong}`;
  if (closeLocks.has(key) || (closeCooldowns.get(key) ?? 0) > Date.now()) throw new Error("Recent close attempt. Check GMX and wallet history before retrying.");
  closeLocks.add(key);
  try {
    const run = async () => {
      const result = await requestClose(p, user, fraction);
      if (!result.reductionObserved) closeCooldowns.set(key, Date.now()+120000);
      return result;
    };
    if (navigator.locks) return await navigator.locks.request(`infochain.close.${key}`, {ifAvailable:true}, async lock => {
      if (!lock) throw new Error("Another close is in progress.");
      return run();
    });
    return await run();
  } finally { closeLocks.delete(key); }
}

async function requestClose(p: Position, user: string, fraction: number): Promise<CloseResult> {
  const signer = await strictSigner(user);
  const [positions, orders, markets, tokens] = await Promise.all([
    sdk.fetchPositionsInfo({ address: user }), sdk.fetchOrders({ address: user }), sdk.fetchMarkets(), sdk.fetchTokens()
  ]);
  if (!Array.isArray(positions) || !Array.isArray(orders)) throw new Error("GMX account snapshot unavailable.");
  const current = positions.find(row => samePosition(row, p));
  const before = positionSize(positions, p);
  if (!current || before !== BigInt(p.sizeInUsd)) throw new Error("Position changed. Refresh before requesting a close.");
  const size = closeSize(before, fraction);
  if (orders.some(o => o.marketAddress.toLowerCase() === p.marketAddress.toLowerCase() && o.isLong === p.isLong && [2,3,4].includes(Number(o.orderType)))) {
    throw new Error("Matching pending entry or close order. Review Open Orders before retrying.");
  }
  const market = markets.find(m => same(m.marketTokenAddress, p.marketAddress));
  const index = tokens.find(t => market && same(t.address, market.indexTokenAddress));
  if (!index || BigInt(current.markPrice) <= BigInt(0)) throw new Error("GMX market or mark price unavailable.");
  await strictSigner(user);
  const submission = await sendWithSigner(user, signer, [{
    market: p.marketAddress, collateral: p.collateralTokenAddress, margin: BigInt(0), type: 4, isLong: p.isLong,
    size, worst: worstPrice(BigInt(current.markPrice), index.decimals, !p.isLong),
  }], async () => {
    await strictSigner(user);
    const [fresh, pending] = await Promise.all([sdk.fetchPositionsInfo({address:user}),sdk.fetchOrders({address:user})]);
    if (positionSize(fresh,p) !== before || !Array.isArray(pending) ||
        pending.some(o => o.marketAddress.toLowerCase() === p.marketAddress.toLowerCase() && o.isLong === p.isLong && [2,3,4].includes(Number(o.orderType)))) {
      throw new Error("Position or pending orders changed. Refresh before closing.");
    }
  });
  if (!submission.receiptConfirmed) return { ...submission, reductionObserved: false };
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 3000));
    try {
      const latest = positionSize(await sdk.fetchPositionsInfo({ address: user }), p);
      if (requestedReductionObserved(before, size, latest)) {
        log(`CLOSE REDUCTION OBSERVED ${p.indexName} (keeper attribution unverified)`);
        return { ...submission, reductionObserved: true };
      }
    } catch { /* missing snapshots are not closure evidence */ }
  }
  return { ...submission, reductionObserved: false };
}

export async function closeAll(user: string) {
  await strictSigner(user);
  const list = await sdk.fetchPositionsInfo({ address: user });
  if (!Array.isArray(list)) throw new Error("Position snapshot unavailable.");
  return reviewCloseBatch(list,p=>closePosition(p,user),()=>sdk.fetchPositionsInfo({address:user}),()=>sdk.fetchOrders({address:user}));
}

export async function setPositionTrigger(
  p: Position,
  user: string,
  kind: "SL" | "TP",
  triggerPrice: number
) {
  if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) {
    throw new Error(`Invalid ${kind} trigger price.`);
  }
  await setTriggers(p, user, kind === "SL" ? triggerPrice : 0, kind === "TP" ? triggerPrice : 0);
  return true;
}

// SL and TP in one transaction = one MetaMask confirmation.
export async function setTriggers(p: Position, user: string, sl: number, tp: number) {
  // Re-read the exact market, direction and collateral position before signing.
  const positions = await sdk.fetchPositionsInfo({ address: user });
  const current = positions.find(row =>
    same(row.marketAddress, p.marketAddress) &&
    same(row.collateralTokenAddress, p.collateralTokenAddress) &&
    row.isLong === p.isLong
  );
  if (!current || BigInt(current.sizeInUsd) <= BigInt(0)) {
    throw new Error("Position data unavailable or position already closed.");
  }
  p = current;
  const mark = Number(p.markPrice) / 1e30;
  const liquidation = p.liquidationPrice === undefined ? undefined : Number(p.liquidationPrice) / 1e30;
  validateTriggers(p.isLong, mark, liquidation, sl, tp);

  const signer = await strictSigner(user);
  if (!same(await signer.getAddress(), user)) throw new Error("Wrong wallet account selected.");
  const [markets, tokens] = await Promise.all([sdk.fetchMarkets(), sdk.fetchTokens()]);
  const market = markets.find((m) => same(m.marketTokenAddress, p.marketAddress));
  const index = tokens.find((t) => market && same(t.address, market.indexTokenAddress));
  if (!index) throw new Error("Unknown market.");
  const scale = BigInt("1" + "0".repeat(index.decimals));
  const orders: Order[] = [];
  for (const [type, price] of [[6, sl], [5, tp]] as const) {
    if (!(price > 0)) continue;
    const t = parseUnits(price.toFixed(2), 30);
    orders.push({ market: p.marketAddress, collateral: p.collateralTokenAddress, margin: BigInt(0), type, isLong: p.isLong, size: BigInt(p.sizeInUsd), trigger: t / scale, worst: worstPrice(t, index.decimals, !p.isLong) });
  }
  if (!orders.length) throw new Error("Enter SL and/or TP.");
  const submission = await send(user, ...orders);
  if (!submission.receiptConfirmed) throw new Error(`Transaction submitted; receipt unverified. Check ${submission.hash} before retrying.`);
}

// Strict AI pilot: no auto network switching, no mainnet price fallback.
export type PerpIntent = Extract<TradingIntent, { action: "OPEN_PERP" }>;
export async function reviewAiPerp(user: string, intent: PerpIntent, policy: ProposalPolicy) {
  if (localProposalChecks(intent, policy).some(c => !c.passed)) throw new Error("Local guardrails block this proposal.");
  if (!exactCents(intent.collateral_usdc) || !exactCents(intent.collateral_usdc * intent.leverage) ||
    (intent.stop_loss !== null && !exactCents(intent.stop_loss))) throw new Error("Use exact cent precision for collateral, size and stop price.");
  if (!["BTC-USD", "ETH-USD", "LINK-USD"].includes(intent.pair) || intent.route !== "GMX_V2" || intent.margin_mode !== "ISOLATED") throw new Error("Unsupported testnet order.");
  const signer = await strictSigner(user);
  if (!(await chainAllows(user, intent.collateral_usdc, intent.leverage))) throw new Error("On-chain limits or kill switch block this order.");
  const [markets,tokens,prices,positions,orders] = await Promise.all([sdk.fetchMarkets(),sdk.fetchTokens(),sdk.fetchTokenPrices({signal:AbortSignal.timeout(8000)}),sdk.fetchPositionsInfo({address:user}),sdk.fetchOrders({address:user})]);
  const market = markets.find(m => m.symbol.startsWith(intent.pair.split("-")[0] + "/USD") && m.symbol.includes("USDC.SG"));
  const index = tokens.find(t => market && same(t.address, market.indexTokenAddress));
  const collateral = tokens.find(t => t.symbol === "USDC.SG");
  if (!market || !index || !collateral) throw new Error("GMX testnet market unavailable.");
  const stamp = prices.originTs < 1e12 ? prices.originTs * 1000 : prices.originTs;
  if (!isFreshQuote(stamp)) throw new Error("GMX oracle data is stale.");
  const oracle = Object.entries(prices.prices).find(([key]) => same(key,index.address))?.[1];
  if (!oracle) throw new Error("GMX oracle price unavailable.");
  const isLong = intent.side === "LONG";
  const {bound,priceUsd} = priceBound(oracle.minPrice,oracle.maxPrice,index.decimals,policy.maxSlippage,isLong);
  const low = Number(oracle.minPrice)/1e30, high = Number(oracle.maxPrice)/1e30;
  const mark = (low + high)/2;
  const factors = market.leverageTiers?.map(t=>Number(t.minCollateralFactor)/1e30) ?? [];
  const factor = factors.length ? Math.max(...factors) : NaN;
  const liquidation = estimateEntryLiquidation(priceUsd,intent.leverage,factor,isLong);
  if (liquidation === undefined) throw new Error("Liquidation estimate unavailable.");
  if (intent.stop_loss !== null) validateTriggers(isLong,isLong ? low : high,liquidation,intent.stop_loss,0);
  if (!Array.isArray(positions) || !Array.isArray(orders) || positions.some(p=>!same(p.account,user)) || orders.some(o=>!same(o.account,user))) throw new Error("Account state unavailable.");
  if (positions.some(p => same(p.marketAddress,market.marketTokenAddress) && p.isLong === isLong && BigInt(p.sizeInUsd)>BigInt(0))) throw new Error("Existing matching position. Review it in Positions instead.");
  if (orders.some(o => same(o.marketAddress,market.marketTokenAddress) && o.isLong === isLong)) throw new Error("Existing pending or trigger order. Review Open Orders first.");
  const amount = parseUnits(intent.collateral_usdc.toFixed(2),collateral.decimals);
  const token = new Contract(collateral.address, ERC20, signer);
  const [balance,allowance,native] = await Promise.all([token.balanceOf(user) as Promise<bigint>,token.allowance(user,SPENDER) as Promise<bigint>,signer.provider.getBalance(user)]);
  const minFee = parseUnits(intent.stop_loss === null ? "0.001" : "0.002", "ether");
  if (balance < amount || native <= minFee) throw new Error("Insufficient testnet collateral or ETH for initial execution fees.");
  const minSize = Number(market.minPositionSizeUsd ?? NaN)/1e30;
  const minCol = Number(market.minCollateralUsd ?? NaN)/1e30;
  if (!Number.isFinite(minSize) || !Number.isFinite(minCol)) throw new Error("Market minimums unavailable.");
  if (intent.collateral_usdc < minCol || intent.collateral_usdc*intent.leverage < minSize) throw new Error("Below GMX market minimum.");
  return { market:market.marketTokenAddress, collateral:collateral.address, decimals:index.decimals, amount, mark, liquidation, bound, priceUsd,
    stamp, checkedAt:Date.now(), balance:Number(balance)/10**collateral.decimals, allowanceReady:allowance>=amount, minFee:Number(minFee)/1e18, low:oracle.minPrice,high:oracle.maxPrice };
}
export type AiPerpReview = Awaited<ReturnType<typeof reviewAiPerp>>;

async function verifyAiSession(user: string) {
  const r = await fetch(`/api/ai/proposal?address=${encodeURIComponent(user)}`,{cache:"no-store"});
  const body = await r.json();
  if (!r.ok || body.configured !== true || body.authorized !== true || body.executionEnabled !== true) throw new Error("AI execution requires an enabled owner preview session.");
}
export async function approveAiCollateral(user:string,intent:PerpIntent,policy:ProposalPolicy,verifySignal:()=>Promise<void>) {
  await verifyAiSession(user);
  const fresh = await reviewAiPerp(user,intent,policy);
  if (fresh.allowanceReady) return;
  const signer = await strictSigner(user);
  await verifySignal();
  const tx = await new Contract(fresh.collateral,ERC20,signer).approve(SPENDER,fresh.amount,gas());
  const receipt = await tx.wait();
  if (receipt?.status !== 1) throw new Error(`Collateral approval not confirmed. Check ${tx.hash} before retrying.`);
}
export async function submitAiPerp(user:string,intent:PerpIntent,policy:ProposalPolicy,review:AiPerpReview,verifySignal:()=>Promise<void>,signalKey:string,signal:{strategy:import("./strategyEngine").Strategy;historyLimit:import("./marketScanner").ScanLimit;close:number},strategyId?:string) {
  if (!navigator.locks) throw new Error("Browser lock unavailable. Use a supported browser for the pilot.");
  return navigator.locks.request(`infochain.ai.submit.${user.toLowerCase()}`,{ifAvailable:true},async lock => {
    if (!lock) throw new Error("Another AI submission is in progress.");
    const isLong = intent.side === "LONG";
    const recheck = async () => {
      await verifyAiSession(user);
      if (!isFreshQuote(review.stamp) || !isFreshQuote(review.checkedAt)) throw new Error("Review expired. Check live guardrails again.");
      const fresh = await reviewAiPerp(user,intent,policy);
      const scale = BigInt(10)**BigInt(review.decimals);
      if (!same(review.market,fresh.market) || !same(review.collateral,fresh.collateral) || review.decimals !== fresh.decimals || fresh.amount !== review.amount || !fresh.allowanceReady ||
          (isLong ? fresh.high > review.bound*scale : fresh.low < review.bound*scale) ||
          (isLong ? review.bound > fresh.bound : review.bound < fresh.bound)) throw new Error("Reviewed price, allowance or market changed. Review again.");
      if (intent.stop_loss !== null) validateTriggers(isLong,isLong?Number(fresh.low)/1e30:Number(fresh.high)/1e30,review.liquidation,intent.stop_loss,0);
      await verifySignal();
      if (!isFreshQuote(review.stamp) || !isFreshQuote(review.checkedAt) || !isFreshQuote(fresh.stamp)) throw new Error("Review expired during signal verification. Review again.");
      await strictSigner(user);
    };
    await recheck();
    const signer = await strictSigner(user);
    const size = parseUnits((intent.collateral_usdc*intent.leverage).toFixed(2),30);
    const orders:Order[] = [{market:review.market,collateral:review.collateral,size,worst:review.bound,type:2,isLong,margin:review.amount}];
    if (intent.stop_loss !== null) {
      const trigger30 = parseUnits(intent.stop_loss.toFixed(2),30);
      const scale = BigInt(10)**BigInt(review.decimals);
      const slip = priceBound(trigger30,trigger30,review.decimals,policy.maxSlippage,!isLong);
      orders.push({market:review.market,collateral:review.collateral,size,worst:slip.bound,trigger:trigger30/scale,type:6,isLong,margin:BigInt(0)});
    }
    let reserved = false;
    let journaled=false;
    const report=async(hash:string)=>{
      try{
        const response=await fetch("/api/ai/budget",{method:"PATCH",headers:{"Content-Type":"application/json","x-infochain-wallet":user},body:JSON.stringify({signalKey,hash}),signal:AbortSignal.timeout(6000)});
        if(response.ok&&(await response.json()).ok===true)journaled=true;
      }catch{/* No retry of an order because of journal failure. */}
    };
    let originalHash="";
    const outcome=await sendWithSigner(user,signer,orders,async () => {
      await recheck();
      if (!reserved) {
        const response=await fetch("/api/ai/budget",{method:"POST",headers:{"Content-Type":"application/json","x-infochain-wallet":user},body:JSON.stringify({intent,slippage:policy.maxSlippage,signalKey,signal,strategyId}),signal:AbortSignal.timeout(25000)});
        const result=await response.json();
        if(!response.ok||result.ok!==true)throw new Error(result.error||"Durable AI reservation unavailable. No order sent.");
        reserved=true;
        // Network reservation can consume review time. Never send an expired quote.
        await recheck();
      }
    },async hash=>{originalHash=hash;await report(hash);});
    if(outcome.hash!==originalHash){journaled=false;await report(outcome.hash);}
    return {...outcome,journaled};
  });
}
