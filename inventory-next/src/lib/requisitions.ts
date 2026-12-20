import { prisma } from "@/lib/prisma";

/**
 * Requisition::updateStatusBasedOnItems() and ::isConsumed(), moved into one
 * helper module so every endpoint that changes a requisition applies the same
 * rules the PHP model had:
 *
 *   - returnable items still out  -> 'approved', date_returned cleared
 *   - anything lost               -> 'lost',     date_returned = today
 *   - only returns, nothing lost  -> 'returned', date_returned = today
 *   - all consumable, no returns  -> 'returned', date_returned stays empty
 */
export async function recomputeStatus(
  client: typeof prisma,
  requisitionId: number
): Promise<void> {
  const items = await client.requisitionItem.findMany({
    where: { requisitionId },
  });

  const outstanding = items.filter(
    (item) =>
      !item.isConsumable &&
      item.returnedQuantity + item.quantityLost < item.quantity
  ).length;

  if (outstanding > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "approved", dateReturned: null },
    });
    return;
  }

  const totalReturned = items.reduce((sum, item) => sum + item.returnedQuantity, 0);
  const totalLost = items.reduce((sum, item) => sum + item.quantityLost, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const today = new Date();

  if (totalLost > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "lost", dateReturned: today },
    });
  } else if (totalReturned > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "returned", dateReturned: today },
    });
  } else if (totalQuantity > 0 && outstanding === 0) {
    // Every item was consumable: nothing came back, so the date stays blank.
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "returned", dateReturned: null },
    });
  }
}
