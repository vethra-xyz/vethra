import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ClientOnly } from "@/components/desk/ClientOnly";
import { LimitsApp } from "@/components/desk/LimitsApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/limits", title: "Limits | Vethra", description: "Your own limits for signed intents on Robinhood Chain: daily caps per token, a recipient allowlist, pause, and nonce cancellation." });

export default function LimitsPage() {
  return (
    <>
      <PageHead kicker="Limits" title="Your caps, your allowlist, your pause." lead="Rules VethraIntentSender enforces on chain for every signed intent of your wallet. Nobody else can change them, and there is no admin." />
      <ClientOnly fallback={<div className="wrap pb-28"><p className="note">Loading… It needs JavaScript in your browser.</p></div>}>
        <LimitsApp />
      </ClientOnly>
    </>
  );
}
