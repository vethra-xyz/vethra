import { BRAND } from "@/config/brand";

/* Questions shown on /method and in its FAQ structured data. Plain answers, no promises. */
export const FAQ = [
  {
    q: "What happens to my payment if the creator never delivers?",
    a: "After the delivery deadline anyone can trigger the refund, and the full price is credited back to you. You withdraw it to your wallet.",
  },
  {
    q: "Can I get my money back after the result arrives?",
    a: "Yes, inside the review window: reject it and the full price is credited back to you. The listing's public record counts each rejection. After the review window anyone can release the payment to the creator.",
  },
  {
    q: "Does the creator or the platform hold my funds?",
    a: "The desk contract holds the exact price of each open request until one of its outcomes happens. There is no admin key that can move it, and the contract cannot be upgraded.",
  },
  {
    q: "How much is the fee?",
    a: "Fixed when the contract is deployed, at most 5 %, taken only from released payments. Refunds are always 100 %. The current fee is shown on every listing.",
  },
  {
    q: "Is the summary written by an AI model?",
    a: "No. The first service copies sentences from the sources you give it and picks them with a fixed scoring rule, each with its link. Nothing is rewritten and nothing is checked for truth.",
  },
  {
    q: `Do I need ${BRAND.symbol}?`,
    a: `No. Payments are in USDG and every feature works without ${BRAND.symbol}. Token features are concepts that come only after the service proves useful.`,
  },
  {
    q: "Is this financial advice or a way to earn?",
    a: "No. It is a tool to sell and buy single tasks with clear payment records. Prices are set by creators; nothing here promises income.",
  },
];
