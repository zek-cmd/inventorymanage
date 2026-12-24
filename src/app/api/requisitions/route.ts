import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import {
  itemSummary,
  shapeRequisition,
  shapeRequisitionItem,
  statusLabel,
  toFlag,
} from "@/lib/shape";

/**
 * Every requisition plus its items, a printable item summary and whether the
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
      // Stored in MySQL and kept in step by recomputeStatus() whenever an
      // item, a return or an approval changes the requisition.
      is_consumed: toFlag(row.isConsumed),
      status_label: statusLabel(row.status),
    };
  });

  return jsonData(data);
}
