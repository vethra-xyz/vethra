import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, senderLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} A request in words ("send 25 USDG to 0x…", "check my USDG balance") becomes a draft through a deterministic parser (no language model); the draft runs against the newest ${CHAIN.name} block and returns a check card: network, token identity, amount, recipient, estimated fee, measured balance changes, warnings, plus lists of what was and was not checked. The person signs in their own wallet; nothing is ever signed for them. Swaps are a Concept. Prototype; no token needed. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ETH`,
    `Check desk: ${BRAND.url}/check (prefill with ?q=<request>)`,
    `Check API: POST ${BRAND.url}/api/check {"text":"send 25 USDG to 0x…","from":"0x…"} -> {parsed, result} (12 per minute per network)`,
    `API notes: ${BRAND.url}/api-docs`,
    `Receipt (JSON): ${BRAND.url}/api/receipt?tx=<hash>`,
    `Method: ${BRAND.url}/method`,
    `VethraIntentSender: ${senderLive() ? CONTRACTS.sender : "not deployed yet"}`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
