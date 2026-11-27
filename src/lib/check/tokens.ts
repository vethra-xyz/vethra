import stockList from "@/data/stock-tokens.json";
import { USDG, WETH } from "@/config/dex";

/*
 * Tokens the parser can name by symbol. A symbol is never identity on Robinhood Chain (dozens of tokens copy stock tickers and
 * "USDG"), so a symbol only resolves to one fixed address: ETH (native), USDG and WETH as proven in src/config/dex.ts, and the
 * stock tokens on the vetted list (src/data/stock-tokens.json, every emitter of the official beacon from block 0, each proven
 * on 19 Nov 2026; the check re-reads the live shape before calling one "official"). Anything else must be given by address.
 */

export type StockEntry = { a: string; s: string; n: string; d: number; proven: boolean };
export const VETTED_STOCKS: StockEntry[] = (stockList as { tokens: StockEntry[] }).tokens.filter((t) => t.proven);
const STOCK_BY_ADDRESS = new Map(VETTED_STOCKS.map((t) => [t.a.toLowerCase(), t]));
const STOCK_BY_SYMBOL = new Map(VETTED_STOCKS.map((t) => [t.s.toUpperCase(), t]));

export type TokenRef = { kind: "native" } | { kind: "erc20"; address: string };

export type KnownToken = { ref: TokenRef; symbol: string; decimals: number; label: string; source: string };

export const NATIVE: KnownToken = { ref: { kind: "native" }, symbol: "ETH", decimals: 18, label: "Ether (gas token)", source: "Native coin of Robinhood Chain" };

const FIXED: Record<string, KnownToken> = {
  ETH: NATIVE,
  USDG: { ref: { kind: "erc20", address: USDG.address }, symbol: "USDG", decimals: USDG.decimals, label: "Global Dollar", source: "Proven address (read on chain)" },
  WETH: { ref: { kind: "erc20", address: WETH.address }, symbol: "WETH", decimals: WETH.decimals, label: "Wrapped Ether", source: "Proven address (read on chain)" },
};

/** Resolves a symbol the user typed. Stock tickers resolve only to the vetted address, never by searching. */
export function bySymbol(word: string): KnownToken | null {
  const s = word.replace(/^\$/, "").toUpperCase();
  if (FIXED[s]) return FIXED[s];
  const st = STOCK_BY_SYMBOL.get(s);
  if (st) return { ref: { kind: "erc20", address: st.a }, symbol: st.s, decimals: st.d, label: `${st.n} stock token`, source: "Vetted stock-token list" };
  return null;
}

export function byAddress(address: string): KnownToken | null {
  const a = address.toLowerCase();
  for (const t of Object.values(FIXED)) if (t.ref.kind === "erc20" && t.ref.address === a) return t;
  const st = STOCK_BY_ADDRESS.get(a);
  return st ? { ref: { kind: "erc20", address: st.a }, symbol: st.s, decimals: st.d, label: `${st.n} stock token`, source: "Vetted stock-token list" } : null;
}

export const vettedStock = (address: string) => STOCK_BY_ADDRESS.get(address.toLowerCase()) ?? null;
export const vettedStockBySymbol = (symbol: string) => STOCK_BY_SYMBOL.get(symbol.toUpperCase()) ?? null;

/** Symbols the parser treats as token words (fixed tokens + vetted tickers). */
export const isTokenWord = (w: string) => bySymbol(w) !== null;

/** Balance rows when no token is named. */
export const DEFAULT_BALANCE_TOKENS: KnownToken[] = [FIXED.ETH, FIXED.USDG, FIXED.WETH];
