import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRequest } from "./parse";
import { formatUnits, parseAmount } from "./amount";
import { checksumState, lookalikes } from "./address";
import { buildTransferCard, type TransferFacts } from "./card";
import { bySymbol, byAddress } from "./tokens";

const BOB = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"; // EIP-55 test vector (valid checksum)
const bobLow = BOB.toLowerCase();
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";

test("transfer: amount, symbol, recipient", () => {
  const p = parseRequest(`send 25 USDG to ${BOB}`);
  assert.ok(p.ok);
  if (p.ok && p.draft.action === "transfer") {
    assert.equal(p.draft.amountText, "25");
    assert.equal(p.draft.symbol, "USDG");
    assert.deepEqual(p.draft.token, { kind: "erc20", address: USDG });
    assert.equal(p.draft.to, bobLow);
    assert.equal(p.draft.toTyped, BOB);
  } else assert.fail("not a transfer");
});

test("transfer: lower-case symbols, other verbs and word orders", () => {
  for (const t of [`transfer 0.5 eth to ${BOB}`, `pay ${BOB} 0.5 ETH`, `please send 0.5 eth to ${BOB} now`]) {
    const p = parseRequest(t);
    assert.ok(p.ok, t);
    if (p.ok && p.draft.action === "transfer") {
      assert.equal(p.draft.amountText, "0.5");
      assert.equal(p.draft.token.kind, "native");
    }
  }
});

test("transfer by token address", () => {
  const tok = "0x1111111111111111111111111111111111111111";
  const p = parseRequest(`send 3 ${tok} to ${BOB}`);
  assert.ok(p.ok);
  if (p.ok && p.draft.action === "transfer") {
    assert.deepEqual(p.draft.token, { kind: "erc20", address: tok });
    assert.equal(p.draft.to, bobLow);
  }
});

test("stock tickers need capitals or $; they resolve to the vetted address only", () => {
  const p = parseRequest(`send 2 AAPL to ${BOB}`);
  assert.ok(p.ok);
  if (p.ok && p.draft.action === "transfer") assert.deepEqual(p.draft.token, { kind: "erc20", address: "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9" });
  const q = parseRequest(`send 2 $tsla to ${BOB}`);
  assert.ok(q.ok);
  assert.equal(bySymbol("aapl")?.symbol, "AAPL");
  assert.equal(byAddress(USDG)?.symbol, "USDG");
});

test("thousands separators and decimals", () => {
  const p = parseRequest(`send 1,250.5 USDG to ${BOB}`);
  assert.ok(p.ok && p.draft.action === "transfer" && p.draft.amountText === "1250.5");
});

test("questions instead of guesses", () => {
  const cases: [string, RegExp][] = [
    [`send USDG to ${BOB}`, /How much/],
    ["send 25 USDG", /Who receives/],
    [`send 25 to ${BOB}`, /Which token/],
    [`send all my USDG to ${BOB}`, /exact amount/],
    [`send 25 FOOBAR to ${BOB}`, /not a token Vethra knows/],
    [`send 25 USDG and 3 ETH to ${BOB}`, /one token at a time|more than one number/],
    ["send 25 USDG to alice.eth", /Names are not resolved/],
    [`send 25 USDG to ${BOB.slice(0, 40)}`, /exactly 40/],
    ["hello there", /did not find an action/],
    ["", /What would you like/],
  ];
  for (const [t, re] of cases) {
    const p = parseRequest(t);
    assert.equal(p.ok, false, t);
    if (!p.ok) assert.match(p.questions.join(" "), re, t);
  }
});

test("swaps, approvals and bridges are recognised as not in this version", () => {
  const a = parseRequest("swap 1 ETH for USDG");
  assert.ok(!a.ok && a.unsupported === "swap");
  const b = parseRequest(`approve ${BOB} to spend my USDG`);
  assert.ok(!b.ok && b.unsupported === "approval");
  const c = parseRequest("bridge 1 eth");
  assert.ok(!c.ok && c.unsupported === "bridge");
});

test("balance requests", () => {
  const a = parseRequest("check my USDG balance");
  assert.ok(a.ok && a.draft.action === "balance" && a.draft.symbol === "USDG" && a.draft.who === null);
  const b = parseRequest(`how much ETH does ${BOB} hold`);
  assert.ok(b.ok && b.draft.action === "balance" && b.draft.who === BOB);
  const c = parseRequest("balance");
  assert.ok(c.ok && c.draft.action === "balance" && c.draft.token === null);
});

test("amounts: exact integer units, no floats", () => {
  const a = parseAmount("0.1", 18);
  assert.ok(a.ok && a.raw === 100000000000000000n);
  const b = parseAmount("1,000,000.25", 6);
  assert.ok(b.ok && b.raw === 1000000250000n);
  assert.equal(parseAmount("0.1234567", 6).ok, false);
  assert.equal(parseAmount("0", 6).ok, false);
  assert.equal(parseAmount("1,00", 6).ok, false);
  assert.equal(parseAmount("1e5", 6).ok, false);
  assert.equal(formatUnits(1234500000n, 6), "1,234.5");
  assert.equal(formatUnits(-5n, 2), "-0.05");
});

test("checksum and lookalikes", () => {
  assert.equal(checksumState(BOB), "valid");
  assert.equal(checksumState(bobLow), "no-checksum");
  assert.equal(checksumState(BOB.replace("aAeb", "aaeb")), "invalid");
  const fake = bobLow.slice(0, 6) + "0".repeat(32) + bobLow.slice(-4);
  assert.deepEqual(lookalikes(fake, [bobLow, USDG]), [bobLow]);
  assert.deepEqual(lookalikes(bobLow, [bobLow]), []);
});

const base = (over: Partial<TransferFacts> = {}): TransferFacts => ({
  chainId: 4663,
  block: 100,
  blockTime: 1_800_000_000,
  gasPrice: 20_000_000n,
  ethUsd: 3000,
  from: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
  fromEth: 10n ** 18n,
  fromIsContract: false,
  to: bobLow,
  toTyped: BOB,
  toIsContract: false,
  toCodeSize: 0,
  toNonce: 5,
  toEth: 10n ** 15n,
  toLabel: null,
  token: { kind: "erc20", address: USDG, symbol: "USDG", name: "Global Dollar", decimals: 6, hasCode: true, officialStock: false, stockCodeUnvetted: false, copiesSymbolOf: null, claimsRobinhood: false },
  amount: 25_000_000n,
  fromBalance: 100_000_000n,
  sim: { method: "probe", ok: true, revert: null, gas: 50_000n, fromDelta: -25_000_000n, toDelta: 25_000_000n },
  known: [],
  seenRecipient: true,
  ...over,
});
const codes = (c: ReturnType<typeof buildTransferCard>) => c.warnings.map((w) => w.code);

test("a clean transfer: nothing found, measured balance changes, fee in dollars", () => {
  const c = buildTransferCard(base());
  assert.equal(c.verdict, "nothing-found");
  assert.deepEqual(codes(c), []);
  assert.equal(c.balanceChanges[0].delta, "-25");
  assert.equal(c.balanceChanges[1].delta, "+25");
  assert.equal(c.fee.eth, "0.000001");
  assert.ok(Math.abs((c.fee.usd ?? 0) - 0.003) < 1e-9);
  assert.equal(c.token.identity, "USDG at its proven address");
});

test("blocking findings", () => {
  assert.ok(codes(buildTransferCard(base({ amount: 200_000_000n }))).includes("over-balance"));
  assert.ok(codes(buildTransferCard(base({ to: USDG, toTyped: USDG, toIsContract: true, toCodeSize: 900 }))).includes("to-token"));
  assert.ok(codes(buildTransferCard(base({ to: "0x000000000000000000000000000000000000dead", toTyped: "0x000000000000000000000000000000000000dEaD" }))).includes("burn"));
  assert.ok(codes(buildTransferCard(base({ toTyped: BOB.replace("aAeb", "aaeb") }))).includes("bad-checksum"));
  assert.ok(codes(buildTransferCard(base({ sim: { method: "probe", ok: false, revert: "blocked", gas: null, fromDelta: null, toDelta: null } }))).includes("sim-failed"));
  assert.ok(codes(buildTransferCard(base({ fromEth: 1n }))).includes("no-gas"));
  assert.ok(codes(buildTransferCard(base({ chainId: 1 }))).includes("wrong-chain"));
  const fake = bobLow.slice(0, 6) + "1".repeat(32) + bobLow.slice(-4);
  const look = buildTransferCard(base({ known: [fake] }));
  assert.ok(codes(look).includes("lookalike"));
  assert.equal(look.verdict, "do-not-sign");
});

test("warnings: contract recipient, new recipient, fee on transfer, unproven stock code, copied symbol", () => {
  assert.ok(codes(buildTransferCard(base({ toIsContract: true, toCodeSize: 1200 }))).includes("to-contract"));
  const fresh = buildTransferCard(base({ toNonce: 0, toEth: 0n, seenRecipient: false }));
  assert.ok(codes(fresh).includes("new-recipient"));
  assert.equal(fresh.verdict, "read-warnings");
  assert.ok(codes(buildTransferCard(base({ sim: { method: "probe", ok: true, revert: null, gas: 60_000n, fromDelta: -25_000_000n, toDelta: 24_750_000n } }))).includes("received-differs"));
  const tok = { ...base().token, address: "0x2222222222222222222222222222222222222222", symbol: "AAPL", stockCodeUnvetted: true, copiesSymbolOf: "AAPL", claimsRobinhood: true };
  const c = codes(buildTransferCard(base({ token: tok })));
  for (const k of ["stock-code-unvetted", "symbol-copy", "name-claims-robinhood"]) assert.ok(c.includes(k), k);
});

test("notes do not change the verdict", () => {
  const stock = buildTransferCard(base({ token: { ...base().token, symbol: "AAPL", officialStock: true }, seenRecipient: false }));
  assert.deepEqual(codes(stock).sort(), ["first-time", "stock-token"]);
  assert.equal(stock.verdict, "nothing-found");
  const unmeasured = buildTransferCard(base({ sim: { method: "call", ok: true, revert: null, gas: 50_000n, fromDelta: null, toDelta: null } }));
  assert.ok(codes(unmeasured).includes("not-measured"));
  assert.equal(unmeasured.balanceChanges[1].measured, false);
});

test("native ETH: amount plus gas must fit in the balance", () => {
  const eth = { kind: "native" as const, address: null, symbol: "ETH", name: "Ether", decimals: 18, hasCode: true, officialStock: false, stockCodeUnvetted: false, copiesSymbolOf: null, claimsRobinhood: false };
  const c = buildTransferCard(base({ token: eth, amount: 10n ** 18n, fromBalance: 10n ** 18n, fromEth: 10n ** 18n, sim: { method: "estimate", ok: true, revert: null, gas: 21_000n, fromDelta: null, toDelta: null } }));
  assert.ok(codes(c).includes("no-gas"));
});

import { encodeAbiParameters, keccak256 as k256, toHex as th, concat } from "viem";
import { intentDigest, textHashOf, typedDataJson } from "./intent";
import { REASONS, reasonsOf } from "./bits";

test("intent digest equals the contract's EIP-712 formula", () => {
  const sender = "0x00000000000000000000000000000000000a11ce";
  const i = { owner: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266", token: USDG, to: bobLow, amount: 25_000_000n, nonce: 7n, deadline: 1_800_000_000n, textHash: textHashOf("send 25 USDG") };
  const typeHash = k256(th("Intent(address owner,address token,address to,uint256 amount,uint256 nonce,uint256 deadline,bytes32 textHash)"));
  const struct = k256(encodeAbiParameters([{ type: "bytes32" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [typeHash, i.owner as `0x${string}`, i.token as `0x${string}`, i.to as `0x${string}`, i.amount, i.nonce, i.deadline, i.textHash]));
  const domType = k256(th("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"));
  const domain = k256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }], [domType, k256(th("VethraIntentSender")), k256(th("1")), 4663n, sender]));
  assert.equal(intentDigest(i, 4663, sender), k256(concat(["0x1901", domain, struct])));
  assert.equal(typedDataJson(i, 4663, sender).message.amount, "25000000");
});

test("reason bits are the contract's twelve, in order", () => {
  assert.deepEqual(REASONS.map((r) => r.bit), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(reasonsOf((1n << 7n) | (1n << 8n)).map((r) => r.key), ["OVER_DAILY_CAP", "PAUSED"]);
});
