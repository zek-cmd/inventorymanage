import { prisma } from "@/lib/prisma";
import { guard, jsonData } from "@/lib/api";

/** UserController@get - one account, password never sent to the browser. */
export async function GET(req: Request) {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const id = Number(new URL(req.url).searchParams.get("id") ?? 0);
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, name: true, role: true, createdAt: true },
  });

  return jsonData(user);
}
