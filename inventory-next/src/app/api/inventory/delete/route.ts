import { prisma } from "@/lib/prisma";
import { guard, jsonOk, readForm } from "@/lib/api";

/** InventoryController@delete */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const id = Number(form.id);

  await prisma.inventory.delete({ where: { id } });
  return jsonOk();
}
