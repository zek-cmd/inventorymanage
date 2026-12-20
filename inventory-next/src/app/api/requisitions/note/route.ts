import { prisma } from "@/lib/prisma";
import { guard, jsonFail, jsonOk, readForm } from "@/lib/api";

/**
 * RequisitionController@updateNote - notes may be up to 2,000 characters;
 * an empty note is stored as NULL, the way the PHP model did.
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const requisitionId = Number(form.requisition_id);
  const note = (form.note ?? "").trim();

  if (!requisitionId || note.length > 2000) {
    return jsonFail(
      "Invalid requisition note. Notes may contain up to 2,000 characters.",
      422
    );
  }

  const existing = await prisma.requisition.findUnique({ where: { id: requisitionId } });
  if (!existing) return jsonFail("Requisition not found.", 404);

  await prisma.requisition.update({
    where: { id: requisitionId },
    data: { note: note === "" ? null : note },
  });

  return jsonOk();
}
