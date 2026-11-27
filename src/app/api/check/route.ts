import { NextResponse } from "next/server";
import { allowPublic, readBody, tooLarge, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { parseRequest, type Draft } from "@/lib/check/parse";
import { runCheck } from "@/lib/server/simulate";
import { isAddr } from "@/lib/check/address";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * POST /api/check — the check desk's one endpoint, also open to any assistant or script.
 * Body: { "text": "send 25 USDG to 0x…", "from": "0x…" }  (or "draft" instead of "text"; optional "known"/"seen" lists of
 * addresses this client used before, for the lookalike and first-time checks). Answer: the parsed draft and either a check
 * card, a balance table, or the questions the parser needs answered. Reads only; nothing is signed or sent. 12 per minute per
 * network.
 */

type Body = { text?: unknown; draft?: unknown; from?: unknown; known?: unknown; seen?: unknown };

const addrList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && isAddr(x)).slice(0, 100) : []);

function validDraft(d: unknown): Draft | null {
  const x = d as Record<string, unknown> | null;
  if (!x || typeof x !== "object") return null;
  const tok = x.token as { kind?: unknown; address?: unknown } | null;
  const tokenOk = tok === null || (tok && (tok.kind === "native" || (tok.kind === "erc20" && typeof tok.address === "string" && isAddr(tok.address))));
  if (x.action === "balance" && (tok === null || tokenOk) && (x.who === null || (typeof x.who === "string" && isAddr(x.who))))
    return { action: "balance", token: (tok as Draft["token"]) ?? null, symbol: typeof x.symbol === "string" ? x.symbol.slice(0, 16) : null, who: (x.who as string) ?? null } as Draft;
  if (x.action === "transfer" && tok && tokenOk && typeof x.amountText === "string" && /^[\d.,]{1,40}$/.test(x.amountText) && typeof x.to === "string" && isAddr(x.to)) {
    const typed = typeof x.toTyped === "string" && x.toTyped.toLowerCase() === x.to.toLowerCase() ? x.toTyped : x.to;
    return { action: "transfer", token: tok.kind === "native" ? { kind: "native" } : { kind: "erc20", address: String(tok.address).toLowerCase() }, symbol: typeof x.symbol === "string" ? x.symbol.slice(0, 16) : null, amountText: x.amountText.replace(/,/g, ""), to: x.to.toLowerCase(), toTyped: typed };
  }
  return null;
}

export async function POST(request: Request) {
  if (!(await allowPublic(getStore(), request, "check", 12, 600))) return tooMany();
  const b = await readBody<Body>(request, 8_000);
  if (!b.ok) return b.tooLarge ? tooLarge() : NextResponse.json({ error: "Send JSON with \"text\" or \"draft\"." }, { status: 400 });
  const body = b.value ?? {};
  const from = typeof body.from === "string" && isAddr(body.from) ? body.from : null;
  let draft: Draft | null = null;
  let notes: string[] = [];
  if (typeof body.text === "string") {
    const p = parseRequest(body.text.slice(0, 500));
    if (!p.ok) return NextResponse.json({ parsed: p, result: { kind: "question", questions: p.questions } }, { headers: { "cache-control": "no-store" } });
    draft = p.draft;
    notes = p.notes;
  } else if (body.draft !== undefined) {
    draft = validDraft(body.draft);
    if (!draft) return NextResponse.json({ error: "draft is not a valid balance or transfer draft." }, { status: 400 });
  } else return NextResponse.json({ error: "Send \"text\" (a request in words) or \"draft\"." }, { status: 400 });
  try {
    const result = await runCheck({ draft, from, known: addrList(body.known), seen: addrList(body.seen) });
    const json = JSON.stringify({ parsed: { ok: true, draft, notes }, result }, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    return new NextResponse(json, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return NextResponse.json({ error: /429|busy/i.test(m) ? "The chain's RPC is busy. Try again in a minute." : "The chain could not be reached. Try again." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
