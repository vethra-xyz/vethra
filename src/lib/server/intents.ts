import "server-only";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, pad, toEventSelector } from "viem";
import { CONTRACTS, senderLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { SENDER_ABI } from "@/lib/abi";
import { scanBack } from "@/lib/logscan";
import { headBlock, logReader, rpcBatch } from "@/lib/server/chainread";

/* One owner's side of VethraIntentSender: its limits (pause, allowlist mode, USDG daily cap and what is left today) read live,
 * and its IntentExecuted receipts from the contract's logs (whole history since deployment, gaps reported). */

export const TOPIC_EXECUTED = toEventSelector("IntentExecuted(address,address,address,uint256,uint256,bytes32,bytes32,address,uint256)");

export type OwnerView = {
  deployed: boolean;
  limits: { paused: boolean; allowlistOnly: boolean; usdgCap: string; usdgLeft: string } | null;
  receipts: { tx: string; block: number; token: string; to: string; amount: string; nonce: string; textHash: string; executor: string }[];
  scanned: { from: number; to: number; gaps: [number, number][] } | null;
};

const call = (fn: string, args: unknown[]) => ({ method: "eth_call", params: [{ to: CONTRACTS.sender, data: encodeFunctionData({ abi: SENDER_ABI, functionName: fn, args } as never) }, "latest"] });

export async function ownerView(owner: string): Promise<OwnerView> {
  if (!senderLive()) return { deployed: false, limits: null, receipts: [], scanned: null };
  const o = owner as `0x${string}`;
  const r = await rpcBatch<unknown>([call("paused", [o]), call("allowlistOnly", [o]), call("dailyCap", [o, USDG.address]), call("remainingToday", [o, USDG.address])]);
  const d = (fn: string, x: unknown) => (typeof x === "string" && x.length > 2 ? decodeFunctionResult({ abi: SENDER_ABI, functionName: fn, data: x as `0x${string}` } as never) : null);
  const limits = { paused: Boolean(d("paused", r[0])), allowlistOnly: Boolean(d("allowlistOnly", r[1])), usdgCap: String(d("dailyCap", r[2]) ?? "0"), usdgLeft: String(d("remainingToday", r[3]) ?? "0") };
  const head = await headBlock();
  const read = logReader({ address: CONTRACTS.sender, topics: [TOPIC_EXECUTED, pad(o.toLowerCase() as `0x${string}`)] });
  const scan = await scanBack(read, Math.max(0, CONTRACTS.block), head, { maxCalls: 30 });
  const receipts = scan.logs
    .map((l) => {
      try {
        const ev = decodeEventLog({ abi: SENDER_ABI, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
        const a = ev.args as unknown as Record<string, unknown>;
        return { tx: l.transactionHash, block: Number(BigInt(l.blockNumber)), token: String(a.token).toLowerCase(), to: String(a.to).toLowerCase(), amount: String(a.amount), nonce: String(a.nonce), textHash: String(a.textHash), executor: String(a.executor).toLowerCase() };
      } catch {
        return null;
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.block - a.block)
    .slice(0, 100);
  return { deployed: true, limits, receipts, scanned: { from: scan.fromBlock, to: scan.toBlock, gaps: scan.gaps } };
}
