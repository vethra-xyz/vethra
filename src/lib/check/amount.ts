/*
 * Decimal amounts typed by a person -> integer token units. No floating point anywhere: "0.1" + 18 decimals is exactly
 * 100000000000000000. Thousands separators are accepted only in the plain 1,234,567.89 shape.
 */

export type AmountParse = { ok: true; raw: bigint; text: string } | { ok: false; reason: string };

const PLAIN = /^\d+(\.\d+)?$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

export function parseAmount(input: string, decimals: number): AmountParse {
  const t = input.trim();
  if (!PLAIN.test(t) && !GROUPED.test(t)) return { ok: false, reason: `"${t}" is not a plain number.` };
  const clean = t.replace(/,/g, "");
  const [whole, frac = ""] = clean.split(".");
  if (frac.length > decimals) return { ok: false, reason: `This token has ${decimals} decimals; "${t}" has ${frac.length}.` };
  const raw = BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (raw === 0n) return { ok: false, reason: "The amount is zero." };
  if (raw >= 1n << 255n) return { ok: false, reason: "The amount is too large." };
  return { ok: true, raw, text: clean };
}

/** Integer token units -> a decimal string without trailing zeros. */
export function formatUnits(raw: bigint, decimals: number, maxFrac = decimals): string {
  const neg = raw < 0n;
  const v = neg ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  let frac = (v % base).toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  if (decimals === 0) frac = "";
  const w = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${w}${frac ? `.${frac}` : ""}`;
}
