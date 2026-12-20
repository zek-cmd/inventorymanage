import { prisma } from "@/lib/prisma";
import { guard, jsonData, readForm } from "@/lib/api";
import { hashPassword } from "@/lib/auth";

/** UserController@index - the account list, without passwords. */
export async function GET() {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const users = await prisma.user.findMany({
    orderBy: { id: "desc" },
    select: { id: true, username: true, name: true, role: true, createdAt: true },
  });

  return jsonData(users);
}

/** UserController@add */
export async function POST(req: Request) {
  const denied = await guard(true)();
  if (denied) return denied;

  const form = await readForm(req);
  const username = (form.username ?? "").trim();
  const name = (form.name ?? "").trim();
  const role = form.role === "admin" ? "admin" : "employee";

  if (!username || !form.password || !name) {
    return jsonData({ success: false, message: "Please complete the account details." });
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return jsonData({ success: false, message: "Username already exists" });
  }

  await prisma.user.create({
    data: {
      username,
      password: await hashPassword(form.password),
      name,
      role,
    },
  });

  return jsonData({ success: true });
}
