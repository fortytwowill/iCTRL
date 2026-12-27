import { and, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../db/index.js";
import { items } from "../db/schema.js";
import { ConflictError } from "./errors.js";

/** How many item codes the refusal names: enough to recognise what is in the way. */
const NAMED_ITEMS = 5;

/**
 * Refuses to delete a category, location or vendor that items still use. The database
 * would not: it clears `location_id` and `vendor_id`, and `category` is plain text.
 */
export async function refuseWhileInUse(
  tx: Tx,
  organizationId: string,
  { uses, what, advice }: { uses: SQL; what: string; advice: string },
): Promise<void> {
  // One more than named, which is how "more than" is known without a count.
  const blocking = await tx
    .select({ itemCode: items.itemCode })
    .from(items)
    .where(and(eq(items.organizationId, organizationId), uses))
    .limit(NAMED_ITEMS + 1);
  if (blocking.length === 0) return;

  const more = blocking.length > NAMED_ITEMS;
  const codes = blocking.slice(0, NAMED_ITEMS).map((row) => row.itemCode);
  const scale = more
    ? `more than ${NAMED_ITEMS} items`
    : `${blocking.length} item${blocking.length === 1 ? "" : "s"}`;
  throw new ConflictError(
    `This ${what} is still assigned to ${scale} (${codes.join(", ")}${more ? ", …" : ""}). ${advice}`,
  );
}
