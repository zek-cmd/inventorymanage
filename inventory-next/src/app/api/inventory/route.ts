import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { shapeInventory } from "@/lib/shape";

/** InventoryController@index - every item, newest id first (Model::all). */
export async function GET() {
  const denied = await guard(false, true)();
  if (denied) return denied;

  const rows = await prisma.inventory.findMany({ orderBy: { id: "desc" } });
  return jsonData(rows.map(shapeInventory));
}
