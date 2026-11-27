"use client";

import { CountUp } from "@/components/site/CountUp";
import { useChain } from "@/components/site/useChain";

/* The reference's two chart panels with halftone bars, fed by live data: base fee of the last 24 blocks (eth_feeHistory) and
 * what a token transfer of ~60,000 gas costs at those fees in dollars (Chainlink ETH/USD). Estimates, labelled as such. */
const TRANSFER_GAS = 60_000;

export function FeeCharts() {
  const { data } = useChain();
  const fees = (data?.baseFees ?? []).map((f) => Number(BigInt(f.wei)) / 1e9);
  const last = fees.length ? fees[fees.length - 1] : null;
  const max = fees.length ? Math.max(...fees) : 1;
  const min = fees.length ? Math.min(...fees) : 0;
  const usd = last !== null && data?.ethUsd ? (last * 1e-9 * TRANSFER_GAS) * data.ethUsd.price : null;
  const bars = fees.length ? fees.filter((_, i) => i % 3 === 2 || i === fees.length - 1).slice(-8) : Array.from({ length: 8 }, () => 0);
  // Heights show change, not absolute level: base fees on this chain move in small steps.
  const h = (v: number) => (max === min ? 55 : 18 + ((v - min) / (max - min)) * 78);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2" data-bars="">
      <div className="chart">
        <div className="small">Base fee now · gwei</div>
        <div className="mono mt-2 text-[clamp(34px,4vw,52px)] leading-none tracking-[-0.02em]">
          <CountUp value={last} digits={4} testid="chart-basefee" />
        </div>
        <div className="small mt-2 text-[11.5px]">last {fees.length || "—"} blocks, eth_feeHistory</div>
        <div className="bars" aria-hidden="true">
          {bars.map((v, i) => (
            <span key={i} style={{ "--h": `${fees.length ? h(v) : 12 + i * 9}%`, "--i": i } as React.CSSProperties} />
          ))}
        </div>
      </div>
      <div className="chart">
        <div className="small">One token transfer · estimate</div>
        <div className="mono mt-2 text-[clamp(34px,4vw,52px)] leading-none tracking-[-0.02em]">
          <CountUp value={usd} digits={4} prefix="$" testid="chart-cost" />
        </div>
        <div className="small mt-2 text-[11.5px]">~60,000 gas × base fee × Chainlink ETH/USD</div>
        <div className="bars" aria-hidden="true">
          {bars.map((v, i) => (
            <span key={i} style={{ "--h": `${fees.length ? h(v) * 0.92 : 10 + i * 10}%`, "--i": i } as React.CSSProperties} />
          ))}
        </div>
      </div>
    </div>
  );
}
