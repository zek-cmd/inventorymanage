import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";
import { recomputeStatus } from "@/lib/requisitions";

/**
 * Creates the requisition and its line items from the JSON the dashboard
 * sends.
 */
export async function POST(req: Request) {
  const denied = await guard(false)();
  if (denied) return denied;

  const form = await readForm(req);
  const name = (form.name ?? "").trim();
  const date = form.date ?? "";
  const department = (form.department ?? "").trim();
  const position = (form.position ?? "").trim();
  const note = (form.note ?? "").trim() || null;

  if (!name || !date || !department || !position) {
    return jsonFail("Please complete the requisition details.");
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (isNaN(parsedDate.getTime())) return jsonFail("Please provide a valid date.");

  let items: { item: string; quantity: number; is_consumable?: number }[] = [];
  try {
    items = JSON.parse(form.items ?? "[]");
  } catch {
    return jsonFail("The items list could not be read.");
  }
  if (!Array.isArray(items) || items.length === 0) {
    return jsonFail("Please add at least one item.");
  }

  const created = await prisma.requisition.create({
    data: {
      name,
      date: parsedDate,
      department,
      position,
      note,
      status: "pending",
      items: {
        create: items.map((item) => ({
          item: String(item.item),
          quantity: Number(item.quantity),
          isConsumable: item.is_consumable == 1,
        })),
      },
    },
  });

  // A requisition that is entirely consumable counts as consumed straight away;
  // recomputeStatus() writes that flag (and keeps the status rules in charge).
  if (items.every((item) => item.is_consumable == 1)) {
    await recomputeStatus(prisma, created.id);
  }

  return jsonOk();
}
