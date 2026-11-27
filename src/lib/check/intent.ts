import { encodeFunctionData, hashTypedData, keccak256, toHex, type Abi } from "viem";

/*
 * The EIP-712 intent VethraIntentSender checks (contracts/src/VethraIntentMath.sol): the same field names, order and types.
 * textHash = keccak256 of the request words exactly as typed (UTF-8), so a receipt can be matched to them later.
 */

export type Intent = { owner: string; token: string; to: string; amount: bigint; nonce: bigint; deadline: bigint; textHash: `0x${string}` };

export const INTENT_TYPES = {
  Intent: [
    { name: "owner", type: "address" },
    { name: "token", type: "address" },
    { name: "to", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "textHash", type: "bytes32" },
  ],
} as const;

export const domainFor = (chainId: number, verifyingContract: string) => ({ name: "VethraIntentSender", version: "1", chainId, verifyingContract: verifyingContract as `0x${string}` });

export const textHashOf = (text: string) => keccak256(toHex(text));

/** The JSON a wallet receives for eth_signTypedData_v4 (numbers as decimal strings). */
export function typedDataJson(i: Intent, chainId: number, sender: string) {
  return {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      ...INTENT_TYPES,
    },
    domain: domainFor(chainId, sender),
    primaryType: "Intent",
    message: { owner: i.owner, token: i.token, to: i.to, amount: i.amount.toString(), nonce: i.nonce.toString(), deadline: i.deadline.toString(), textHash: i.textHash },
  };
}

export function intentDigest(i: Intent, chainId: number, sender: string) {
  return hashTypedData({
    domain: domainFor(chainId, sender),
    types: INTENT_TYPES,
    primaryType: "Intent",
    message: { owner: i.owner as `0x${string}`, token: i.token as `0x${string}`, to: i.to as `0x${string}`, amount: i.amount, nonce: i.nonce, deadline: i.deadline, textHash: i.textHash },
  });
}

const tuple = (i: Intent) => ({ owner: i.owner as `0x${string}`, token: i.token as `0x${string}`, to: i.to as `0x${string}`, amount: i.amount, nonce: i.nonce, deadline: i.deadline, textHash: i.textHash });

export const encodeExecute = (abi: Abi, i: Intent, sig: string) => encodeFunctionData({ abi, functionName: "execute", args: [tuple(i), sig as `0x${string}`] });
export const encodeCheckUnsigned = (abi: Abi, i: Intent) => encodeFunctionData({ abi, functionName: "checkUnsigned", args: [tuple(i)] });

/** A random nonce in [1, 2^48): unordered nonces, so two tabs never collide in practice and order does not matter. */
export function randomNonce(): bigint {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  return n === 0n ? 1n : n;
}
