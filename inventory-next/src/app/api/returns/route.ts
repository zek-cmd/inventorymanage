import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";
import { statusLabel, toDateString } from "@/lib/shape";

/**
 * ReturnController@index - ReturnModel::allWithRequestor():
 * each return with its requestor name (the stored snapshot wins, the parent
 * requisition's name is the fallback), request details, and a status.
 */
export async function GET() {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const rows = await prisma.return.findMany({
    orderBy: { createdAt: "desc" },
  });

  const requisitionIds = [
    ...new Set(rows.map((row) => row.requisitionId).filter((id): id is number => id !== null)),
  ];
  const requisitions = await prisma.requisition.findMany({
    where: { id: { in: requisitionIds } },
  });
  const byId = new Map(requisitions.map((row) => [row.id, row]));

  const data = rows.map((row) => {
    const parent = row.requisitionId !== null ? byId.get(row.requisitionId) : undefined;
    return {
      id: row.id,
      requisition_id: row.requisitionId,
      name: row.requestorName ?? parent?.name ?? null,
      item: row.item,
      quantity_returned: row.quantityReturned,
      quantity_lost: row.quantityLost,
      return_date: toDateString(row.returnDate),
      checked_by: row.checkedBy,
      remarks: row.remarks,
      created_at: row.createdAt,
      request_date: toDateString(parent?.date ?? null),
      department: parent?.department ?? null,
      position: parent?.position ?? null,
      requisition_note: parent?.note ?? null,
      requisition_status: parent?.status ?? null,
      approved_by: parent?.approvedBy ?? null,
      requisition_date_returned: toDateString(parent?.dateReturned ?? null),
      status_label: statusLabel(parent?.status ?? (row.quantityLost > 0 ? "lost" : "returned")),
    };
  });

  return jsonData(data);
}
