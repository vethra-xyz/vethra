import { ADDRESS_RE, isAddr } from "./address";
import { bySymbol, byAddress, type TokenRef } from "./tokens";

/*
 * The request parser. Deterministic rules, no language model: the same words always give the same draft, and anything it is
 * not sure about comes back as a question instead of a guess. It understands two actions in this version:
 *   balance   "check my USDG balance", "how much ETH does 0x… hold", "balance"
 *   transfer  "send 25 USDG to 0x…", "transfer 0.01 ETH to 0x…", "pay 0x… 10 usdg", "send 3 0x<token> to 0x…"
 * Swaps, approvals, bridges and contract calls are recognised and answered as "not in this version".
 */

export type Draft =
  | { action: "balance"; token: TokenRef | null; symbol: string | null; who: string | null }
  | { action: "transfer"; token: TokenRef; symbol: string | null; amountText: string; to: string; toTyped: string };

export type Parsed =
  | { ok: true; draft: Draft; notes: string[] }
  | { ok: false; questions: string[]; unsupported?: "swap" | "approval" | "bridge" | "other" };

const SWAP = /\b(swap|exchange|trade|convert|buy|sell)\b/;
const APPROVE = /\b(approve|approval|allowance|revoke|permit)\b/;
const BRIDGE = /\b(bridge|withdraw to|deposit to l1)\b/;
const OTHER = /\b(stake|unstake|lend|borrow|mint|deploy|vote)\b/;
const BALANCE = /\b(balance|balances|how much|holdings?|what do i (have|hold)|what does .* hold|portfolio)\b/;
const SEND = /\b(send|transfer|pay|give|move|tip)\b/;
const NUMBER = /(?<![\w.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\w.])/g;
const ENS_LIKE = /\b[a-z0-9-]+\.(eth|xyz|rh|base)\b/;
const MALFORMED = /0x[0-9a-fA-F]{20,}/g;

const EXAMPLES = 'Try "send 25 USDG to 0x…" or "check my USDG balance".';

/** Token words in the text, in order: fixed symbols, vetted stock tickers ($AAPL or AAPL), and token addresses. */
function tokenWords(text: string): { word: string; at: number }[] {
  const out: { word: string; at: number }[] = [];
  const re = /\$?[A-Za-z][A-Za-z0-9.]{1,9}\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const w = m[0];
    // Ordinary words never count, even when a ticker spells them ("to", "my", "all" are not tokens here).
    if (/^(to|my|me|of|for|the|and|on|in|all|max|send|pay|is|it|at|from|check|what|how|much|does|hold|transfer|give|move|tip|balance|please|now|token|tokens|address|wallet)$/i.test(w)) continue;
    const isDollar = w.startsWith("$");
    const upper = w.replace(/^\$/, "");
    // A plain lower-case word is a token only for the fixed symbols (eth, usdg, weth); stock tickers need capitals or "$".
    const fixed = /^(eth|usdg|weth)$/i.test(upper);
    if (!fixed && !isDollar && upper !== upper.toUpperCase()) continue;
    if (bySymbol(upper)) out.push({ word: upper.toUpperCase(), at: m.index });
  }
  return out;
}

export function parseRequest(input: string): Parsed {
  const text = input.replace(/\s+/g, " ").trim();
  const low = text.toLowerCase();
  if (!text) return { ok: false, questions: [`What would you like to check? ${EXAMPLES}`] };
  if (text.length > 400) return { ok: false, questions: ["That request is long. Ask for one action at a time (one balance check or one transfer)."] };

  if (SWAP.test(low) && !SEND.test(low)) return { ok: false, unsupported: "swap", questions: ["Swaps are a Concept in this version: Vethra checks balance reads and token transfers only."] };
  if (APPROVE.test(low)) return { ok: false, unsupported: "approval", questions: ["Token approvals are not drafted in this version. Vethra checks balance reads and token transfers only."] };
  if (BRIDGE.test(low)) return { ok: false, unsupported: "bridge", questions: ["Bridging is not drafted in this version."] };
  if (OTHER.test(low) && !SEND.test(low)) return { ok: false, unsupported: "other", questions: ["That action is not drafted in this version. Vethra checks balance reads and token transfers only."] };

  const addrs = [...text.matchAll(ADDRESS_RE)].map((m) => ({ a: m[0], at: m.index ?? 0 }));
  const questions: string[] = [];
  for (const m of text.matchAll(MALFORMED)) {
    if (m[0].length !== 42 || !isAddr(m[0])) {
      const n = m[0].length - 2;
      if (n !== 40) questions.push(`"${m[0].slice(0, 12)}…" has ${n} hex characters; an address has exactly 40. Paste it again from the source.`);
    }
  }
  if (questions.length) return { ok: false, questions };
  if (ENS_LIKE.test(low) && addrs.length === 0) return { ok: false, questions: ["Names are not resolved here. Paste the recipient's 0x address."] };

  const masked = text.replace(ADDRESS_RE, (a) => " ".repeat(a.length));
  const tokens = tokenWords(masked);
  const isSend = SEND.test(low);
  const isBalance = BALANCE.test(low) && !isSend;

  if (isBalance) {
    if (addrs.length > 1) return { ok: false, questions: ["Which address? The request names more than one."] };
    const t = tokens[0] ? bySymbol(tokens[0].word) : null;
    const symbol = t?.symbol ?? null;
    if (tokens.length > 1) return { ok: false, questions: ["Ask for one token at a time, or for no token to see ETH, USDG and WETH together."] };
    return { ok: true, draft: { action: "balance", token: t?.ref ?? null, symbol, who: addrs[0]?.a ?? null }, notes: [] };
  }

  if (!isSend) return { ok: false, questions: [`Vethra did not find an action in that. ${EXAMPLES}`] };

  // Recipient: the address after "to", else the only address that is not a token.
  const toIdx = low.search(/\bto\s+0x/);
  let recipient: { a: string; at: number } | null = null;
  let tokenAddr: string | null = null;
  if (toIdx >= 0) recipient = addrs.find((x) => x.at > toIdx) ?? null;
  const others = addrs.filter((x) => x !== recipient);
  if (!recipient && others.length === 1 && tokens.length > 0) recipient = others.pop() ?? null;
  else if (!recipient && addrs.length === 2) {
    // "pay 0xA 10 0xB" is ambiguous; "send 10 0xToken to 0xB" was handled above.
    return { ok: false, questions: ["Two addresses and no \"to\": which one receives the tokens? Write it as \"send <amount> <token> to <address>\"."] };
  }
  if (recipient && others.length > 1) return { ok: false, questions: ["The request names more than two addresses. Send to one recipient at a time."] };
  if (recipient && others.length === 1) tokenAddr = others[0].a;
  if (!recipient && addrs.length === 1 && tokens.length === 0) {
    return { ok: false, questions: ["Which token? For example USDG or ETH, or give the token's address before \"to\"."] };
  }
  if (!recipient) questions.push("Who receives it? Add \"to 0x…\" with the full address.");

  // Token
  let token: TokenRef | null = null;
  let symbol: string | null = null;
  if (tokenAddr) {
    if (tokens.length) return { ok: false, questions: [`Both a symbol (${tokens[0].word}) and a token address are given. Keep one.`] };
    const k = byAddress(tokenAddr);
    token = { kind: "erc20", address: tokenAddr.toLowerCase() };
    symbol = k?.symbol ?? null;
  } else if (tokens.length === 1 || (tokens.length > 1 && tokens.every((t) => t.word === tokens[0].word))) {
    const k = bySymbol(tokens[0].word);
    if (k) {
      token = k.ref;
      symbol = k.symbol;
    }
  } else if (tokens.length > 1) {
    return { ok: false, questions: [`The request names ${tokens.map((t) => t.word).join(" and ")}. Send one token at a time.`] };
  }
  if (!token) {
    const unknown = masked.match(/\d[\d,.]*\s+\$?([A-Za-z][A-Za-z0-9]{1,9})\b/);
    if (unknown && !/^to$/i.test(unknown[1])) questions.push(`"${unknown[1]}" is not a token Vethra knows by name. Give the token's contract address instead (a symbol is not proof of which token it is).`);
    else questions.push("Which token? For example USDG or ETH.");
  }

  // Amount: numbers that are not part of an address.
  if (/\b(all|max|everything|entire)\b/.test(low)) questions.push("Type the exact amount. \"All\" is not drafted, so a balance change can never surprise you.");
  const nums = [...masked.matchAll(NUMBER)].map((m) => m[1]);
  if (nums.length === 0 && !questions.some((q) => q.startsWith("Type the exact"))) questions.push("How much? Add the amount, for example \"25\".");
  if (nums.length > 1) questions.push(`The request has more than one number (${nums.join(", ")}). Keep only the amount.`);

  if (questions.length) return { ok: false, questions };
  const notes: string[] = [];
  if (/\$\s*\d/.test(text) && symbol !== "USDG") notes.push("A \"$\" amount was read as a token amount, not a dollar value.");
  return { ok: true, draft: { action: "transfer", token: token!, symbol, amountText: nums[0].replace(/,/g, ""), to: recipient!.a.toLowerCase(), toTyped: recipient!.a }, notes };
}

/** One line describing a draft, for receipts and the card header. */
export function describe(d: Draft): string {
  if (d.action === "balance") return `Balance of ${d.symbol ?? "ETH, USDG and WETH"}${d.who ? ` for ${d.who.slice(0, 6)}…${d.who.slice(-4)}` : ""}`;
  return `Send ${d.amountText} ${d.symbol ?? "tokens"} to ${d.to.slice(0, 6)}…${d.to.slice(-4)}`;
}
