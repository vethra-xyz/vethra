import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { readLanded } from "@/lib/server/receipt";
import { bad, fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/receipt?tx=0x… — what a transaction did once it landed (status, fee, ETH value, token transfers, intent receipt). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "receipt", 40, 1200))) return tooMany();
  const tx = new URL(request.url).searchParams.get("tx") ?? "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return bad("Give ?tx=0x… (a 32-byte transaction hash).");
  try {
    const landed = await readLanded(tx.toLowerCase());
    return ok({ ...landed, readAt: Date.now() }, landed.status === "success" || landed.status === "failed" ? 60 : 2);
  } catch (e) {
    return fail(e);
  }
}
