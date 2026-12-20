import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";

/**
 * AuthController@logout: destroy the session and go back to the login screen.
 * The dashboard's Logout links are plain anchors, so a GET works too.
 */
export async function GET(req: Request) {
  await clearSessionCookie();
  return NextResponse.redirect(new URL("/", req.url));
}

export async function POST(req: Request) {
  await clearSessionCookie();
  return NextResponse.json({ success: true, redirect: "/" });
}
