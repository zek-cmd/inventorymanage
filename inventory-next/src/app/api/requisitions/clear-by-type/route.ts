import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";

/**
 * RequisitionController@clearByType - Requisition::clearReturned() and
 * ::clearConsumed(), with the same "what counts as cleared" rules.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const type = form.type ?? "";

  if (type === "returned") {
    await clearReturned();
    return jsonOk();
  }

  if (type === "consumed") {
    await clearConsumed();
    return jsonOk();
  }

  return jsonFail("Invalid type");
}

/** Status 'returned', nothing still out, and at least one quantity came back. */
async function clearReturned() {
  const rows = await prisma.requisition.findMany({
    where: { status: "returned" },
    include: { items: true },
  });

  const ids = rows
    .filter((row) => {
      const outstanding = row.items.filter(
        (item) =>
          !item.isConsumable &&
          item.returnedQuantity + item.quantityLost < item.quantity
      ).length;
      const returned = row.items.reduce((sum, item) => sum + item.returnedQuantity, 0);
      return outstanding === 0 && returned > 0;
    })
    .map((row) => row.id);

  if (ids.length === 0) return;
  await prisma.requisition.deleteMany({ where: { id: { in: ids } } });
}

/** No returnable items at all, and nothing returned or lost. */
async function clearConsumed() {
  const rows = await prisma.requisition.findMany({ include: { items: true } });

  const ids = rows
    .filter((row) => {
      const returnable = row.items.filter((item) => !item.isConsumable).length;
      const returned = row.items.reduce((sum, item) => sum + item.returnedQuantity, 0);
      const lost = row.items.reduce((sum, item) => sum + item.quantityLost, 0);
      return returnable === 0 && returned === 0 && lost === 0;
    })
    .map((row) => row.id);

  if (ids.length === 0) return;
  await prisma.requisition.deleteMany({ where: { id: { in: ids } } });
}
