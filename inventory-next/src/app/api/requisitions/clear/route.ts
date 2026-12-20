import { prisma } from "@/lib/prisma";
import { guard, jsonOk } from "@/lib/api";

/** RequisitionController@clear - Requisition::clearAll(). */
export async function POST() {
  const denied = await guard(true)();
  if (denied) return denied;

  await prisma.requisition.deleteMany();
  return jsonOk();
}
