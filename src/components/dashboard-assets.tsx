"use client";

import { useEffect } from "react";
import "sweetalert2/dist/sweetalert2.min.css";

/**
 * The dashboard behaviour now lives in TypeScript, under src/lib/browser.
 * app.ts imports the screen modules and starts them, but React does not run
 * <script> tags inside inserted HTML, so the modules are imported here instead
 * - after window.isAdmin is set, and with one DOMContentLoaded event sent by
 * hand, because the document finished loading long before now.
 */
export default function DashboardAssets({ isAdmin }: { isAdmin: boolean }) {
  useEffect(() => {
    window.isAdmin = isAdmin;

    let cancelled = false;

    void import("@/lib/browser/app")
      .then(() => {
        if (cancelled) {
          return;
        }
        document.dispatchEvent(new Event("DOMContentLoaded", { bubbles: true }));
      })
      .catch((error: unknown) => {
        console.error("Failed to start the dashboard:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  return null;
}
