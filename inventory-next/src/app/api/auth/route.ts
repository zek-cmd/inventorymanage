import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, setSessionCookie, clearSessionCookie, verifyPassword, isAdminRole } from "@/lib/auth";
import { readForm } from "@/lib/api";

/**
 * AuthController: loginForm, login, logout.
 * Same rules as the PHP controller - a signed-in visitor goes straight to the
 * dashboard, a wrong pair comes back to the form with an error message.
 */
export async function POST(req: Request) {
  const form = await readForm(req);
  const username = form.username ?? "";
  const password = form.password ?? "";

  if (!username || !password) {
    return NextResponse.json(
      { success: false, message: "Please enter username and password." },
      { status: 400 }
    );
  }

  const user = await prisma.user
    .findUnique({ where: { username } })
    .catch(() => null);

  if (!user || !(await verifyPassword(password, user.password))) {
    return NextResponse.json(
      { success: false, message: "Invalid username or password." },
      { status: 401 }
    );
  }

  await setSessionCookie({
    userId: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
  });

  return NextResponse.json({ success: true, redirect: "/dashboard" });
}

export async function GET() {
  // GET /api/auth answers who is signed in right now - handy for the shell.
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ signedIn: false, user: null });
  return NextResponse.json({
    signedIn: true,
    user: { ...user, isAdmin: isAdminRole(user.role) },
  });
}

/** Logout is a plain redirect back to the login screen, like AuthController@logout. */
export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ success: true });
}
