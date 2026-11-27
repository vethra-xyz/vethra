import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ClientOnly } from "@/components/desk/ClientOnly";
import { ReceiptsApp } from "@/components/desk/ReceiptsApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/receipts", title: "Receipts | Vethra", description: "What a Robinhood Chain transaction actually did, compared line by line with the check card that came before it." });

export default function ReceiptsPage() {
  return (
    <>
      <PageHead kicker="Receipts" title="What the card said, and what landed." lead="Status, fee paid, token transfers and intent receipts from the chain; a card made in this browser is compared line by line." />
      <ClientOnly fallback={<div className="wrap pb-28"><p className="note">Loading… It needs JavaScript in your browser.</p></div>}>
        <Suspense fallback={null}>
          <ReceiptsApp />
        </Suspense>
      </ClientOnly>
    </>
  );
}
