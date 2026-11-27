import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { CHECKED, NOT_CHECKED } from "@/lib/check/card";
import { USDG, WETH, ETH_USD_FEED, STOCK_PROOF } from "@/config/dex";
import { CHAIN, explorerAddress } from "@/config/brand";
import { VETTED_STOCKS } from "@/lib/check/tokens";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/method", title: "Method | Vethra", description: "How Vethra turns words into a transfer draft, simulates it on Robinhood Chain, and which warnings it raises, with what is not checked." });

const WARN: [string, string, string][] = [
  ["Stop", "Amount is more than the balance", "Your token balance read at the newest block is lower than the amount."],
  ["Stop", "Not enough ETH for gas", "Gas from the simulation × the node's gas price (plus the amount for ETH) is more than the wallet's ETH."],
  ["Stop", "The transfer fails against the newest block", "The token's transfer reverted or returned false inside the simulation; the chain's own reason is shown."],
  ["Stop", "Looks like an address you used before", "Same first 4 and last 4 hex characters as an address sent to from this browser, but a different address."],
  ["Stop", "Address checksum does not match", "Mixed-case address whose EIP-55 checksum is wrong: one character was likely changed."],
  ["Stop", "Burn address, yourself, or the token contract", "Tokens sent there are gone or stuck."],
  ["Stop", "No token at that address / not a standard token", "No code, or decimals() / symbol() do not answer."],
  ["Warning", "Recipient is a contract", "A contract only does what its code allows."],
  ["Warning", "Recipient has no history", "Zero transactions sent and no ETH: normal for a fresh wallet, also for a mistyped one."],
  ["Warning", "Same symbol as a known token, different address", "Symbols prove nothing on Robinhood Chain; USDG, WETH and stock tickers resolve to one address each."],
  ["Warning", "Stock-token code, not on the vetted list", "Anyone can deploy the stock-token proxy code with any name."],
  ["Warning", "Recipient receives a different amount", "Measured in the simulation: a fee or a balance rule on transfer."],
  ["Note", "Stock token with transfer rules", "The issuer of a Robinhood Chain stock token can block addresses."],
  ["Note", "First transfer to this address from this browser", "Kept in this browser only."],
  ["Note", "Balance change computed, not measured", "The node refused the measured run; the card assumes the exact amount moves."],
];

export default function MethodPage() {
  return (
    <>
      <PageHead kicker="Method" title="How a check card is made." lead="Every line on a card is read from Robinhood Chain at the newest block. This page lists the rules, the sources and the limits." />
      <div className="wrap prose grid max-w-[900px] gap-2 pb-28">
        <h2>1. Words to a draft</h2>
        <p>
          The parser is deterministic code (src/lib/check/parse.ts), not a language model: the same words always give the same draft. It understands balance checks and transfers of ETH or one ERC-20 token. When anything is
          missing or unclear (no amount, two numbers, no recipient, a name instead of an address, an unknown symbol) it asks a question instead of guessing. Swaps, approvals, bridges and contract calls are recognised and
          answered as not in this version <Tag kind="concept" />.
        </p>
        <p>
          A symbol resolves to one fixed address only: ETH (native), USDG <code>{USDG.address}</code>, WETH <code>{WETH.address}</code>, and the {VETTED_STOCKS.length} stock tokens on the vetted list (every emitter of the
          official stock-token beacon <code>{STOCK_PROOF.beacon}</code> from block 0, proven on 19 Nov 2026). Any other token must be given by its address.
        </p>
        <h2>2. The simulation</h2>
        <p>
          For an ERC-20 transfer, the code of a small probe contract (VethraBalanceProbe, never deployed) is placed at your address inside one <code>eth_call</code> with a state override. The token&apos;s own{" "}
          <code>transfer</code> then runs with you as the sender against the newest block, and both balances are read before and after. That is why the card says <em>measured</em>: a fee on transfer, a blocked address or a
          revert shows up as it would on chain. Nothing is sent. If a node refuses state overrides, a plain <code>eth_call</code> of <code>transfer</code> is used and the card says the change was computed, not measured. ETH
          transfers use <code>eth_estimateGas</code>. The fee is gas × the node&apos;s gas price; dollars come from Chainlink ETH/USD on {CHAIN.name} (<a className="underline" href={explorerAddress(ETH_USD_FEED)} target="_blank" rel="noreferrer">feed</a>).
        </p>
        <p>Right before your wallet opens, the same draft is checked again. If anything on the card changed (verdict, warnings, amounts), you read the new card first.</p>
        <h2>3. Warnings</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Level</th>
              <th>Warning</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            {WARN.map(([l, t, d]) => (
              <tr key={t}>
                <td className="mono">{l}</td>
                <td>{t}</td>
                <td className="small">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small">&quot;Stop&quot; disables signing. &quot;Warning&quot; requires ticking &quot;I read the warnings&quot;. A note never blocks.</p>
        <h2>4. Checked on every card</h2>
        <ul>
          {CHECKED.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <h2 id="not-checked">5. Not checked</h2>
        <ul>
          {NOT_CHECKED.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p>A card with no warning means these checks found nothing. It does not mean the transfer is risk free, and it is not advice.</p>
        <h2>6. Signing routes</h2>
        <p>
          <strong>Direct</strong> <Tag kind="proto" />: your wallet sends the token&apos;s own transfer (or plain ETH). <strong>Signed intent</strong> <Tag kind="proto" /> on the test chain, waiting for deployment on{" "}
          {CHAIN.name}: you sign an EIP-712 intent (token, recipient, amount, nonce, deadline at most 7 days, and the hash of your request words) and VethraIntentSender runs <code>transferFrom</code> from you to the recipient
          only when the call matches the signature, under your own daily cap per token, optional allowlist and pause. It never holds tokens, has no admin, no fee and no upgrade. Fee-on-transfer tokens are refused. The desk checks every contract rule before it asks for an approval, and then approves exactly the amount; an approval of an intent you never send stays until you spend or revoke it in your wallet. Details in{" "}
          <Link className="underline" href="/limits">
            limits
          </Link>
          .
        </p>
        <h2>7. What the server keeps</h2>
        <p>Nothing about your checks. Rate limits count requests per network for a few minutes. Your recent recipients and receipts stay in your own browser (local storage).</p>
      </div>
    </>
  );
}
