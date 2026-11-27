"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CHAIN, explorerAddress, explorerTx, isAddress } from "@/config/brand";
import { CONTRACTS, senderLive } from "@/config/contracts";
import { storageKey } from "@/config/storage";
import { ERC20_ABI, SENDER_ABI } from "@/lib/abi";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import { parseRequest, describe, type Draft, type Parsed } from "@/lib/check/parse";
import type { CheckCard, Warning } from "@/lib/check/card";
import { VERDICT_TEXT } from "@/lib/check/card";
import { reasonsOf } from "@/lib/check/bits";
import { encodeCheckUnsigned, encodeExecute, randomNonce, textHashOf, typedDataJson, type Intent } from "@/lib/check/intent";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useLocalStore } from "@/components/wallet/useLocalStore";
import { Tag } from "@/components/site/Kicker";
import { CopyChip } from "@/components/site/CaCopy";

/*
 * The check desk: request -> parser draft -> /api/check (simulation on the newest block) -> check card -> re-check right before
 * the wallet opens -> wallet signature -> receipt (predicted vs landed). Works without a wallet for reading: paste any address
 * as "From" and the card is built for it. Signing needs that same wallet connected.
 */

type BalanceResult = { kind: "balance"; who: string; rows: { symbol: string; address: string | null; amount: string; raw: string; identity: string }[]; network: { chainId: number; block: number; blockTime: number }; readAt: number };
type Result = { kind: "transfer"; card: CheckCard; readAt: number } | BalanceResult | { kind: "question"; questions: string[] };
type Api = { parsed?: Parsed | { ok: true; draft: Draft; notes: string[] }; result?: Result; error?: string };
export type ReceiptItem = { tx: string; at: number; route: "direct" | "intent"; text: string; from: string; to: string; symbol: string; amount: string; predicted: { who: string; raw: string; symbol: string }[]; verdict: string; warnings: string[] };

const EX_TO = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const EXAMPLES = ["check my USDG balance", `send 1 USDG to ${EX_TO}`, `send 0.0005 ETH to ${EX_TO}`, `send 2 AAPL to ${EX_TO}`, "swap 1 ETH for USDG"];

const LEVEL_CLASS: Record<Warning["level"], string> = { block: "bad", warn: "warn", note: "" };
const LEVEL_TEXT: Record<Warning["level"], string> = { block: "Stop", warn: "Warning", note: "Note" };

async function postCheck(body: unknown): Promise<Api> {
  const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => null)) as Api | null;
  if (!j) throw new Error(`The check failed (${res.status}).`);
  if (!res.ok) throw new Error(j.error ?? `The check failed (${res.status}).`);
  return j;
}

/** Fields that must not change between the card the person read and the one checked right before signing. */
const fingerprint = (c: CheckCard) => JSON.stringify([c.verdict, c.token.address, c.amount.raw, c.recipient.address, c.warnings.map((w) => w.code).sort(), c.balanceChanges.filter((b) => b.symbol !== "ETH" || c.token.kind === "native").map((b) => b.raw)]);

export function CheckDesk() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  // A prefilled request (?q=…, e.g. from an assistant's link).
  const params = useSearchParams();
  const [text, setText] = useState(() => (params.get("q") ?? "").slice(0, 400));
  const [fromInput, setFromInput] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [route, setRoute] = useState<"direct" | "intent">("direct");
  const [changed, setChanged] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [landed, setLanded] = useState<string | null>(null);
  const [known, setKnown] = useLocalStore<string[]>(storageKey("known"), []);
  const [, setReceipts] = useLocalStore<ReceiptItem[]>(storageKey("receipts"), []);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const from = (fromInput.trim() || wallet.address || "").trim();
  const fromOk = isAddress(from);

  const preview = useMemo(() => (text.trim() ? parseRequest(text) : null), [text]);

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    setErr(null);
    setResult(null);
    setAck(false);
    setChanged(null);
    setSteps([]);
    setLanded(null);
    const p = parseRequest(text);
    setParsed(p);
    if (!p.ok) {
      setDraft(null);
      return;
    }
    setDraft(p.draft);
    setBusy("Reading the newest block…");
    try {
      const j = await postCheck({ draft: p.draft, from: fromOk ? from : null, known, seen: known });
      setResult(j.result ?? null);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "The check failed.");
    } finally {
      setBusy(null);
    }
  }

  const card = result?.kind === "transfer" ? result.card : null;
  const canSignAs = card && wallet.address && wallet.address.toLowerCase() === card.from.toLowerCase();
  const intentOk = Boolean(card && card.token.kind === "erc20" && senderLive());

  const log = (s: string) => setSteps((x) => [...x, s]);

  async function sign() {
    if (!card || !draft || draft.action !== "transfer") return;
    setErr(null);
    setChanged(null);
    setSteps([]);
    setLanded(null);
    try {
      // 1. Check again right before the wallet opens.
      setBusy("Checking again against the newest block…");
      const again = await postCheck({ draft, from: card.from, known, seen: known });
      const c2 = again.result?.kind === "transfer" ? again.result.card : null;
      if (!c2) throw new Error("The second check did not return a card.");
      if (fingerprint(c2) !== fingerprint(card)) {
        setResult(again.result!);
        setAck(false);
        setChanged("The card changed since you read it (the chain moved). Read the new card, then sign again.");
        return;
      }
      if (c2.verdict === "do-not-sign") throw new Error("The card says do not sign.");
      log(`Re-checked at block ${c2.network.block.toLocaleString("en-US")}: same card.`);
      let hash: string;
      const amount = BigInt(card.amount.raw);
      if (route === "intent" && card.token.address && senderLive()) {
        const sender = CONTRACTS.sender;
        // 2. The intent: chain time + 30 minutes, random nonce, hash of the words typed. Pre-check every rule except the
        //    allowance before asking for any approval, so a refused intent never leaves an approval behind.
        const intent: Intent = { owner: card.from, token: card.token.address, to: card.recipient.address, amount, nonce: randomNonce(), deadline: BigInt(c2.network.blockTime + 1800), textHash: textHashOf(text.trim()) };
        const precheck = async () => {
          const pre = await rpcCall<string>("eth_call", [{ to: sender, data: encodeCheckUnsigned(SENDER_ABI, intent) }, "latest"]);
          return decodeFunctionResult({ abi: SENDER_ABI, functionName: "checkUnsigned", data: pre as `0x${string}` }) as bigint;
        };
        const LOW_ALLOWANCE = 1n << 11n;
        let bits = await precheck();
        if ((bits & ~LOW_ALLOWANCE) !== 0n) throw new Error(`The contract would refuse: ${reasonsOf(bits & ~LOW_ALLOWANCE).map((r) => r.text.toLowerCase()).join("; ")}.`);
        // 3. Allowance for the intent sender: exactly the amount when it is short.
        if (bits & LOW_ALLOWANCE) {
          setBusy("Approve exactly this amount in your wallet…");
          const ah = await wallet.sendTransaction({ to: card.token.address, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [sender as `0x${string}`, amount] }) });
          log(`Approval sent: ${ah.slice(0, 10)}…`);
          const ar = await waitForReceipt(ah, 180_000);
          if (!ar.ok) throw new Error("The approval reverted.");
          log("Approval confirmed.");
          bits = await precheck();
          if (bits !== 0n) throw new Error(`The contract would refuse: ${reasonsOf(bits).map((r) => r.text.toLowerCase()).join("; ")}.`);
        }
        log("Contract pre-check: no refusal reasons.");
        setBusy("Sign the intent in your wallet (no gas)…");
        const sig = await wallet.signTypedData(typedDataJson(intent, CHAIN.id, sender));
        log("Intent signed.");
        setBusy("Send the intent to the contract…");
        hash = await wallet.sendTransaction({ to: sender, data: encodeExecute(SENDER_ABI, intent, sig) });
      } else if (card.token.kind === "native") {
        setBusy("Confirm the transfer in your wallet…");
        hash = await wallet.sendTransaction({ to: card.recipient.address, data: "0x", value: amount });
      } else {
        setBusy("Confirm the transfer in your wallet…");
        hash = await wallet.sendTransaction({ to: card.token.address!, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "transfer", args: [card.recipient.address as `0x${string}`, amount] }) });
      }
      log(`Sent: ${hash}`);
      setBusy("Waiting for the receipt…");
      const r = await waitForReceipt(hash, 300_000);
      log(r.ok ? `Landed in block ${r.blockNumber.toLocaleString("en-US")}.` : "The transaction reverted.");
      setKnown((k) => [card.recipient.address, ...k.filter((x) => x.toLowerCase() !== card.recipient.address)].slice(0, 100));
      setReceipts((list) => [
        {
          tx: hash,
          at: Date.now(),
          route,
          text: text.trim().slice(0, 300),
          from: card.from,
          to: card.recipient.address,
          symbol: card.token.symbol,
          amount: card.amount.text,
          predicted: card.balanceChanges.filter((b) => b.symbol === card.token.symbol).map((b) => ({ who: b.who, raw: b.raw, symbol: b.symbol })),
          verdict: card.verdict,
          warnings: card.warnings.map((w) => w.code),
        },
        ...list,
      ].slice(0, 200));
      setLanded(hash);
    } catch (x) {
      setErr(explain(x));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="wrap grid grid-cols-1 gap-6 pb-28 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" data-testid="check-desk">
      {/* ---------- terminal ---------- */}
      <div className="min-w-0">
        <form className="term relative p-5" onSubmit={run} data-testid="desk-form">
          <div className="flex items-center justify-between gap-3">
            <span className="card-k">Request</span>
            <span className="small text-[11.5px]">parser: deterministic rules, no language model</span>
          </div>
          <label className="sr-only" htmlFor="req">
            Request
          </label>
          <textarea
            id="req"
            ref={textRef}
            className="inp mt-3 min-h-[96px] border-[#2a2a2a] bg-[#0f0f0f]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`send 25 USDG to 0x…`}
            maxLength={400}
            data-testid="req-input"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                run();
              }
            }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((x) => (
              <button type="button" key={x} className="bl-chip" onClick={() => setText(x)}>
                {x.length > 30 ? `${x.slice(0, 28)}…` : x}
              </button>
            ))}
          </div>
          <label className="field mt-5">
            <span>From (your wallet, or any address to read as)</span>
            <input className="inp" value={fromInput} onChange={(e) => setFromInput(e.target.value.trim())} placeholder={wallet.address ?? "0x… (connect a wallet or paste an address)"} data-testid="from-input" />
          </label>
          {fromInput && !isAddress(fromInput) ? <p className="small mt-2 text-[var(--bad)]">That is not a 0x address with 40 hex characters.</p> : null}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-white" disabled={!text.trim() || Boolean(busy)} data-testid="run-check">
              Run the checks
            </button>
            {!wallet.address ? (
              <button type="button" className="btn btn-line" onClick={open}>
                Connect wallet
              </button>
            ) : null}
          </div>

          <div className="mt-6 border-t border-dashed border-[var(--dash)] pt-4" aria-live="polite" data-testid="parse-out">
            <p className="card-k m-0">Draft</p>
            <div className="mt-2 text-[13px]">
              {!preview ? (
                <p className="p m-0 caret">waiting for a request</p>
              ) : preview.ok ? (
                <DraftLines d={preview.draft} notes={preview.notes} />
              ) : (
                <div data-testid="questions">
                  {preview.unsupported ? (
                    <p className="m-0">
                      <Tag kind="concept" /> <span className="ml-1">{preview.questions[0]}</span>
                    </p>
                  ) : (
                    preview.questions.map((q) => (
                      <p className="m-0" key={q}>
                        <span className="p">? </span>
                        {q}
                      </p>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </form>
        <div className="note mt-4">
          The card is built from {CHAIN.name} at the newest block through this site&apos;s server. Nothing is signed or sent until your wallet asks you. Anyone can call the same check:{" "}
          <Link className="underline" href="/api-docs">
            Check API
          </Link>
          .
        </div>
      </div>

      {/* ---------- card ---------- */}
      <div className="min-w-0">
        <div className="panel relative min-h-[420px] overflow-hidden" data-testid="card-panel">
          {busy ? <div className="scanline" aria-hidden="true" /> : null}
          {busy ? (
            <p className="mono m-0 text-[13px] text-[#d0d0d0]" data-testid="busy">
              <span className="caret">{busy}</span>
            </p>
          ) : null}
          {err ? (
            <p className="note bad mt-3" data-testid="desk-error">
              {err}
            </p>
          ) : null}
          {!busy && !result && !err ? <EmptyCard parsed={parsed} /> : null}
          {result?.kind === "question" ? (
            <div data-testid="api-questions">
              {result.questions.map((q) => (
                <p key={q} className="note">
                  {q}
                </p>
              ))}
            </div>
          ) : null}
          {result?.kind === "balance" ? <BalanceView r={result} /> : null}
          {card ? <CardView card={card} changed={changed} /> : null}
        </div>

        {card && !busy ? (
          <div className="panel mt-4" data-testid="sign-panel">
            <p className="card-k m-0">Sign</p>
            {card.verdict === "do-not-sign" ? (
              <p className="note bad mt-3">This card says do not sign. Fix the request (amount, recipient, token) and run the checks again.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Route">
                  <button type="button" role="radio" aria-checked={route === "direct"} className={`btn btn-sm ${route === "direct" ? "btn-white" : "btn-line"}`} onClick={() => setRoute("direct")} data-testid="route-direct">
                    Direct from your wallet
                  </button>
                  <button type="button" role="radio" aria-checked={route === "intent"} disabled={!intentOk} className={`btn btn-sm ${route === "intent" ? "btn-white" : "btn-line"}`} onClick={() => setRoute("intent")} data-testid="route-intent">
                    Signed intent
                  </button>
                </div>
                <p className="small mt-3">
                  {route === "direct"
                    ? "One wallet prompt: the token's own transfer (or a plain ETH send)."
                    : "Approve exactly this amount if needed, sign the intent (no gas), then send it to VethraIntentSender, which runs the transfer only as signed and under your daily caps. The receipt carries the hash of your request words."}
                  {!senderLive() && card.token.kind === "erc20" ? " Signed intents start once VethraIntentSender is deployed (not yet)." : ""}
                  {card.token.kind === "native" ? " Signed intents carry ERC-20 tokens only; ETH goes direct." : ""}
                </p>
                {card.verdict === "read-warnings" ? (
                  <label className="mt-3 flex items-start gap-3 text-[14px]">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" data-testid="ack" />
                    <span>I read the warnings on this card.</span>
                  </label>
                ) : null}
                {changed ? <p className="note bad mt-3" data-testid="card-changed">{changed}</p> : null}
                <div className="mt-4 flex flex-wrap gap-3">
                  {!wallet.address ? (
                    <button type="button" className="btn btn-white" onClick={open}>
                      Connect the wallet {card.from.slice(0, 6)}…
                    </button>
                  ) : !wallet.onChain ? (
                    <button type="button" className="btn btn-white" onClick={wallet.switchNetwork}>
                      Switch to {CHAIN.name}
                    </button>
                  ) : !canSignAs ? (
                    <p className="note m-0">
                      This card was built for {card.from.slice(0, 6)}…{card.from.slice(-4)}. Connect that wallet, or clear the From field and run the checks for {wallet.address.slice(0, 6)}….
                    </p>
                  ) : (
                    <button type="button" className="btn btn-white" disabled={card.verdict === "read-warnings" && !ack} onClick={sign} data-testid="sign-go">
                      Check again and open the wallet
                    </button>
                  )}
                </div>
              </>
            )}
            {steps.length ? (
              <div className="term mt-4 p-4" data-testid="sign-log">
                {steps.map((s) => (
                  <p className="m-0 break-all" key={s}>
                    <span className="p">› </span>
                    {s}
                  </p>
                ))}
              </div>
            ) : null}
            {landed ? (
              <p className="note good mt-4" data-testid="landed">
                Sent. Open the receipt to compare what the card predicted with what landed:{" "}
                <Link className="underline" href={`/receipts?tx=${landed}`} data-testid="open-receipt">
                  receipt
                </Link>{" "}
                ·{" "}
                <a className="underline" href={explorerTx(landed)} target="_blank" rel="noreferrer">
                  explorer
                </a>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DraftLines({ d, notes }: { d: Draft; notes: string[] }) {
  const lines: [string, string][] =
    d.action === "balance"
      ? [
          ["action", "balance read"],
          ["token", d.symbol ?? "ETH, USDG, WETH"],
          ["address", d.who ?? "the From address"],
        ]
      : [
          ["action", "transfer"],
          ["token", d.token.kind === "native" ? "ETH (native)" : `${d.symbol ?? "unknown symbol"} · ${d.token.address}`],
          ["amount", d.amountText],
          ["to", d.toTyped],
        ];
  return (
    <div data-testid="draft">
      <p className="m-0 text-[#e9e9e9]">{describe(d)}</p>
      {lines.map(([k, v]) => (
        <p className="m-0 break-all" key={k}>
          <span className="p">{k.padEnd(8, " ")}</span> {v}
        </p>
      ))}
      {notes.map((n) => (
        <p className="m-0 text-[var(--warn)]" key={n}>
          ! {n}
        </p>
      ))}
    </div>
  );
}

function EmptyCard({ parsed }: { parsed: Parsed | null }) {
  return (
    <div className="grid h-full min-h-[380px] place-items-center text-center">
      <div>
        <p className="mono m-0 text-[15px] text-[#d8d8d8]">No card yet.</p>
        <p className="small mx-auto mt-2 max-w-[360px]">
          {parsed && !parsed.ok ? "Answer the question on the left, then run the checks again." : "Type a request, give a From address (or connect a wallet) and run the checks."}
        </p>
      </div>
    </div>
  );
}

function BalanceView({ r }: { r: BalanceResult }) {
  return (
    <div data-testid="balance-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="card-k m-0">Balances · block {r.network.block.toLocaleString("en-US")}</p>
        <span className="chip live">Live</span>
      </div>
      <p className="mt-3 break-all font-mono text-[13px]">
        <a className="underline" href={explorerAddress(r.who)} target="_blank" rel="noreferrer">
          {r.who}
        </a>
      </p>
      <table className="tbl mt-4">
        <thead>
          <tr>
            <th>Token</th>
            <th>Balance</th>
            <th>Identity</th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map((x) => (
            <tr key={x.symbol}>
              <td className="mono">{x.symbol}</td>
              <td className="mono" data-testid={`bal-${x.symbol}`}>
                {x.amount}
              </td>
              <td className="small">{x.address ? `${x.identity} · ${x.address.slice(0, 8)}…` : x.identity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small mt-4">Read only. Nothing to sign for a balance check.</p>
    </div>
  );
}

export function CardView({ card, changed }: { card: CheckCard; changed?: string | null }) {
  const cls = card.verdict === "do-not-sign" ? "bad" : card.verdict === "read-warnings" ? "warn" : "good";
  return (
    <div data-testid="check-card" data-verdict={card.verdict}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="card-k m-0">Check card · block {card.network.block.toLocaleString("en-US")}</p>
        <span className={`stamp stamp-in ${cls}`} data-testid="verdict" key={card.verdict + (changed ?? "")}>
          {VERDICT_TEXT[card.verdict]}
        </span>
      </div>
      <div className="mt-4" data-rows="" >
        <div className="kv">
          <span>Network</span>
          <span>
            {card.network.name} · chain id {card.network.chainId}
          </span>
        </div>
        <div className="kv">
          <span>Token</span>
          <span>
            <span className="mono">{card.token.symbol}</span> {card.token.name ? <span className="text-muted">· {card.token.name}</span> : null}
            <br />
            <span className="small">{card.token.identity}</span>
            {card.token.address ? (
              <>
                {" "}
                <CopyChip value={card.token.address} />
              </>
            ) : null}
          </span>
        </div>
        <div className="kv">
          <span>Amount</span>
          <span className="mono text-[16px]" data-testid="card-amount">
            {card.amount.text} {card.token.symbol}
          </span>
        </div>
        <div className="kv">
          <span>From</span>
          <span className="hash">{card.from}</span>
        </div>
        <div className="kv">
          <span>Recipient</span>
          <span>
            <span className="hash text-[#e5e5e5]" data-testid="card-recipient">
              {card.recipient.address}
            </span>
            <br />
            <span className="small">
              {card.recipient.kind} · checksum {card.recipient.checksum === "valid" ? "matches" : card.recipient.checksum === "invalid" ? "does NOT match" : "not given (all one case)"}
            </span>
          </span>
        </div>
        <div className="kv">
          <span>Estimated fee</span>
          <span>
            <span className="mono">{card.fee.eth ? `${card.fee.eth} ETH` : "Not known"}</span>
            {card.fee.usd !== null ? <span className="text-muted"> · ${card.fee.usd < 0.01 ? card.fee.usd.toFixed(5) : card.fee.usd.toFixed(3)}</span> : null}
            <br />
            <span className="small">{card.fee.gas ? `${Number(card.fee.gas).toLocaleString("en-US")} gas. ` : ""}{card.fee.basis}</span>
          </span>
        </div>
        <div className="kv">
          <span>Balance changes</span>
          <span data-testid="card-changes">
            {card.balanceChanges.length === 0 ? <span className="small">None: the transfer does not go through.</span> : null}
            {card.balanceChanges.map((b, i) => (
              <span className="flex flex-wrap items-baseline gap-x-3" key={i}>
                <span className="mono w-[84px] text-[12px] text-muted">{b.who}</span>
                <span className={`mono ${b.delta.startsWith("-") ? "text-[var(--bad)]" : "text-[var(--good)]"}`}>
                  {b.delta} {b.symbol}
                </span>
                <span className="small text-[11px]">{b.measured ? "measured" : b.symbol === "ETH" && b.who === "You" && i === card.balanceChanges.length - 1 ? "fee, estimated" : "computed"}</span>
              </span>
            ))}
          </span>
        </div>
        <div className="kv">
          <span>Simulation</span>
          <span>
            <span className={`chip ${card.simulation.ok ? "good" : "bad"}`}>{card.simulation.ok ? "Passes" : "Fails"}</span>
            {card.simulation.revert ? <span className="mono ml-2 text-[12.5px] text-[var(--bad)]">{card.simulation.revert}</span> : null}
            <br />
            <span className="small">{card.simulation.basis}</span>
          </span>
        </div>
      </div>
      <div className="mt-5">
        <p className="card-k m-0">Warnings found · {card.warnings.length}</p>
        <div className="mt-2" data-testid="warnings">
          {card.warnings.length === 0 ? <p className="small mt-2">None of the checks below found anything.</p> : null}
          {card.warnings.map((w) => (
            <div className="warnrow" key={w.code} data-code={w.code}>
              <span>
                <span className={`chip ${LEVEL_CLASS[w.level]}`}>{LEVEL_TEXT[w.level]}</span>
              </span>
              <span>
                <span className="text-[14.5px]">{w.title}</span>
                <span className="small block">{w.detail}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <details className="mt-5">
        <summary className="card-k cursor-pointer">What was checked ({card.checked.length}) and what was not ({card.notChecked.length})</summary>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ul className="small m-0 list-disc pl-4">
            {card.checked.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <ul className="small m-0 list-disc pl-4">
            {card.notChecked.map((c) => (
              <li key={c}>Not checked: {c}</li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}
