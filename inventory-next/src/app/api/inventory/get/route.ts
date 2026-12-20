import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { shapeInventory } from "@/lib/shape";

/** InventoryController@get - one item by id. */
export async function GET(req: Request) {
  const denied = await guard(false, true)();
  if (denied) return denied;

  const id = Number(new URL(req.url).searchParams.get("id") ?? 0);
  const row = await prisma.inventory.findUnique({ where: { id } });
  if (!row) return jsonData(null);

  return jsonData(shapeInventory(row));
}
