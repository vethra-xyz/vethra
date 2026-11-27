import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { domainOf, expectedRuntime, verifyDeployment } from "./verify-lib.mjs";

const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const SENDER = A(0x5e4d);
const TX1 = `0x${"ab".repeat(32)}`;
const R = ART.VethraIntentSender;

function chain(over = {}) {
  const codes = { [SENDER]: expectedRuntime(ART, SENDER), ...over.codes };
  const txs = { [TX1]: { input: over.input ?? R.creation, to: over.to ?? null, created: over.created ?? SENDER, status: over.status ?? "0x1" } };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return over.domain ?? domainOf(SENDER);
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ sender: SENDER, senderTx: TX1, rpc: chain(over), ART, ...args });

test("the sender has exactly the two immutables _DOMAIN and _CHAIN_ID", () => {
  assert.deepEqual([...new Set(R.immutables.map((i) => i.name))].sort(), ["_CHAIN_ID", "_DOMAIN"]);
  assert.ok(expectedRuntime(ART, SENDER).startsWith("0x"));
});

test("a true deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
});

test("wrong chain, wrong code, code built for another address, wrong domain or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1" })).ok, false);
  assert.equal((await run({ codes: { [SENDER]: "0x6000" } })).ok, false);
  assert.equal((await run({ codes: { [SENDER]: expectedRuntime(ART, A(9)) } })).ok, false);
  assert.equal((await run({ domain: domainOf(A(9)) })).ok, false);
  assert.equal((await run({}, { senderTx: undefined })).ok, false);
});

test("a creation tx that failed, created another address, had a recipient or other input fails", async () => {
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ created: A(7) })).ok, false);
  assert.equal((await run({ to: A(7) })).ok, false);
  assert.equal((await run({ input: R.creation + "00" })).ok, false);
});

test("an RPC that throws is a FAIL, never a skip", async () => {
  const r = await verifyDeployment({ sender: SENDER, senderTx: TX1, rpc: async () => { throw new Error("down"); }, ART });
  assert.equal(r.ok, false);
});
