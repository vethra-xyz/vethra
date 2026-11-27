import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/api-docs", title: "Check API | Vethra", description: "POST a request in words and a From address; get the draft and a check card from Robinhood Chain. For assistants, scripts and agents that draft transfers." });

const REQ = `curl -s ${BRAND.url}/api/check \\
  -H 'content-type: application/json' \\
  -d '{"text":"send 25 USDG to 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
       "from":"0x<the wallet that would send>"}'`;

const RES = `{
  "parsed": { "ok": true, "draft": { "action": "transfer", "token": { "kind": "erc20", "address": "0x5fc5…d168" },
              "symbol": "USDG", "amountText": "25", "to": "0x5aae…beaed", "toTyped": "0x5aAe…BeAed" }, "notes": [] },
  "result": { "kind": "transfer", "readAt": 1795000000000,
    "card": { "verdict": "read-warnings" | "do-not-sign" | "nothing-found",
              "network": { "chainId": 4663, "block": …, "blockTime": … },
              "token": { "symbol": "USDG", "address": "0x5fc5…", "decimals": 6, "identity": "USDG at its proven address" },
              "amount": { "text": "25", "raw": "25000000" }, "recipient": { "address": "0x…", "checksum": "valid", "kind": "…" },
              "fee": { "gas": "…", "eth": "…", "usd": … }, "balanceChanges": [ { "who": "You", "delta": "-25", "measured": true }, … ],
              "simulation": { "method": "probe", "ok": true }, "warnings": [ { "code": "new-recipient", "level": "warn", … } ],
              "checked": [ … ], "notChecked": [ … ] } } }`;

export default function ApiDocs() {
  return (
    <>
      <PageHead kicker="Check API" title="One endpoint for assistants and scripts." lead="An assistant that drafts a transfer can ask for the same check card a person reads. Reads only: the API never signs, sends or stores a key." />
      <div className="wrap prose grid max-w-[900px] gap-2 pb-28">
        <h2>Request</h2>
        <pre className="code">{REQ}</pre>
        <p>
          Body: <code>text</code> (a request in words, max 500 characters) or <code>draft</code> (the parsed form), <code>from</code> (the sending address, required for transfers; for balances the address may be in the text),
          optional <code>known</code> and <code>seen</code> (addresses this client used before, for the lookalike and first-time checks). Limit: 12 requests per minute per network. Bodies over 8 KB are refused.
        </p>
        <h2>Answer</h2>
        <pre className="code">{RES}</pre>
        <p>
          When the parser needs something, <code>result.kind</code> is <code>question</code> with <code>questions</code> to show the person. A balance request returns <code>result.kind: &quot;balance&quot;</code> with rows. Show
          the card to the person and let their own wallet sign; a link to <code>{BRAND.url}/check?q=&lt;the request&gt;</code> opens the desk prefilled.
        </p>
        <h2>Receipt</h2>
        <p>
          <code>GET {BRAND.url}/api/receipt?tx=&lt;hash&gt;</code> returns status, fee paid, ETH value, token transfers and any intent receipt of a landed transaction.
        </p>
        <h2>Language models</h2>
        <p>Vethra itself runs no language model. The parser is fixed rules. If your assistant uses one, Vethra is the part that reads the chain and says what the transfer does.</p>
      </div>
    </>
  );
}
