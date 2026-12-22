import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { shapeInventory } from "@/lib/shape";

/** Every inventory item, newest id first. */
export async function GET() {
  const denied = await guard(false, true)();
  if (denied) return denied;

  const rows = await prisma.inventory.findMany({ orderBy: { id: "desc" } });
  return jsonData(rows.map(shapeInventory));
}
