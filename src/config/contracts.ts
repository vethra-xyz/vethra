import { isAddress } from "@/config/brand";

/*
 * Vethra's own contract on Robinhood Chain (chain 4663). NOT deployed yet: the owner deploys it from /deploy (localhost only),
 * then pastes the three values below and runs `npm run verify-deployment -- --sender <address> --sender-tx <tx>` (MATCH).
 *   sender  VethraIntentSender (+ internal library VethraIntentMath, inlined): runs an ERC-20 transfer only when it matches an
 *           EIP-712 intent the owner signed (token, recipient, amount, nonce, deadline, request-text hash), under the owner's own
 *           daily caps, optional recipient allowlist and pause. Moves tokens owner -> recipient with transferFrom; never holds
 *           a balance. No admin, no fee, no upgrade.
 * Until then the check desk works fully (check card, direct transfer from the wallet, receipt); only the "signed intent" route
 * and the /limits page wait for the address.
 */
const DEPLOYED = {
  sender: "TBA",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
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
