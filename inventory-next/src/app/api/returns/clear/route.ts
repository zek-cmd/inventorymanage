import { prisma } from "@/lib/prisma";
import { guard, jsonOk } from "@/lib/api";

/** ReturnController@clear - ReturnModel::clearAll(). */
export async function POST() {
  const denied = await guard(true)();
  if (denied) return denied;

  await prisma.return.deleteMany();
  return jsonOk();
}
