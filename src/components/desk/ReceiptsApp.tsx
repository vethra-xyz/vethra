"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { explorerTx, isAddress } from "@/config/brand";
import { senderLive } from "@/config/contracts";
import { storageKey } from "@/config/storage";
import { formatUnits } from "@/lib/check/amount";
import { textHashOf } from "@/lib/check/intent";
import { useJson } from "@/lib/useJson";
import { useLocalStore } from "@/components/wallet/useLocalStore";
import { useWallet } from "@/components/wallet/WalletProvider";
import type { ReceiptItem } from "@/components/desk/CheckDesk";

/* Receipts: what a transaction actually did (from its on-chain receipt), compared with what its check card predicted when the
 * card was made in this browser; the list of this browser's receipts; and the connected wallet's intent receipts on chain. */

type Landed = {
  hash: string;
  status: "success" | "failed" | "pending" | "not-found";
  block: number | null;
  from: string | null;
  to: string | null;
  valueEth: string;
  valueWei: string;
  feeEth: string | null;
  transfers: { token: string; symbol: string | null; decimals: number | null; from: string; to: string; raw: string; amount: string }[];
  intent: { owner: string; token: string; to: string; amount: string; nonce: string; textHash: string; intentHash: string; executor: string; spentToday: string } | null;
  error?: string;
};

function netFor(l: Landed, who: string, symbol: string): bigint {
  const w = who.toLowerCase();
  if (symbol === "ETH") {
    const v = BigInt(l.valueWei || "0");
    return (l.to === w ? v : 0n) - (l.from === w ? v : 0n);
  }
  let n = 0n;
  for (const t of l.transfers) {
    if ((t.symbol ?? "") !== symbol) continue;
    if (t.to.toLowerCase() === w) n += BigInt(t.raw);
    if (t.from.toLowerCase() === w) n -= BigInt(t.raw);
  }
  return n;
}

export function ReceiptsApp() {
  const [list] = useLocalStore<ReceiptItem[]>(storageKey("receipts"), []);
  // ?tx=… from the desk's receipt link (read from the router, so client navigation opens the right receipt).
  const params = useSearchParams();
  const fromUrl = params.get("tx") ?? "";
  const initial = /^0x[0-9a-fA-F]{64}$/.test(fromUrl) ? fromUrl : "";
  const [tx, setTx] = useState(initial);
  const [picked, setPicked] = useState<string | null>(null);
  const query = picked ?? (initial ? initial.toLowerCase() : null);
  const setQuery = setPicked;
  const { data, error, loading } = useJson<Landed>(query ? `/api/receipt?tx=${query}` : null, 6_000);
  const local = query ? list.find((r) => r.tx.toLowerCase() === query) : undefined;

  return (
    <div className="wrap grid grid-cols-1 gap-6 pb-28 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <div className="min-w-0">
        <form
          className="panel flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^0x[0-9a-fA-F]{64}$/.test(tx.trim())) {
              setQuery(tx.trim().toLowerCase());
              window.history.replaceState(null, "", `/receipts?tx=${tx.trim()}`);
            }
          }}
        >
          <label className="field flex-1">
            <span>Transaction hash</span>
            <input className="inp" value={tx} onChange={(e) => setTx(e.target.value.trim())} placeholder="0x… (64 hex characters)" data-testid="tx-input" />
          </label>
          <button className="btn btn-white" type="submit" disabled={!/^0x[0-9a-fA-F]{64}$/.test(tx.trim())}>
            Read the receipt
          </button>
        </form>
        <div className="panel mt-4 min-h-[260px]" data-testid="receipt-panel">
          {!query ? <p className="small m-0">Paste a transaction hash, or open one from the list. Any Robinhood Chain transaction works; a card made in this browser is compared line by line.</p> : null}
          {query && !data && loading ? <p className="mono caret m-0 text-[13px]">Reading the receipt</p> : null}
          {error && !data ? <p className="note bad m-0">{error}</p> : null}
          {data ? <LandedView l={data} local={local} /> : null}
        </div>
      </div>
      <div className="min-w-0">
        <div className="panel" data-testid="local-receipts">
          <p className="card-k m-0">This browser · {list.length}</p>
          {list.length === 0 ? <p className="small mt-3">No transfers signed from this browser yet.</p> : null}
          <div className="mt-2">
            {list.slice(0, 30).map((r) => (
              <button
                type="button"
                key={r.tx}
                className="block w-full border-t border-dashed border-[var(--dash)] py-3 text-left"
                onClick={() => {
                  setTx(r.tx);
                  setQuery(r.tx.toLowerCase());
                  window.history.replaceState(null, "", `/receipts?tx=${r.tx}`);
                }}
              >
                <span className="mono block text-[13px]">
                  {r.amount} {r.symbol} → {r.to.slice(0, 6)}…{r.to.slice(-4)}
                </span>
                <span className="small block">
                  {new Date(r.at).toISOString().slice(0, 16).replace("T", " ")} UTC · {r.route === "intent" ? "signed intent" : "direct"} · {r.tx.slice(0, 10)}…
                </span>
              </button>
            ))}
          </div>
          <p className="small mt-3">Kept in this browser only (local storage). Clearing site data removes the list, not the transactions.</p>
        </div>
        <OnChainIntents />
      </div>
    </div>
  );
}

function LandedView({ l, local }: { l: Landed; local?: ReceiptItem }) {
  const statusCls = l.status === "success" ? "good" : l.status === "failed" ? "bad" : "";
  return (
    <div data-testid="landed-view" data-status={l.status}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="card-k m-0">Receipt{l.block ? ` · block ${l.block.toLocaleString("en-US")}` : ""}</p>
        <span className={`stamp ${statusCls}`} data-testid="receipt-status">
          {l.status === "success" ? "Landed" : l.status === "failed" ? "Reverted" : l.status === "pending" ? "Pending" : "Not found"}
        </span>
      </div>
      <p className="hash mt-3">
        <a className="underline" href={explorerTx(l.hash)} target="_blank" rel="noreferrer">
          {l.hash}
        </a>
      </p>
      <div className="mt-3">
        <div className="kv">
          <span>From → to</span>
          <span className="hash">
            {l.from ?? "—"} → {l.to ?? "contract creation"}
          </span>
        </div>
        <div className="kv">
          <span>Fee paid</span>
          <span className="mono">{l.feeEth ? `${l.feeEth} ETH` : "—"}</span>
        </div>
        {l.valueWei !== "0" ? (
          <div className="kv">
            <span>ETH sent</span>
            <span className="mono">{l.valueEth} ETH</span>
          </div>
        ) : null}
        <div className="kv">
          <span>Token transfers</span>
          <span data-testid="landed-transfers">
            {l.transfers.length === 0 ? <span className="small">None emitted.</span> : null}
            {l.transfers.map((t, i) => (
              <span className="block font-mono text-[12.5px]" key={i}>
                {t.amount} {t.symbol ?? "?"} · {t.from.slice(0, 6)}… → {t.to.slice(0, 6)}…
              </span>
            ))}
          </span>
        </div>
        {l.intent ? (
          <div className="kv" data-testid="intent-receipt">
            <span>Intent receipt</span>
            <span>
              <span className="small block">VethraIntentSender ran the signed intent (nonce {l.intent.nonce}, executor {l.intent.executor.slice(0, 6)}…).</span>
              <span className="hash block">request hash {l.intent.textHash}</span>
              {local ? (
                <span className={`chip mt-1 ${textHashOf(local.text) === l.intent.textHash ? "good" : "bad"}`} data-testid="text-match">
                  {textHashOf(local.text) === l.intent.textHash ? "Matches the words typed in this browser" : "Does not match the words saved here"}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>
      {local && l.status === "success" ? (
        <div className="mt-5">
          <p className="card-k m-0">Card vs landed</p>
          <table className="tbl mt-2" data-testid="compare">
            <thead>
              <tr>
                <th>Who</th>
                <th>Card said</th>
                <th>Landed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {local.predicted.map((p, i) => {
                const who = p.who === "You" ? local.from : local.to;
                const got = netFor(l, who, p.symbol);
                const dec = l.transfers.find((t) => t.symbol === p.symbol)?.decimals ?? (p.symbol === "ETH" ? 18 : 18);
                const same = got === BigInt(p.raw);
                return (
                  <tr key={i}>
                    <td className="mono">{p.who}</td>
                    <td className="mono">{formatUnits(BigInt(p.raw), dec, 8)}</td>
                    <td className="mono">{formatUnits(got, dec, 8)}</td>
                    <td>
                      <span className={`chip ${same ? "good" : "bad"}`} data-testid="compare-chip">
                        {same ? "Same" : "Differs"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small mt-2">Gas is left out of the comparison: the card shows an estimate, the receipt the fee actually paid.</p>
        </div>
      ) : null}
    </div>
  );
}

function OnChainIntents() {
  const { address } = useWallet();
  const live = senderLive();
  const { data } = useJson<{ deployed: boolean; receipts: { tx: string; block: number; token: string; to: string; amount: string; nonce: string }[]; scanned: { gaps: [number, number][] } | null }>(live && address && isAddress(address) ? `/api/intents?owner=${address}` : null, 30_000);
  return (
    <div className="panel mt-4" data-testid="chain-intents">
      <p className="card-k m-0">Signed intents on chain</p>
      {!live ? <p className="small mt-3">VethraIntentSender is not deployed yet. Direct transfers have receipts above; intent receipts appear here once the contract is live.</p> : null}
      {live && !address ? <p className="small mt-3">Connect a wallet to list its intent receipts from the contract&apos;s logs.</p> : null}
      {live && data ? (
        <div className="mt-2">
          {data.receipts.length === 0 ? <p className="small">None for this wallet.</p> : null}
          {data.receipts.map((r) => (
            <a key={r.tx} href={explorerTx(r.tx)} target="_blank" rel="noreferrer" className="block border-t border-dashed border-[var(--dash)] py-2 font-mono text-[12.5px]">
              block {r.block.toLocaleString("en-US")} · {r.amount} units → {r.to.slice(0, 6)}… · nonce {r.nonce}
            </a>
          ))}
          {data.scanned?.gaps.length ? <p className="small text-[var(--warn)]">Some block ranges could not be read: {data.scanned.gaps.length} gap(s).</p> : null}
        </div>
      ) : null}
    </div>
  );
}
