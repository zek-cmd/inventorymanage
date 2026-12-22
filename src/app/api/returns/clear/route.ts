import { prisma } from "@/lib/prisma";
import { guard, jsonOk } from "@/lib/api";

/** Delete every return record. */
export async function POST() {
  const denied = await guard(true)();
  if (denied) return denied;

  await prisma.return.deleteMany();
  return jsonOk();
}
