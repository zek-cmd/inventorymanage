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

/**
 * PHP read $_POST[...] as strings. The old dashboard scripts send FormData and
 * the Next.js screens send JSON, so the content type decides which reader runs.
 * Reading the body twice is impossible: a failed parse would eat it, so the
 * header is looked at first instead of trying one format and falling back.
 */
export async function readForm(req: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const type = (req.headers.get("content-type") || "").toLowerCase();

  if (type.includes("application/json")) {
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
    return out;
  }

  try {
    const form = await req.formData();
    form.forEach((value, key) => {
      out[key] = value === null ? "" : String(value);
    });
  } catch {
    /* nothing sent */
  }
  return out;
}
