"use client";

import { useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerAddress, isAddress } from "@/config/brand";
import { CONTRACTS, senderLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { SENDER_ABI } from "@/lib/abi";
import { explain, waitForReceipt } from "@/lib/client";
import { formatUnits, parseAmount } from "@/lib/check/amount";
import { useJson } from "@/lib/useJson";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { Tag } from "@/components/site/Kicker";

/* The owner's own limits on VethraIntentSender: pause, USDG daily cap (UTC day), allowlist mode and recipients, nonce
 * cancellation. Every setting is a transaction from the owner's wallet (msg.sender); nobody else can change them. */

type View = { deployed: boolean; limits: { paused: boolean; allowlistOnly: boolean; usdgCap: string; usdgLeft: string } | null };

const MAX = (1n << 256n) - 1n;

export function LimitsApp() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const live = senderLive();
  const [tick, setTick] = useState(0);
  const { data } = useJson<View>(live && wallet.address ? `/api/intents?owner=${wallet.address}&t=${tick}` : null, 30_000);
  const [cap, setCap] = useState("");
  const [rcpt, setRcpt] = useState("");
  const [nonce, setNonce] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(fn: string, args: unknown[], label: string) {
    setMsg(null);
    setBusy(true);
    try {
      const hash = await wallet.sendTransaction({ to: CONTRACTS.sender, data: encodeFunctionData({ abi: SENDER_ABI, functionName: fn, args } as never) });
      const r = await waitForReceipt(hash, 180_000);
      setMsg({ ok: r.ok, text: r.ok ? `${label}: confirmed in block ${r.blockNumber.toLocaleString("en-US")}.` : `${label}: reverted.` });
      setTick((t) => t + 1);
    } catch (e) {
      setMsg({ ok: false, text: explain(e) });
    } finally {
      setBusy(false);
    }
  }

  if (!live)
    return (
      <div className="wrap pb-28">
        <div className="panel max-w-[760px]" data-testid="limits-undeployed">
          <p className="m-0 flex items-center gap-3">
            <Tag kind="concept" /> <span className="mono text-[13px]">VethraIntentSender is not deployed yet.</span>
          </p>
          <p className="small mt-4">
            Once it is live on {CHAIN.name}, this page sets your own limits for signed intents: a daily cap per token (resets 00:00 UTC), an allowlist of recipients, a pause that stops every pending intent in the same block, and cancellation of
            a signed intent by its nonce. The contract code and its tests are in the open-source repository; the direct transfer route of the check desk works today without it.
          </p>
        </div>
      </div>
    );

  const l = data?.limits;
  const capRaw = l ? BigInt(l.usdgCap) : 0n;
  const left = l ? BigInt(l.usdgLeft) : 0n;
  return (
    <div className="wrap grid grid-cols-1 gap-6 pb-28 lg:grid-cols-2" data-testid="limits-app">
      <div className="panel">
        <p className="card-k m-0">Contract</p>
        <p className="hash mt-2">
          <a className="underline" href={explorerAddress(CONTRACTS.sender)} target="_blank" rel="noreferrer">
            {CONTRACTS.sender}
          </a>
        </p>
        {!wallet.address ? (
          <button className="btn btn-white mt-4" type="button" onClick={open}>
            Connect wallet
          </button>
        ) : !wallet.onChain ? (
          <button className="btn btn-white mt-4" type="button" onClick={wallet.switchNetwork}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          <div className="mt-4" data-testid="limits-now">
            <div className="kv">
              <span>Paused</span>
              <span className="mono" data-testid="lim-paused">
                {l ? (l.paused ? "Yes: no intent can run" : "No") : "…"}
              </span>
            </div>
            <div className="kv">
              <span>Allowlist</span>
              <span className="mono" data-testid="lim-allow">
                {l ? (l.allowlistOnly ? "On: listed recipients only" : "Off: any recipient") : "…"}
              </span>
            </div>
            <div className="kv">
              <span>USDG daily cap</span>
              <span className="mono" data-testid="lim-cap">
                {l ? (capRaw === 0n ? "No cap set" : `${formatUnits(capRaw, 6)} USDG · ${left === MAX ? "no cap" : `${formatUnits(left, 6)} left today (UTC)`}`) : "…"}
              </span>
            </div>
          </div>
        )}
        {msg ? <p className={`note mt-4 ${msg.ok ? "good" : "bad"}`} data-testid="limits-msg">{msg.text}</p> : null}
      </div>
      {wallet.address && wallet.onChain ? (
        <div className="panel grid gap-5">
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-white" type="button" disabled={busy || !l} onClick={() => send("setPaused", [!l?.paused], l?.paused ? "Resume" : "Pause")} data-testid="lim-pause">
              {l?.paused ? "Resume intents" : "Pause all intents"}
            </button>
            <button className="btn btn-line" type="button" disabled={busy || !l} onClick={() => send("setAllowlistOnly", [!l?.allowlistOnly], "Allowlist mode")}>
              {l?.allowlistOnly ? "Turn allowlist off" : "Turn allowlist on"}
            </button>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="field flex-1">
              <span>USDG per UTC day (0 = no cap)</span>
              <input className="inp" value={cap} onChange={(e) => setCap(e.target.value.trim())} placeholder="100" data-testid="cap-input" />
            </label>
            <button
              className="btn btn-line"
              type="button"
              disabled={busy || !(cap === "0" || parseAmount(cap, 6).ok)}
              onClick={() => send("setDailyCap", [USDG.address, cap === "0" ? 0n : (parseAmount(cap, 6) as { raw: bigint }).raw], "Daily cap")}
              data-testid="cap-go"
            >
              Set the cap
            </button>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="field flex-1">
              <span>Recipient for the allowlist</span>
              <input className="inp" value={rcpt} onChange={(e) => setRcpt(e.target.value.trim())} placeholder="0x…" />
            </label>
            <button className="btn btn-line" type="button" disabled={busy || !isAddress(rcpt)} onClick={() => send("setRecipients", [[rcpt], true], "Recipient added")}>
              Add
            </button>
            <button className="btn btn-line" type="button" disabled={busy || !isAddress(rcpt)} onClick={() => send("setRecipients", [[rcpt], false], "Recipient removed")}>
              Remove
            </button>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="field flex-1">
              <span>Cancel a signed intent by its nonce</span>
              <input className="inp" value={nonce} onChange={(e) => setNonce(e.target.value.trim())} placeholder="nonce (from the receipt or the signature request)" />
            </label>
            <button
              className="btn btn-line"
              type="button"
              disabled={busy || !/^\d{1,30}$/.test(nonce)}
              onClick={() => {
                const n = BigInt(nonce);
                send("cancelNonces", [n >> 8n, 1n << (n & 255n)], "Nonce cancelled");
              }}
            >
              Cancel
            </button>
          </div>
          <p className="small m-0">Only this wallet can change its own limits. A pause or cancel takes effect in the block it lands in.</p>
        </div>
      ) : null}
    </div>
  );
}
