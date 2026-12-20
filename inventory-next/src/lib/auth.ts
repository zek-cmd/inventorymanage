import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";

/**
 * The PHP system kept its login in $_SESSION (user_id, username, name, role).
 * Here the same four values travel in a signed, httpOnly cookie, so a page
 * render and an API route both know who is signed in and whether they are an
 * admin - exactly what Session::isAdmin() decided before.
 */
export type SessionUser = {
  userId: number;
  username: string;
  name: string;
  /** 'admin' | 'employee' - the same two roles the users table has. */
  role: string;
};

const COOKIE = "inventory_token";
const SECRET = () => process.env.AUTH_SECRET || "dev-change-me-in-env";

function sign(payload: string) {
  return createHmac("sha256", SECRET()).update(payload).digest("base64url");
}

export function createToken(user: SessionUser) {
  const body = Buffer.from(
    JSON.stringify({ ...user, exp: Date.now() + 12 * 60 * 60 * 1000 })
  ).toString("base64url");
  return `${body}.${sign(body)}`;
}

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 12 * 60 * 60,
  // Reached over plain http on Laragon, so the cookie is never marked Secure.
  secure: false,
};

export async function setSessionCookie(user: SessionUser) {
  const jar = await cookies();
  jar.set(COOKIE, createToken(user), COOKIE_OPTIONS);
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return {
      userId: data.userId,
      username: data.username,
      name: data.name,
      role: data.role,
    };
  } catch {
    return null;
  }
}

export function isAdminRole(role: string | undefined) {
  return role === "admin";
}

/** PHP password_hash() writes $2y$ bcrypt; bcryptjs knows $2a/$2b, so swap the prefix. */
export async function verifyPassword(plain: string, hash: string) {
  const normalized = hash.startsWith("$2y$") ? `$2b$${hash.slice(4)}` : hash;
  return bcrypt.compare(plain, normalized);
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10);
}
