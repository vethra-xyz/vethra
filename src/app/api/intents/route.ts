import { isAddress } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { ownerView } from "@/lib/server/intents";
import { bad, fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/intents?owner=0x… — that owner's limits on VethraIntentSender and its intent receipts from the contract's logs. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "intents", 20, 600))) return tooMany();
  const owner = new URL(request.url).searchParams.get("owner") ?? "";
  if (!isAddress(owner)) return bad("Give ?owner=0x….");
  try {
    return ok({ ...(await ownerView(owner.toLowerCase())), readAt: Date.now() }, 5);
  } catch (e) {
    return fail(e);
  }
}
