import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { shapeRequisitionItem } from "@/lib/shape";

/** RequisitionController@items - the line items of one requisition. */
export async function GET(req: Request) {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const id = Number(new URL(req.url).searchParams.get("id") ?? 0);
  const rows = await prisma.requisitionItem.findMany({
    where: { requisitionId: id },
  });

  return jsonData(rows.map(shapeRequisitionItem));
}
