import { NextResponse } from "next/server";
import { getSessionUser, isAdminRole } from "@/lib/auth";

/** Same response the PHP Controller gave: a JSON body with a "success" flag. */
export function jsonOk(message?: string) {
  return NextResponse.json({ success: true, ...(message ? { message } : {}) });
}

export function jsonFail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

export function jsonData(data: unknown) {
  return NextResponse.json(data);
}

/**
 * requireAuth / requireAdmin from the old Controller.php.
 * `bare: true` is for the screens that only display data: they answer 401/403
 * with an empty body, the way the PHP endpoints answered an unauthorized
 * request, so the browser never tries to parse a page it did not get.
 */
export function guard(adminOnly = false, bare = false) {
  return async function check() {
    const user = await getSessionUser();
    if (!user) {
      return bare
        ? NextResponse.json(null, { status: 401 })
        : jsonFail("Unauthorized", 401);
    }
    if (adminOnly && !isAdminRole(user.role)) {
      return bare
        ? NextResponse.json(null, { status: 403 })
        : jsonFail("Unauthorized", 403);
    }
    return null;
  };
}

/** PHP read $_POST[...] as strings. FormData keeps that shape here. */
export async function readForm(req: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const form = await req.formData();
    form.forEach((value, key) => {
      out[key] = value === null ? "" : String(value);
    });
  } catch {
    // A JSON body from a fetch call is accepted too, so the API stays usable.
    try {
      const body = await req.json();
      if (body && typeof body === "object") {
        Object.entries(body as Record<string, unknown>).forEach(([key, value]) => {
          out[key] = value === null || value === undefined ? "" : String(value);
        });
      }
    } catch {
      /* nothing sent */
    }
  }
  return out;
}
