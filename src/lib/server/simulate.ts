import "server-only";
import { decodeFunctionResult, encodeFunctionData, keccak256, type Abi } from "viem";
import artifacts from "@/lib/contracts/artifacts.json";
import { CONTRACTS, senderLive } from "@/config/contracts";
import { ETH_USD_FEED, STOCK_PROOF, SWAP_ROUTER_02, USDG, WETH } from "@/config/dex";
import { BRAND, isAddress } from "@/config/brand";
import { FEED_ABI } from "@/lib/abi";
import { RpcError, rpc, rpcBatch } from "@/lib/feeds/rpc";
import { parseAmount, formatUnits } from "@/lib/check/amount";
import { buildTransferCard, type CheckCard, type SimFacts, type TokenFacts } from "@/lib/check/card";
import { byAddress, DEFAULT_BALANCE_TOKENS, vettedStock, vettedStockBySymbol, type KnownToken } from "@/lib/check/tokens";
import type { Draft } from "@/lib/check/parse";

/*
 * Gathers the facts for one check card from Robinhood Chain and hands them to the pure rules in src/lib/check/card.ts.
 * Reads only. The transfer itself is run inside one eth_call with VethraBalanceProbe's code placed at the sender's address
 * (a state override): the token's own transfer runs with the sender as msg.sender against the newest block, and both balances
 * are read before and after. When a node refuses overrides, a plain eth_call of transfer() is used and the card says so.
 */

const PROBE_ABI = artifacts.contracts.VethraBalanceProbe.abi as Abi;
const PROBE_CODE = artifacts.contracts.VethraBalanceProbe.runtime as `0x${string}`;

const ERC20 = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
] as const satisfies Abi;

const enc = (fn: "name" | "symbol" | "decimals" | "totalSupply") => encodeFunctionData({ abi: ERC20, functionName: fn });
const encBal = (who: string) => encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [who as `0x${string}`] });
function dec<T>(fn: string, raw: unknown): T | null {
  if (typeof raw !== "string" || raw.length <= 2) return null;
  try {
    return decodeFunctionResult({ abi: ERC20, functionName: fn as "name", data: raw as `0x${string}` }) as T;
  } catch {
    return null;
  }
}
const big = (raw: unknown) => (typeof raw === "string" && /^0x[0-9a-fA-F]+$/.test(raw) ? BigInt(raw) : null);
const hexAmt = (n: bigint) => `0x${n.toString(16)}`;

/** Contracts the card names when they are the recipient. */
function labelOf(a: string): string | null {
  const x = a.toLowerCase();
  if (x === USDG.address) return "the USDG token contract";
  if (x === WETH.address) return "the WETH token contract";
  if (x === SWAP_ROUTER_02) return "a Uniswap v3 router; tokens sent here directly are not swapped";
  if (senderLive() && x === CONTRACTS.sender.toLowerCase()) return "VethraIntentSender, which never holds tokens";
  if (isAddress(BRAND.ca) && x === BRAND.ca.toLowerCase()) return `the ${BRAND.symbol} token contract`;
  const st = vettedStock(x);
  if (st) return `the ${st.s} stock-token contract`;
  return null;
}

function revertText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^execution reverted:?\s*/i, "").slice(0, 200) || "reverted";
}

type Head = { chainId: number; block: number; blockTime: number; gasPrice: bigint | null; ethUsd: number | null };

async function head(): Promise<Head> {
  const r = await rpcBatch<unknown>([
    { method: "eth_chainId", params: [] },
    { method: "eth_getBlockByNumber", params: ["latest", false] },
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
  ]);
  const b = r[1] as { number?: string; timestamp?: string } | null;
  if (!b?.number || typeof r[0] !== "string") throw new Error("The chain could not be reached.");
  let ethUsd: number | null = null;
  try {
    if (typeof r[3] === "string" && r[3].length > 2) {
      const [, answer] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[3] as `0x${string}` });
      if (answer > 0n) ethUsd = Number(answer) / 1e8;
    }
  } catch {
    ethUsd = null;
  }
  return { chainId: Number(BigInt(r[0] as string)), block: Number(BigInt(b.number)), blockTime: Number(BigInt(b.timestamp ?? "0x0")), gasPrice: big(r[2]), ethUsd };
}

/** Token facts from the chain: code, metadata, and the stock-token proof (vetted list + live proxy shape + supply). */
async function tokenFacts(address: string): Promise<TokenFacts> {
  const r = await rpcBatch<unknown>([
    { method: "eth_getCode", params: [address, "latest"] },
    { method: "eth_call", params: [{ to: address, data: enc("name"), gas: "0x30d40" }, "latest"] },
    { method: "eth_call", params: [{ to: address, data: enc("symbol"), gas: "0x30d40" }, "latest"] },
    { method: "eth_call", params: [{ to: address, data: enc("decimals"), gas: "0x30d40" }, "latest"] },
    { method: "eth_call", params: [{ to: address, data: enc("totalSupply"), gas: "0x30d40" }, "latest"] },
    { method: "eth_getStorageAt", params: [address, STOCK_PROOF.beaconSlot, "latest"] },
  ]);
  const code = typeof r[0] === "string" ? r[0] : "0x";
  const hasCode = code.length > 2;
  const name = dec<string>("name", r[1]);
  const symbol = dec<string>("symbol", r[2]);
  const decimals = dec<number>("decimals", r[3]);
  const supply = dec<bigint>("totalSupply", r[4]);
  const slot = typeof r[5] === "string" ? r[5] : "0x";
  const codeHashOk = hasCode && keccak256(code as `0x${string}`) === STOCK_PROOF.proxyCodehash;
  const beaconOk = slot.length >= 42 && `0x${slot.slice(-40)}`.toLowerCase() === STOCK_PROOF.beacon;
  const vetted = vettedStock(address);
  const officialStock = Boolean(vetted && codeHashOk && beaconOk && supply !== null && supply > 0n);
  const sym = (symbol ?? "").trim().toUpperCase();
  const a = address.toLowerCase();
  let copiesSymbolOf: string | null = null;
  if (sym === "USDG" && a !== USDG.address) copiesSymbolOf = "USDG";
  else if (sym === "WETH" && a !== WETH.address) copiesSymbolOf = "WETH";
  else if (sym && vettedStockBySymbol(sym) && vettedStockBySymbol(sym)!.a.toLowerCase() !== a) copiesSymbolOf = sym;
  return {
    kind: "erc20",
    address: a,
    symbol,
    name,
    decimals: decimals === null ? null : Number(decimals),
    hasCode,
    officialStock,
    stockCodeUnvetted: codeHashOk && beaconOk && !vetted,
    copiesSymbolOf,
    claimsRobinhood: /robinhood token/i.test(name ?? "") && !vetted,
  };
}

const NATIVE_FACTS: TokenFacts = { kind: "native", address: null, symbol: "ETH", name: "Ether", decimals: 18, hasCode: true, officialStock: false, stockCodeUnvetted: false, copiesSymbolOf: null, claimsRobinhood: false };

async function simulateErc20(from: string, token: string, to: string, amount: bigint): Promise<SimFacts> {
  const data = encodeFunctionData({ abi: ERC20, functionName: "transfer", args: [to as `0x${string}`, amount] });
  let gas: bigint | null = null;
  let estimateError: string | null = null;
  try {
    gas = BigInt(await rpc<string>("eth_estimateGas", [{ from, to: token, data }]));
  } catch (e) {
    if (e instanceof RpcError && e.revert) estimateError = revertText(e);
  }
  // Measured run: the probe's code at the sender's address, one eth_call.
  try {
    const probeData = encodeFunctionData({ abi: PROBE_ABI, functionName: "probe", args: [token as `0x${string}`, to as `0x${string}`, amount] });
    const raw = await rpc<string>("eth_call", [{ from, to: from, data: probeData, gas: "0x989680" }, "latest", { [from]: { code: PROBE_CODE } }]);
    const res = decodeFunctionResult({ abi: PROBE_ABI, functionName: "probe", data: raw as `0x${string}` }) as {
      ok: boolean;
      returned: `0x${string}`;
      fromBefore: bigint;
      fromAfter: bigint;
      toBefore: bigint;
      toAfter: bigint;
      gasUsed: bigint;
    };
    let revert: string | null = null;
    if (!res.ok) revert = estimateError ?? decodeRevert(res.returned);
    return { method: "probe", ok: res.ok, revert, gas: res.ok ? (gas ?? res.gasUsed + 21_000n) : null, fromDelta: res.fromAfter - res.fromBefore, toDelta: res.toAfter - res.toBefore };
  } catch {
    // The node refused the override: plain call of transfer() from the sender.
  }
  try {
    const raw = await rpc<string>("eth_call", [{ from, to: token, data }, "latest"]);
    const okBool = raw === "0x" || (raw.length >= 66 && BigInt(raw.slice(0, 66)) === 1n);
    return { method: "call", ok: okBool && estimateError === null, revert: okBool ? estimateError : "transfer() returned false", gas, fromDelta: null, toDelta: null };
  } catch (e) {
    return { method: "call", ok: false, revert: revertText(e), gas: null, fromDelta: null, toDelta: null };
  }
}

/** Error(string) inside returned data -> its text. */
function decodeRevert(ret: string): string {
  if (ret && ret.startsWith("0x08c379a0") && ret.length >= 138) {
    try {
      const len = Number(BigInt(`0x${ret.slice(74, 138)}`));
      const hex = ret.slice(138, 138 + len * 2);
      return Buffer.from(hex, "hex").toString("utf8").replace(/[^\x20-\x7e]/g, "").slice(0, 160);
    } catch {
      // fall through
    }
  }
  return ret && ret.length > 2 ? `custom error ${ret.slice(0, 10)}` : "reverted without a reason";
}

async function simulateNative(from: string, to: string, amount: bigint): Promise<SimFacts> {
  try {
    const gas = BigInt(await rpc<string>("eth_estimateGas", [{ from, to, value: hexAmt(amount) }]));
    return { method: "estimate", ok: true, revert: null, gas, fromDelta: null, toDelta: null };
  } catch (e) {
    if (e instanceof RpcError && e.revert) return { method: "estimate", ok: false, revert: revertText(e), gas: null, fromDelta: null, toDelta: null };
    throw e;
  }
}

export type CheckInput = { draft: Draft; from: string | null; known: string[]; seen: string[] };
export type BalanceRow = { symbol: string; address: string | null; amount: string; raw: string; identity: string };
export type CheckResult =
  | { kind: "transfer"; card: CheckCard; readAt: number }
  | { kind: "balance"; who: string; rows: BalanceRow[]; network: { chainId: number; block: number; blockTime: number }; readAt: number }
  | { kind: "question"; questions: string[] };

export async function runCheck({ draft, from, known, seen }: CheckInput): Promise<CheckResult> {
  if (draft.action === "balance") {
    const who = draft.who ?? from;
    if (!who || !isAddress(who)) return { kind: "question", questions: ["Whose balance? Connect a wallet, paste an address in the From field, or put the address in the request."] };
    const h = await head();
    const list: KnownToken[] = draft.token ? [byAddress(draft.token.kind === "erc20" ? draft.token.address : "") ?? DEFAULT_BALANCE_TOKENS[0]] : DEFAULT_BALANCE_TOKENS;
    if (draft.token?.kind === "native") list.splice(0, list.length, DEFAULT_BALANCE_TOKENS[0]);
    const calls = list.map((t) => (t.ref.kind === "native" ? { method: "eth_getBalance", params: [who, "latest"] } : { method: "eth_call", params: [{ to: t.ref.address, data: encBal(who) }, "latest"] }));
    const r = await rpcBatch<unknown>(calls);
    const rows = list.map((t, i) => {
      const raw = big(r[i]);
      return { symbol: t.symbol, address: t.ref.kind === "erc20" ? t.ref.address : null, amount: raw === null ? "Not known" : formatUnits(raw, t.decimals, Math.min(8, t.decimals)), raw: raw?.toString() ?? "", identity: t.source };
    });
    return { kind: "balance", who: who.toLowerCase(), rows, network: { chainId: h.chainId, block: h.block, blockTime: h.blockTime }, readAt: Date.now() };
  }

  if (!from || !isAddress(from)) return { kind: "question", questions: ["Which wallet sends it? Connect a wallet or paste the sending address in the From field (read only)."] };
  const f = from.toLowerCase();
  const to = draft.to.toLowerCase();
  const [h, token] = await Promise.all([head(), draft.token.kind === "native" ? Promise.resolve(NATIVE_FACTS) : tokenFacts(draft.token.address)]);
  const decimals = token.decimals ?? 18;
  const amt = parseAmount(draft.amountText, decimals);
  if (!amt.ok) return { kind: "question", questions: [amt.reason] };

  const r = await rpcBatch<unknown>([
    { method: "eth_getBalance", params: [f, "latest"] },
    { method: "eth_getCode", params: [f, "latest"] },
    { method: "eth_getCode", params: [to, "latest"] },
    { method: "eth_getTransactionCount", params: [to, "latest"] },
    { method: "eth_getBalance", params: [to, "latest"] },
    ...(token.kind === "erc20" && token.address ? [{ method: "eth_call", params: [{ to: token.address, data: encBal(f), gas: "0x30d40" }, "latest"] }] : []),
  ]);
  const fromEth = big(r[0]) ?? 0n;
  const fromCode = typeof r[1] === "string" ? r[1] : "0x";
  const toCode = typeof r[2] === "string" ? r[2] : "0x";
  const fromBalance = token.kind === "native" ? fromEth : (dec<bigint>("balanceOf", r[5]) ?? null);

  let sim: SimFacts;
  if (token.kind === "native") sim = await simulateNative(f, to, amt.raw);
  else if (!token.hasCode || token.decimals === null) sim = { method: "none", ok: false, revert: "No standard token at that address.", gas: null, fromDelta: null, toDelta: null };
  else sim = await simulateErc20(f, token.address!, to, amt.raw);

  const knownList = known.filter((k) => isAddress(k)).slice(0, 100);
  const seenSet = new Set(seen.map((s) => s.toLowerCase()));
  const card = buildTransferCard({
    ...h,
    from: f,
    fromEth,
    fromIsContract: fromCode.length > 2,
    to,
    toTyped: draft.toTyped,
    toIsContract: toCode.length > 2,
    toCodeSize: Math.max(0, (toCode.length - 2) / 2),
    toNonce: Number(big(r[3]) ?? 0n),
    toEth: big(r[4]) ?? 0n,
    toLabel: labelOf(to),
    token,
    amount: amt.raw,
    fromBalance,
    sim,
    known: knownList,
    seenRecipient: seenSet.has(to),
  });
  return { kind: "transfer", card, readAt: Date.now() };
}
