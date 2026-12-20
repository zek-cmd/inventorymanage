import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";

/**
 * InventoryController@update - including the PHP model's follow-through: when
 * the item is renamed, requisition line items and return records are renamed
 * to match, all in one transaction.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const id = Number(form.id);
  const item = (form.item ?? "").trim();
  const quantity = normalizeQuantity(form.quantity);

  if (item === "") return jsonFail("Item name is required.");
  if (quantity === null) {
    return jsonFail("Quantity must be a whole number of 0 or more.");
  }

  const existing = await prisma.inventory.findUnique({ where: { id } });
  if (!existing) return jsonFail("Inventory item not found.");

  const dateAdded = parseDate(form.date_added);
  const isConsumable = form.is_consumable === "1" || form.is_consumable === "true";
  const category = form.category ?? "";

  await prisma.$transaction(async (tx) => {
    await tx.inventory.update({
      where: { id },
      data: { item, quantity, dateAdded, isConsumable, category },
    });

    if (existing.item !== item) {
      await tx.requisitionItem.updateMany({
        where: { item: existing.item },
        data: { item },
      });
      await tx.return.updateMany({
        where: { item: existing.item },
        data: { item },
      });
    }
  });

  return jsonOk();
}

function normalizeQuantity(value: string | undefined): number | null {
  if (value === undefined || value === "" || !isFinite(Number(value))) return null;
  const quantity = Number(value);
  if (!Number.isInteger(quantity) || quantity < 0) return null;
  return quantity;
}

function parseDate(value: string | undefined) {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return isNaN(parsed.getTime()) ? null : parsed;
}
