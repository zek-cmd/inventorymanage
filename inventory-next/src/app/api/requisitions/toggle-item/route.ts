import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";
import { recomputeStatus } from "@/lib/requisitions";

/**
 * RequisitionController@toggleItem - Requisition::toggleItemConsumable():
 * flip an item between returnable and consumable, then bring the requisition
 * status back in line with the new item states.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const itemId = Number(form.item_id ?? 0);
  const isConsumable = form.is_consumable == "1";

  const item = await prisma.requisitionItem.findUnique({ where: { id: itemId } });
  if (!item) return jsonFail("Item not found", 404);

  if (item.isConsumable !== isConsumable) {
    await prisma.requisitionItem.update({
      where: { id: itemId },
      data: { isConsumable },
    });
    await recomputeStatus(prisma, item.requisitionId);
  }

  return jsonOk();
}
