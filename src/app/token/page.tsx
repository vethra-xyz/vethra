import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { CaBox } from "@/components/site/CaCopy";
import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} | Vethra`, description: `${BRAND.symbol} is the community token of Vethra on ${CHAIN.name}. The check desk works without it; token features are Concepts.` });

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <PageHead kicker="Token" title={`${BRAND.symbol}, the community token.`} lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ETH). Launchpad: ${TOKEN.isLive ? "Pons" : "TBA"}.`} />
      <div className="wrap grid max-w-[900px] gap-6 pb-28">
        <div className="panel grid gap-4">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=cfbfeaee" alt={`${BRAND.symbol} token logo`} width={56} height={56} className="rounded-xl" data-testid="token-logo" />
            <div>
              <p className="m-0 font-medium">{BRAND.tokenName}</p>
              <p className="small m-0">{BRAND.symbol}</p>
            </div>
          </div>
          <p className="card-k m-0">Contract address</p>
          <CaBox testid="token-ca" />
          <p className="small m-0">
            {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."} Vethra never sends direct messages first.
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="btn btn-white" href={buyUrl()} target="_blank" rel="noreferrer">
              {TOKEN.isLive ? "Open on the launchpad" : "At launch"}
            </a>
            {chart ? (
              <a className="btn btn-line" href={chart} target="_blank" rel="noreferrer">
                Chart on DEXTools
              </a>
            ) : null}
          </div>
        </div>
        <div className="panel" id="features">
          <p className="m-0 flex items-center gap-3">
            <span className="card-k">Token features</span> <Tag kind="concept" />
          </p>
          <ul className="small mt-4 list-disc pl-4">
            <li>Extra Check API quota for assistants and scripts.</li>
            <li>Bulk simulation: many drafts checked in one run.</li>
            <li>Advanced analysis reports on past transfers.</li>
          </ul>
          <p className="small mt-4">
            None of these is built. The check desk, the Check API at its normal limit and the receipts work without {BRAND.symbol}, and they always will: the value of Vethra is the information on the card before you
            sign. {BRAND.symbol} is a community token; nothing here is a promise of price, returns or any payout, and nothing here is advice.
          </p>
        </div>
      </div>
    </>
  );
}
