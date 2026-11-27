import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { ClientOnly } from "@/components/desk/ClientOnly";
import { CheckDesk } from "@/components/desk/CheckDesk";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/check",
  title: "Check desk | Vethra",
  description: "Type a balance check or a transfer in words, get a check card from Robinhood Chain (token identity, recipient, fee, measured balance changes, warnings), then sign in your own wallet.",
});

export default function CheckPage() {
  return (
    <>
      <PageHead
        kicker="Check desk"
        title="Type it. Read the card. Then sign."
        lead={
          <>
            Balance checks and transfers of ETH or ERC-20 tokens on Robinhood Chain. <Tag kind="proto" /> runs now. Swaps, approvals and contract calls: <Tag kind="concept" />.
          </>
        }
      />
      <ClientOnly fallback={<div className="wrap pb-28"><p className="note">Loading the check desk… It needs JavaScript in your browser.</p></div>}>
        <Suspense fallback={null}>
          <CheckDesk />
        </Suspense>
      </ClientOnly>
    </>
  );
}
