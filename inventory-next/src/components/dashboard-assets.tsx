"use client";

import { useEffect } from "react";

/**
 * The dashboard behaviour lives in the original PHP project's JavaScript files
 * (now served from public/assets/js). HTML inserted into React does not run its
 * <script> tags, so they are loaded here, in the same order scripts.php used,
 * and window.isAdmin is set before any of them starts.
 */
const SCRIPTS = [
  "/assets/js/theme.js",
  "/assets/js/utils.js",
  "/assets/js/modules/inventory.js",
  "/assets/js/modules/requisition.js",
  "/assets/js/modules/returns.js",
  "/assets/js/modules/users.js",
  "/assets/js/navigation.js",
  "/assets/js/app.js",
];

export default function DashboardAssets({ isAdmin }: { isAdmin: boolean }) {
  useEffect(() => {
    // scripts.php wrote this line before the modules loaded.
    (window as unknown as { isAdmin: boolean }).isAdmin = isAdmin;

    // Sweetalert2 brings its own buttons and dialogs, so its stylesheet is
    // loaded with the dashboard rather than on every page.
    if (!document.querySelector('link[href="/assets/css/sweetalert2.min.css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/assets/css/sweetalert2.min.css";
      document.head.appendChild(link);
    }

    const addedScripts: HTMLScriptElement[] = [];

    // The original scripts (app.js in particular) start their work on
    // DOMContentLoaded. In the PHP page that event came from the browser; here
    // the document is already loaded by the time these files arrive, so the
    // event has to be fired once by hand after the last script runs.
    const startDashboard = () => {
      document.dispatchEvent(new Event("DOMContentLoaded", { bubbles: true }));
    };

    const loadNext = (index: number) => {
      if (index >= SCRIPTS.length) {
        startDashboard();
        return;
      }
      const src = SCRIPTS[index];
      // Sweetalert sits before the modules in the old page order.
      if (index === 0 && !document.querySelector('script[src="/assets/js/sweetalert2.min.js"]')) {
        const swal = document.createElement("script");
        swal.src = "/assets/js/sweetalert2.min.js";
        document.body.appendChild(swal);
        addedScripts.push(swal);
      }
      if (document.querySelector(`script[src="${src}"]`)) {
        loadNext(index + 1);
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.onload = () => loadNext(index + 1);
      script.onerror = () => loadNext(index + 1);
      document.body.appendChild(script);
      addedScripts.push(script);
    };

    // Wait for the app's modules to be in place before starting the sequence,
    // so app.js sees every init* function it calls.
    const start = () => loadNext(0);
    if (document.querySelector('script[src="/assets/js/app.js"]')) {
      // Already loaded once (a second render); nothing to do.
      return () => addedScripts.forEach((script) => script.remove());
    }
    start();

    return () => {
      addedScripts.forEach((script) => script.remove());
    };
  }, [isAdmin]);

  return null;
}
