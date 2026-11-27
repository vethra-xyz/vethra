// Checks behind scripts/verify-deployment.mjs, free of I/O so they can be tested with a fake chain.
//
// How it decides that an address runs this repository's VethraIntentSender:
//   - The contract has no constructor arguments and two immutables: _CHAIN_ID (the chain id at deployment) and _DOMAIN (its
//     EIP-712 domain separator for name "VethraIntentSender", version "1", that chain id and its own address). Both are
//     computed here from the address being checked, never read from the contract.
//   - Runtime code is compared byte for byte with src/lib/contracts/artifacts.json after writing those two values into the
//     immutables' byte ranges (`npm run contracts:artifacts -- --check` proves the file is a fresh forge build).
//   - domainSeparator() must answer the same value (what wallets sign against).
//   - The creation transaction is required (no tx => FAIL, never MATCH). It must have succeeded, created exactly the address
//     checked, have no recipient, and carry exactly this build's creation code (no arguments).
// Every check fails closed: an RPC error, an empty or malformed answer is a FAIL, never a skip.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { keccak256, encodeAbiParameters, toHex } = require("viem");

export const CHAIN_ID = 4663;
export const NAME = "VethraIntentSender";
export const VERSION = "1";
const SEL_DOMAIN = "0xf698da25"; // domainSeparator()

const isAddr = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v) => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
const isTx = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** EIP-712 domain separator of VethraIntentSender at `address` on `chainId`. */
export function domainOf(address, chainId = CHAIN_ID) {
  const typeHash = keccak256(toHex("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"));
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }],
      [typeHash, keccak256(toHex(NAME)), keccak256(toHex(VERSION)), BigInt(chainId), address],
    ),
  );
}

/** This build's runtime with both immutables written in (hex, with 0x), or null when the artifact does not have them. */
export function expectedRuntime(ART, address, chainId = CHAIN_ID) {
  const a = ART[NAME];
  if (!a || !isAddr(address)) return null;
  const imm = a.immutables;
  const names = new Set(imm.map((i) => i.name));
  if (names.size !== 2 || !names.has("_DOMAIN") || !names.has("_CHAIN_ID") || imm.some((i) => i.length !== 32)) return null;
  let hex = a.runtime.slice(2);
  const domain = domainOf(address, chainId).slice(2);
  const cid = BigInt(chainId).toString(16).padStart(64, "0");
  for (const i of imm) hex = hex.slice(0, i.start * 2) + (i.name === "_DOMAIN" ? domain : cid) + hex.slice((i.start + i.length) * 2);
  return `0x${hex}`;
}

/** input: { sender, senderTx, rpc, ART }. Returns { ok, lines }. */
export async function verifyDeployment({ sender, senderTx, rpc, ART }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });

  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Robinhood Chain)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(sender)) {
    fail("give --sender <address>");
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [sender, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${sender}`);
    if (String(c).toLowerCase() === expectedRuntime(ART, sender)) ok(`${NAME} at ${sender}: runtime matches this build (domain and chain id computed for this address)`);
    else fail(`${NAME} at ${sender}: runtime differs from this build`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  try {
    const d = await rpc("eth_call", [{ to: sender, data: SEL_DOMAIN }, "latest"]);
    if (same(d, domainOf(sender))) ok(`domainSeparator() is the EIP-712 domain wallets sign for (name ${NAME}, version ${VERSION}, chain ${CHAIN_ID})`);
    else fail("domainSeparator() differs from the expected EIP-712 domain");
  } catch (e) {
    fail(`domainSeparator() unreadable: ${e.message}`);
  }
  if (!isTx(senderTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [senderTx]), rpc("eth_getTransactionReceipt", [senderTx])]);
    const want = ART[NAME].creation.toLowerCase();
    if (!t || !rc) fail(`${NAME}: creation tx ${senderTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, sender)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${sender}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (String(t.input).toLowerCase() === want) ok(`${NAME}: creation input is exactly this build's creation code (no constructor arguments)`);
    else fail(`${NAME}: creation input differs from this build`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
