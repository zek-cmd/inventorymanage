import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";
import { recomputeStatus } from "@/lib/requisitions";
import { getSessionUser } from "@/lib/auth";
import { RequisitionStatus } from "@prisma/client";

/**
 * RequisitionController@status - approve or reject, then deduct the approved
 * quantities from the inventory, exactly like deductInventory() did.
 * approved_by records the name of the admin who acted.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const session = await getSessionUser();
  const id = Number(form.id);
  const status = form.status ?? "";

  // `requisitions.status` is a MySQL enum, so only these values are accepted.
  if (!["pending", "approved", "rejected", "returned", "lost"].includes(status)) {
    return jsonFail("Invalid status.");
  }

  const requisition = await prisma.requisition.findUnique({
    where: { id },
    include: { items: true },
  });
  if (!requisition) return jsonFail("Requisition not found.", 404);

  await prisma.requisition.update({
    where: { id },
    data: {
      status: status as RequisitionStatus,
      approvedBy: session?.name ?? requisition.approvedBy,
    },
  });

  if (status === "approved") {
    await prisma.$transaction(async (tx) => {
      for (const item of requisition.items) {
        const inventoryItem = await tx.inventory.findFirst({
          where: { item: item.item },
        });
        if (!inventoryItem) continue;
        await tx.inventory.update({
          where: { id: inventoryItem.id },
          data: { quantity: inventoryItem.quantity - item.quantity },
        });
      }
    });
  }

  return jsonOk();
}
