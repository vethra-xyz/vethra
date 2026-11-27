import { getAddress } from "viem";

/*
 * Address checks that need no chain: shape, EIP-55 checksum, and lookalikes (an address that shares its visible start and
 * end with one the person used before but differs inside, the shape address-poisoning attacks rely on).
 */

export const ADDRESS_RE = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;
export const isAddr = (v: string) => /^0x[0-9a-fA-F]{40}$/.test(v);

export type ChecksumState = "valid" | "invalid" | "no-checksum";

/** "valid": mixed case and correct. "invalid": mixed case and wrong (a typo or an edit). "no-checksum": all one case. */
export function checksumState(typed: string): ChecksumState {
  const body = typed.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return "no-checksum";
  try {
    return getAddress(typed) === typed ? "valid" : "invalid";
  } catch {
    return "invalid";
  }
}

export const ZERO = "0x0000000000000000000000000000000000000000";
const BURN = new Set([ZERO, "0x000000000000000000000000000000000000dead"]);
export const isBurn = (a: string) => BURN.has(a.toLowerCase());

/**
 * Addresses from `known` that look like `target` (same first 4 and last 4 hex characters, different address). Those are the
 * characters wallets and explorers show; a match means the two are easy to confuse.
 */
export function lookalikes(target: string, known: string[]): string[] {
  const t = target.toLowerCase();
  const head = t.slice(2, 6);
  const tail = t.slice(-4);
  const out = new Set<string>();
  for (const k of known) {
    const a = k.toLowerCase();
    if (!isAddr(a) || a === t) continue;
    if (a.slice(2, 6) === head && a.slice(-4) === tail) out.add(a);
  }
  return [...out];
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
