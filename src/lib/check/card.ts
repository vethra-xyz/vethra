import { checksumState, isBurn, lookalikes, short, type ChecksumState } from "./address";
import { formatUnits } from "./amount";

/*
 * The check card: what one transfer will do, read from the chain, and every warning the checks found. Pure: the server
 * gathers the facts (src/lib/server/simulate.ts), this file decides. Warnings say exactly what was checked; a card with no
 * warning means these checks found nothing, not that the transfer is risk free.
 */

export type Level = "block" | "warn" | "note";
export type Warning = { code: string; level: Level; title: string; detail: string };

export type TokenFacts = {
  kind: "native" | "erc20";
  address: string | null;
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  hasCode: boolean;
  /** On the vetted stock-token list AND the live shape still holds (proxy code hash, beacon slot, minted supply). */
  officialStock: boolean;
  /** Uses the stock-token code but is not on the vetted list. */
  stockCodeUnvetted: boolean;
  /** Same symbol as a vetted stock token or USDG, at another address. */
  copiesSymbolOf: string | null;
  /** Name claims to be a Robinhood token without being one. */
  claimsRobinhood: boolean;
};

export type SimFacts = {
  /** "probe": the transfer ran inside eth_call with both balances read before and after (measured).
   *  "call": eth_call of the transfer only (success known, balances computed). "estimate": native ETH via eth_estimateGas. */
  method: "probe" | "call" | "estimate" | "none";
  ok: boolean;
  revert: string | null;
  gas: bigint | null;
  fromDelta: bigint | null;
  toDelta: bigint | null;
};

export type TransferFacts = {
  chainId: number;
  block: number;
  blockTime: number;
  gasPrice: bigint | null;
  ethUsd: number | null;
  from: string;
  fromEth: bigint;
  fromIsContract: boolean;
  to: string;
  toTyped: string;
  toIsContract: boolean;
  toCodeSize: number;
  toNonce: number;
  toEth: bigint;
  /** The recipient is the token contract itself, or a contract the site knows by name. */
  toLabel: string | null;
  token: TokenFacts;
  amount: bigint;
  fromBalance: bigint | null;
  sim: SimFacts;
  /** Addresses this browser sent to before (optional, from the client). */
  known: string[];
  /** Recipients this browser has used before. */
  seenRecipient: boolean;
};

export type BalanceRow = { who: "You" | "Recipient"; address: string; symbol: string; delta: string; raw: string; measured: boolean };

export type Verdict = "do-not-sign" | "read-warnings" | "nothing-found";

export type CheckCard = {
  kind: "transfer";
  verdict: Verdict;
  network: { name: string; chainId: number; block: number; blockTime: number };
  token: { symbol: string; name: string | null; address: string | null; decimals: number; kind: "native" | "erc20"; identity: string };
  amount: { text: string; raw: string };
  from: string;
  recipient: { address: string; checksum: ChecksumState; kind: string };
  fee: { gas: string | null; gasPriceWei: string | null; eth: string | null; usd: number | null; basis: string };
  balanceChanges: BalanceRow[];
  simulation: { method: SimFacts["method"]; ok: boolean; revert: string | null; basis: string };
  warnings: Warning[];
  checked: string[];
  notChecked: string[];
};

export const CHECKED = [
  "Network and chain id of the node that answered",
  "Token code, name, symbol and decimals read on chain",
  "Stock-token identity against the vetted list and the live proxy shape",
  "Your balance of the token and of ETH for gas",
  "The transfer run against the newest block (balances before and after when the node allows it)",
  "Recipient: code (contract or wallet), transaction count, ETH balance",
  "Recipient: zero/burn address, yourself, the token contract",
  "Address checksum and lookalikes of addresses used in this browser",
];

export const NOT_CHECKED = [
  "Whether the recipient is who you think it is (only you know that)",
  "Whether the token's issuer can freeze, block or claw back later",
  "What the chain looks like when your transaction actually lands (it can differ from the newest block)",
  "Anything a contract recipient does with the tokens after it receives them",
];

const fmt = (raw: bigint, d: number) => formatUnits(raw, d, Math.min(d, 8));

export function buildTransferCard(f: TransferFacts): CheckCard {
  const w: Warning[] = [];
  const dec = f.token.decimals ?? 18;
  const sym = f.token.symbol ?? "token";
  const add = (code: string, level: Level, title: string, detail: string) => w.push({ code, level, title, detail });

  if (f.chainId !== 4663) add("wrong-chain", "block", "Not Robinhood Chain", `The node answered chain id ${f.chainId}, not 4663.`);

  // Token
  if (f.token.kind === "erc20") {
    if (!f.token.hasCode) add("token-no-code", "block", "No token at that address", "The token address has no contract code on Robinhood Chain.");
    else if (f.token.decimals === null || f.token.symbol === null) add("token-not-erc20", "block", "Not a standard token", "decimals() or symbol() did not answer, so the amount cannot be read reliably.");
    if (f.token.officialStock)
      add("stock-token", "note", "Stock token with transfer rules", `${sym} is a Robinhood Chain stock token (vetted list + live proxy shape). Its issuer can block addresses; a transfer to a blocked address fails.`);
    if (f.token.stockCodeUnvetted) add("stock-code-unvetted", "warn", "Stock-token code, not on the vetted list", "This token uses the stock-token proxy code but is not one of the vetted stock tokens. Anyone can deploy that code with any name.");
    if (f.token.copiesSymbolOf) add("symbol-copy", "warn", `Same symbol as ${f.token.copiesSymbolOf}, different address`, `This token calls itself ${sym}, but the ${f.token.copiesSymbolOf} Vethra knows lives at another address. A symbol proves nothing.`);
    if (f.token.claimsRobinhood && !f.token.officialStock) add("name-claims-robinhood", "warn", "Name claims to be a Robinhood token", "The token's name says Robinhood Token but it is not on the vetted stock-token list.");
  }

  // Recipient
  const cs = checksumState(f.toTyped);
  if (cs === "invalid") add("bad-checksum", "block", "Address checksum does not match", "The capital letters in the address you typed do not match its checksum. One character may be wrong. Copy it again from the source.");
  if (isBurn(f.to)) add("burn", "block", "Burn address", "Tokens sent to the zero or dead address are gone for good.");
  if (f.to === f.from.toLowerCase()) add("self", "block", "Sending to yourself", "The recipient is the sending wallet.");
  if (f.token.address && f.to === f.token.address.toLowerCase()) add("to-token", "block", "Recipient is the token contract", "Tokens sent to their own contract are usually stuck there for good.");
  else if (f.toIsContract) add("to-contract", "warn", "Recipient is a contract", `The recipient has ${f.toCodeSize} bytes of code${f.toLabel ? ` (${f.toLabel})` : ""}. A contract only does what its code allows: check it accepts ${sym} and lets the owner get it back.`);
  if (!f.toIsContract && f.toNonce === 0 && f.toEth === 0n) add("new-recipient", "warn", "Recipient has no history", "This address has never sent a transaction and holds no ETH. That is normal for a fresh wallet, and also for a mistyped one.");
  else if (!f.seenRecipient && !isBurn(f.to)) add("first-time", "note", "First transfer to this address from this browser", "You have not sent to this address from Vethra before.");
  const look = lookalikes(f.to, f.known);
  if (look.length) add("lookalike", "block", "Looks like an address you used before", `Same first and last characters as ${look.map(short).join(", ")}, but a different address. Address-poisoning attacks rely on this.`);

  // Amount and balances
  const isNative = f.token.kind === "native";
  if (f.fromBalance !== null && f.amount > f.fromBalance) add("over-balance", "block", "Amount is more than the balance", `You hold ${fmt(f.fromBalance, dec)} ${sym}.`);
  else if (f.fromBalance !== null && f.fromBalance > 0n && f.amount * 2n > f.fromBalance) add("large-share", "note", "More than half of this balance", `${fmt(f.amount, dec)} of ${fmt(f.fromBalance, dec)} ${sym}.`);
  const feeWei = f.sim.gas !== null && f.gasPrice !== null ? f.sim.gas * f.gasPrice : null;
  const ethNeeded = (feeWei ?? 0n) + (isNative ? f.amount : 0n);
  if (feeWei !== null && f.fromEth < ethNeeded && !(isNative && f.fromBalance !== null && f.amount > f.fromBalance)) add("no-gas", "block", "Not enough ETH for gas", `This needs about ${fmt(ethNeeded, 18)} ETH including gas; the wallet holds ${fmt(f.fromEth, 18)} ETH.`);

  // Simulation
  if (!f.sim.ok) add("sim-failed", "block", "The transfer fails against the newest block", f.sim.revert ? `The chain answered: ${f.sim.revert}` : "The transfer reverted without a reason.");
  if (f.sim.ok && f.sim.method === "probe" && f.sim.toDelta !== null && f.sim.toDelta !== f.amount)
    add("received-differs", "warn", "Recipient receives a different amount", `Measured: the recipient's balance grows by ${fmt(f.sim.toDelta, dec)} ${sym}, not ${fmt(f.amount, dec)}. The token takes a fee or changes balances on transfer.`);
  if (f.sim.ok && f.sim.method === "probe" && f.sim.fromDelta !== null && f.sim.fromDelta !== -f.amount)
    add("sent-differs", "warn", "Your balance drops by a different amount", `Measured: your balance changes by ${fmt(f.sim.fromDelta, dec)} ${sym}.`);
  if (f.sim.method === "call") add("not-measured", "note", "Balance change computed, not measured", "The node did not run the balance probe, so the card assumes the token moves exactly the amount. Fee-on-transfer tokens would differ.");
  if (f.fromIsContract) add("from-contract", "note", "Sending wallet is a contract", "Smart-contract wallets may add their own rules; the simulation ran the token transfer only.");

  const verdict: Verdict = w.some((x) => x.level === "block") ? "do-not-sign" : w.some((x) => x.level === "warn") ? "read-warnings" : "nothing-found";
  const usd = feeWei !== null && f.ethUsd !== null ? (Number(feeWei) / 1e18) * f.ethUsd : null;
  const measured = f.sim.method === "probe";
  const changes: BalanceRow[] = [];
  const fromD = measured && f.sim.fromDelta !== null ? f.sim.fromDelta : -f.amount;
  const toD = measured && f.sim.toDelta !== null ? f.sim.toDelta : f.amount;
  if (f.sim.ok) {
    changes.push({ who: "You", address: f.from, symbol: sym, delta: fmt(fromD, dec), raw: fromD.toString(), measured });
    changes.push({ who: "Recipient", address: f.to, symbol: sym, delta: `+${fmt(toD, dec)}`, raw: toD.toString(), measured });
  }
  if (feeWei !== null) changes.push({ who: "You", address: f.from, symbol: "ETH", delta: `-${fmt(feeWei, 18)}`, raw: (-feeWei).toString(), measured: false });

  const identity = isNative
    ? "Native gas coin"
    : f.token.officialStock
      ? "Vetted stock token (list + live proxy shape)"
      : f.token.copiesSymbolOf || f.token.stockCodeUnvetted || f.token.claimsRobinhood
        ? "Unproven: see warnings"
        : f.token.address === "0x5fc5360d0400a0fd4f2af552add042d716f1d168"
          ? "USDG at its proven address"
          : "Token read by address (identity not proven)";

  return {
    kind: "transfer",
    verdict,
    network: { name: "Robinhood Chain", chainId: f.chainId, block: f.block, blockTime: f.blockTime },
    token: { symbol: sym, name: f.token.name, address: f.token.address, decimals: dec, kind: f.token.kind, identity },
    amount: { text: fmt(f.amount, dec), raw: f.amount.toString() },
    from: f.from,
    recipient: { address: f.to, checksum: cs, kind: f.toIsContract ? `Contract (${f.toCodeSize} bytes)` : f.toNonce === 0 ? "Wallet, no transactions yet" : `Wallet, ${f.toNonce} transactions sent` },
    fee: {
      gas: f.sim.gas?.toString() ?? null,
      gasPriceWei: f.gasPrice?.toString() ?? null,
      eth: feeWei !== null ? fmt(feeWei, 18) : null,
      usd,
      basis: "Gas from the simulation × the node's current gas price; dollars from Chainlink ETH/USD on Robinhood Chain.",
    },
    balanceChanges: changes,
    simulation: {
      method: f.sim.method,
      ok: f.sim.ok,
      revert: f.sim.revert,
      basis:
        f.sim.method === "probe"
          ? "Measured: the transfer ran inside one eth_call at your address, balances read before and after. Nothing was sent."
          : f.sim.method === "estimate"
            ? "eth_estimateGas of the ETH transfer from your address against the newest block."
            : f.sim.method === "call"
              ? "eth_call of transfer() from your address; balances computed from the amount."
              : "Not simulated.",
    },
    warnings: w,
    checked: CHECKED,
    notChecked: NOT_CHECKED,
  };
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  "do-not-sign": "Do not sign",
  "read-warnings": "Read the warnings first",
  "nothing-found": "These checks found nothing",
};
