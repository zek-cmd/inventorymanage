import { prisma } from "@/lib/prisma";
import { guard, jsonData, readForm } from "@/lib/api";
import { hashPassword } from "@/lib/auth";

/**
 * UserController@update - only hashes a new password when one was typed,
 * which is why the edit form says "leave blank to keep".
 */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const id = Number(form.id);
  const username = (form.username ?? "").trim();
  const name = (form.name ?? "").trim();
  const role = form.role === "admin" ? "admin" : "employee";
  const newPassword = form.password ?? "";

  const clash = await prisma.user.findFirst({
    where: { username, id: { not: id } },
  });
  if (clash) {
    return jsonData({ success: false, message: "Username already exists" });
  }

  await prisma.user.update({
    where: { id },
    data: {
      username,
      name,
      role,
      ...(newPassword ? { password: await hashPassword(newPassword) } : {}),
    },
  });

  return jsonData({ success: true });
}
