import { prisma } from "@/lib/prisma";
import { guard, jsonData, readForm } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

/** UserController@delete - an admin can never delete their own account. */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const id = Number(form.id);
  const session = await getSessionUser();

  if (session && id === session.userId) {
    return jsonData({ success: false, message: "Cannot delete your own account" });
  }

  await prisma.user.delete({ where: { id } });
  return jsonData({ success: true });
}
