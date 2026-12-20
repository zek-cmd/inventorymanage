import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import {
  itemSummary,
  shapeRequisition,
  shapeRequisitionItem,
  statusLabel,
} from "@/lib/shape";

/**
 * RequisitionController@index - Requisition::allWithItems():
 * every requisition plus its items, a printable item summary and whether the
 * request counts as fully consumed.
 */
export async function GET() {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const rows = await prisma.requisition.findMany({
    orderBy: { id: "desc" },
    include: { items: true },
  });

  const data = rows.map((row) => {
    const items = row.items.map(shapeRequisitionItem);
    return {
      ...shapeRequisition(row),
      items,
      item_summary: itemSummary(items),
      is_consumed: isConsumed(row.items),
      status_label: statusLabel(row.status),
    };
  });

  return jsonData(data);
}

/** Requisition::isConsumed(): all items consumable and nothing returned or lost. */
function isConsumed(items: { isConsumable: boolean; returnedQuantity: number; quantityLost: number }[]) {
  if (items.length === 0) return false;
  const allConsumable = items.every((item) => item.isConsumable);
  const nothingReturned = items.every(
    (item) => item.returnedQuantity === 0 && item.quantityLost === 0
  );
  return allConsumable && nothingReturned;
}
