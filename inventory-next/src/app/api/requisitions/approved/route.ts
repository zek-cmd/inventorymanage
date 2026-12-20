import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { shapeRequisition, shapeRequisitionItem } from "@/lib/shape";

/**
 * RequisitionController@approved - Requisition::getApproved():
 * only approved requisitions that still have returnable items.
 */
export async function GET() {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const rows = await prisma.requisition.findMany({
    where: { status: "approved", items: { some: { isConsumable: false } } },
    orderBy: { id: "desc" },
    include: { items: true },
  });

  const data = rows.map((row) => ({
    ...shapeRequisition(row),
    // The PHP model only kept the non-consumable items for this list.
    items: row.items.filter((item) => !item.isConsumable).map(shapeRequisitionItem),
  }));

  return jsonData(data);
}
