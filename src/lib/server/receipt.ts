import "server-only";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, type Abi } from "viem";
import { CONTRACTS, senderLive } from "@/config/contracts";
import { SENDER_ABI, TRANSFER_TOPIC } from "@/lib/abi";
import { formatUnits } from "@/lib/check/amount";
import { rpcBatch } from "@/lib/server/chainread";
import type { RawLog } from "@/lib/server/chainread";

/* What a transaction actually did, from its receipt: status, gas paid, ETH value, every ERC-20 Transfer it emitted (with the
 * token's symbol and decimals read on chain) and any IntentExecuted receipt from VethraIntentSender. Reads only. */

const META = [
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
] as const satisfies Abi;

export type Landed = {
  hash: string;
  status: "success" | "failed" | "pending" | "not-found";
  block: number | null;
  from: string | null;
  to: string | null;
  valueWei: string;
  valueEth: string;
  feeWei: string | null;
  feeEth: string | null;
  transfers: { token: string; symbol: string | null; decimals: number | null; from: string; to: string; raw: string; amount: string }[];
  intent: { owner: string; token: string; to: string; amount: string; nonce: string; textHash: string; intentHash: string; executor: string; spentToday: string } | null;
};

export async function readLanded(hash: string): Promise<Landed> {
  const [tx, rc] = await rpcBatch<unknown>([
    { method: "eth_getTransactionByHash", params: [hash] },
    { method: "eth_getTransactionReceipt", params: [hash] },
  ]);
  const t = tx as { from: string; to: string | null; value: string } | null;
  const r = rc as { status: string; blockNumber: string; gasUsed: string; effectiveGasPrice?: string; logs: RawLog[] } | null;
  const base: Landed = { hash, status: "not-found", block: null, from: null, to: null, valueWei: "0", valueEth: "0", feeWei: null, feeEth: null, transfers: [], intent: null };
  if (!t) return base;
  const value = BigInt(t.value ?? "0x0");
  const out: Landed = { ...base, status: "pending", from: t.from.toLowerCase(), to: t.to?.toLowerCase() ?? null, valueWei: value.toString(), valueEth: formatUnits(value, 18, 8) };
  if (!r) return out;
  out.status = r.status === "0x1" ? "success" : "failed";
  out.block = Number(BigInt(r.blockNumber));
  if (r.effectiveGasPrice) {
    const fee = BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice);
    out.feeWei = fee.toString();
    out.feeEth = formatUnits(fee, 18, 9);
  }
  const transfers = r.logs.filter((l) => l.topics[0] === TRANSFER_TOPIC && l.topics.length === 3).slice(0, 20);
  const tokens = [...new Set(transfers.map((l) => l.address.toLowerCase()))];
  const meta = await rpcBatch<unknown>(tokens.flatMap((a) => [
    { method: "eth_call", params: [{ to: a, data: encodeFunctionData({ abi: META, functionName: "symbol" }), gas: "0x30d40" }, "latest"] },
    { method: "eth_call", params: [{ to: a, data: encodeFunctionData({ abi: META, functionName: "decimals" }), gas: "0x30d40" }, "latest"] },
  ])).catch(() => tokens.flatMap(() => [null, null]));
  const info = new Map(tokens.map((a, i) => {
    let symbol: string | null = null;
    let decimals: number | null = null;
    try {
      if (typeof meta[2 * i] === "string") symbol = decodeFunctionResult({ abi: META, functionName: "symbol", data: meta[2 * i] as `0x${string}` }) as string;
    } catch {}
    try {
      if (typeof meta[2 * i + 1] === "string") decimals = Number(decodeFunctionResult({ abi: META, functionName: "decimals", data: meta[2 * i + 1] as `0x${string}` }));
    } catch {}
    return [a, { symbol, decimals }];
  }));
  out.transfers = transfers.map((l) => {
    const a = l.address.toLowerCase();
    const m = info.get(a)!;
    const raw = BigInt(l.data === "0x" ? "0x0" : l.data.slice(0, 66));
    return { token: a, symbol: m.symbol, decimals: m.decimals, from: `0x${l.topics[1].slice(26)}`, to: `0x${l.topics[2].slice(26)}`, raw: raw.toString(), amount: m.decimals === null ? raw.toString() : formatUnits(raw, m.decimals, 8) };
  });
  if (senderLive()) {
    for (const l of r.logs) {
      if (l.address.toLowerCase() !== CONTRACTS.sender.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: SENDER_ABI, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
        if (ev.eventName === "IntentExecuted") {
          const a = ev.args as unknown as Record<string, unknown>;
          out.intent = {
            owner: String(a.owner).toLowerCase(),
            token: String(a.token).toLowerCase(),
            to: String(a.to).toLowerCase(),
            amount: String(a.amount),
            nonce: String(a.nonce),
            textHash: String(a.textHash),
            intentHash: String(a.intentHash),
            executor: String(a.executor).toLowerCase(),
            spentToday: String(a.spentToday),
          };
        }
      } catch {
        // not one of ours
      }
    }
  }
  return out;
}
