import { isAddress } from "@/config/brand";

/*
 * Vethra's own contract on Robinhood Chain (chain 4663). Deployed 27 Nov 2026 by the owner; address, block and creation tx
 * below. Check it yourself: `npm run verify-deployment -- --sender <address> --sender-tx <tx>` prints MATCH.
 *   sender  VethraIntentSender (+ internal library VethraIntentMath, inlined): runs an ERC-20 transfer only when it matches an
 *           EIP-712 intent the owner signed (token, recipient, amount, nonce, deadline, request-text hash), under the owner's own
 *           daily caps, optional recipient allowlist and pause. Moves tokens owner -> recipient with transferFrom; never holds
 *           a balance. No admin, no fee, no upgrade.
 * The check desk also works without it (check card, direct transfer from the wallet, receipt).
 */
const DEPLOYED = {
  sender: "0x252f074ad323b64bbae3fb22f24db8b36325ca36",
  /** Block of the deployment transaction (log scans start here). */
  block: 124236257,
  /** Creation transaction. */
  tx: "0xf57fbf85d7bedc1e356adbbc9ecd89bddbcc12d2550ce8df7b3890496c0f5cb7",
};

/**
 * Local tests only: NEXT_PUBLIC_VETHRA_TEST_CONTRACTS='{"sender":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_VETHRA_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.sender) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const senderLive = () => isAddress(CONTRACTS.sender);
export const CONTRACT_NAME = "VethraIntentSender" as const;
