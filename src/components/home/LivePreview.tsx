"use client";

import { CountUp } from "@/components/site/CountUp";
import { Tag } from "@/components/site/Kicker";
import { useChain } from "@/components/site/useChain";
import { CHAIN } from "@/config/brand";

/* The reference's app window, used as a check card preview: three live chain tiles (read through /api/chain) and the rows of
 * one example card. The rows are an example (labelled Sample data); the tiles are live. */

const ROWS = [
  { t: "Network", v: "Robinhood Chain · 4663", s: "Matched", k: "good" },
  { t: "Token", v: "USDG at its proven address · 6 decimals", s: "Proven", k: "good" },
  { t: "Recipient", v: "Wallet with no history, no ETH", s: "Warning", k: "warn" },
  { t: "Balance change", v: "You −25.00 USDG · Recipient +25.00 USDG (measured)", s: "Simulated", k: "" },
] as const;

export function LivePreview() {
  const { data, error } = useChain();
  const gas = data?.gasPriceWei ? Number(BigInt(data.gasPriceWei)) / 1e9 : null;
  return (
    <div className="win" data-reveal="" data-testid="live-preview">
      <div className="win-bar">
        <span className="flex gap-2" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="truncate">VETHRA — Check card</span>
      </div>
      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="mono m-0 text-[17px] sm:text-[19px]">Before you sign, read this.</p>
          <span className={`chip ${error ? "bad" : "live"}`}>{error ? "Chain unreachable" : "Live"}</span>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="tile">
            <div className="lbl">Latest block</div>
            <div className="num">
              <CountUp value={data?.block ?? null} testid="tile-block" />
            </div>
            <div className="sub">{CHAIN.name}</div>
          </div>
          <div className="tile">
            <div className="lbl">Gas price</div>
            <div className="num">
              <CountUp value={gas} digits={4} suffix="" testid="tile-gas" />
            </div>
            <div className="sub">gwei, from the node</div>
          </div>
          <div className="tile">
            <div className="lbl">ETH / USD</div>
            <div className="num">
              <CountUp value={data?.ethUsd?.price ?? null} digits={2} prefix="$" testid="tile-eth" />
            </div>
            <div className="sub">Chainlink on {CHAIN.name}</div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="mono m-0 text-[12.5px] uppercase tracking-[0.06em] text-[#cfcfcf]">Example card · send 25 USDG</p>
          <Tag kind="sample" />
        </div>
        <div className="mt-3" data-rows="">
          {ROWS.map((r) => (
            <div className="row" key={r.t}>
              <span className="bullet shrink-0 text-[#d0d0d0]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="text-[#ededed]">{r.t}</span> <span className="mono text-[12.5px] text-muted">→ {r.v}</span>
              </span>
              <span className={`chip ${r.k}`}>{r.s}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
