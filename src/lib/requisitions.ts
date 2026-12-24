import { prisma } from "@/lib/prisma";

/**
 * Status rules, kept in one helper module so every endpoint that changes a
 * requisition applies the same rules:
 *
 *   - returnable items still out  -> 'approved', date_returned cleared
 *   - anything lost               -> 'lost',     date_returned = today
 *   - only returns, nothing lost  -> 'returned', date_returned = today
 *   - all consumable, no returns  -> 'returned', date_returned stays empty
 *
 * `requisitions.is_consumed` is written here too, in the same update that sets
 * the status, so the flag is stored in MySQL instead of being guessed by the
 * API on every request. A requisition counts as consumed when every line item
 * is consumable and nothing was returned or lost.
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

  const totalReturned = items.reduce((sum, item) => sum + item.returnedQuantity, 0);
  const totalLost = items.reduce((sum, item) => sum + item.quantityLost, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const today = new Date();

  // All items consumable and nothing came back or was lost.
  const isConsumed =
    items.length > 0 &&
    items.every((item) => item.isConsumable) &&
    totalReturned === 0 &&
    totalLost === 0;

  if (outstanding > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "approved", dateReturned: null, isConsumed: false },
    });
    return;
  }

  if (totalLost > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "lost", dateReturned: today, isConsumed: false },
    });
  } else if (totalReturned > 0) {
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "returned", dateReturned: today, isConsumed: false },
    });
  } else if (totalQuantity > 0 && outstanding === 0) {
    // Every item was consumable: nothing came back, so the date stays blank.
    await client.requisition.update({
      where: { id: requisitionId },
      data: { status: "returned", dateReturned: null, isConsumed },
    });
  }
}
