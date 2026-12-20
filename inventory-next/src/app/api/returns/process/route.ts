import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";
import { recomputeStatus } from "@/lib/requisitions";

/**
 * ReturnController@process - ReturnModel::processReturn(), one call per item:
 * validate the quantities, put the returned stock back, update the line item,
 * write the return record (with the requestor snapshot) and refresh the
 * requisition status. Any failure rolls the whole request back.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const requisitionId = Number(form.requisition_id);
  const returnDate = form.return_date ?? "";
  const checkedBy = (form.checked_by ?? "").trim() || null;
  const remarks = (form.remarks ?? "").trim() || null;

  let items: { id: number; qty_returned: number; qty_lost: number }[] = [];
  try {
    items = JSON.parse(form.items ?? "[]");
  } catch {
    return jsonFail("The items list could not be read.");
  }

  const parsedDate = new Date(`${returnDate}T00:00:00.000Z`);
  if (!requisitionId || isNaN(parsedDate.getTime())) {
    return jsonFail("Please choose a requisition and a return date.");
  }

  try {
    await prisma.$transaction(async (tx) => {
      const requisition = await tx.requisition.findUnique({
        where: { id: requisitionId },
      });
      if (!requisition) {
        throw new Error("The selected requisition or item no longer exists.");
      }

      for (const entry of items) {
        const item = await tx.requisitionItem.findUnique({
          where: { id: Number(entry.id) },
        });
        if (!item || item.requisitionId !== requisitionId) {
          throw new Error("The selected requisition or item no longer exists.");
        }

        const quantityReturned = Number(entry.qty_returned) || 0;
        const quantityLost = Number(entry.qty_lost) || 0;
        const remaining =
          item.quantity - (item.returnedQuantity + item.quantityLost);

        if (quantityReturned < 0 || quantityLost < 0) {
          throw new Error("Quantities cannot be negative!");
        }
        if (quantityReturned === 0 && quantityLost === 0) continue;
        if (quantityReturned + quantityLost > remaining) {
          throw new Error(
            "Return quantity plus lost quantity exceeds remaining borrowed quantity!"
          );
        }

        if (quantityReturned > 0) {
          const inventoryItem = await tx.inventory.findFirst({
            where: { item: item.item },
          });
          if (inventoryItem) {
            await tx.inventory.update({
              where: { id: inventoryItem.id },
              data: { quantity: inventoryItem.quantity + quantityReturned },
            });
          }
        }

        await tx.requisitionItem.update({
          where: { id: item.id },
          data: {
            returnedQuantity: item.returnedQuantity + quantityReturned,
            quantityLost: item.quantityLost + quantityLost,
          },
        });

        await tx.return.create({
          data: {
            requisitionId,
            requestorName: requisition.name,
            item: item.item,
            quantityReturned,
            quantityLost,
            returnDate: parsedDate,
            checkedBy,
            remarks,
          },
        });
      }
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The return could not be saved.";
    return jsonFail(message, 400);
  }

  await recomputeStatus(prisma, requisitionId);
  return jsonOk();
}
