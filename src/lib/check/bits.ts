/*
 * Reason bits of VethraIntentSender.check / checkUnsigned (constants R_* in contracts/src/VethraIntentMath.sol, same order).
 * The site shows them before the wallet opens; a reverting transaction leaves no log, the view needs none.
 */
export const REASONS = [
  { bit: 0, key: "BAD_SIGNATURE", text: "The signature does not match this intent and owner" },
  { bit: 1, key: "EXPIRED", text: "The intent's deadline has passed" },
  { bit: 2, key: "WINDOW_TOO_LONG", text: "The deadline is more than 7 days away" },
  { bit: 3, key: "NONCE_USED", text: "This nonce was already used or cancelled" },
  { bit: 4, key: "ZERO_AMOUNT", text: "The amount is zero" },
  { bit: 5, key: "BAD_RECIPIENT", text: "The recipient is the zero address, yourself, the contract or the token" },
  { bit: 6, key: "NOT_ALLOWLISTED", text: "Your allowlist is on and this recipient is not on it" },
  { bit: 7, key: "OVER_DAILY_CAP", text: "Your daily cap for this token would be exceeded" },
  { bit: 8, key: "PAUSED", text: "You paused all intents" },
  { bit: 9, key: "TOKEN_NO_CODE", text: "The token address has no code" },
  { bit: 10, key: "LOW_BALANCE", text: "Your balance is lower than the amount" },
  { bit: 11, key: "LOW_ALLOWANCE", text: "The contract's allowance is lower than the amount (approve first)" },
] as const;

export function reasonsOf(word: bigint): { key: string; text: string }[] {
  return REASONS.filter((r) => (word >> BigInt(r.bit)) & 1n).map((r) => ({ key: r.key, text: r.text }));
}
