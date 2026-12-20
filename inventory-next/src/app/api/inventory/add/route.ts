import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";
import { todayUtc } from "@/lib/shape";

/**
 * InventoryController@add
 * Quantity 0 is accepted on purpose: it marks the item as Out of Stock.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const item = (form.item ?? "").trim();
  const quantity = normalizeQuantity(form.quantity);

  if (item === "") return jsonFail("Item name is required.");
  if (quantity === null) {
    return jsonFail("Quantity must be a whole number of 0 or more.");
  }

  await prisma.inventory.create({
    data: {
      item,
      quantity,
      // PHP: $_POST['date_added'] ?: date('Y-m-d')
      dateAdded: parseDate(form.date_added) ?? new Date(`${todayUtc()}T00:00:00.000Z`),
      isConsumable: form.is_consumable === "1" || form.is_consumable === "true",
      category: form.category ?? "",
    },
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
