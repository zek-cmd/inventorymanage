import { readFile } from "fs/promises";
import path from "path";

/**
 * Builds the dashboard the same way app/views/dashboard.php did: one shell
 * plus every partial in order. The partials are the original HTML files in
 * public/dashboard, and the pieces are stitched in at the marker comments:
 *
 *   @admin:start ... @admin:end   kept only when the signed-in user is an admin
 *   <!-- @include:name -->        replaced by the matching partial
 *   <!-- @assets:start --> ...    kept only for a real page
 *   {{USERNAME}} / {{ISADMIN}}    filled in from the session
 */
const PARTS: Record<string, string[]> = {
  inventorySection: ["dashboard/inventory.html"],
  requisitionSection: ["dashboard/requisition.html"],
  returnsSection: ["dashboard/returns.html"],
  usersSection: ["dashboard/users.html"],
  modals: [
    "dashboard/modals/inventory_add.html",
    "dashboard/modals/inventory_edit.html",
    "dashboard/modals/user_add.html",
    "dashboard/modals/user_edit.html",
  ],
};

type Options = { isAdmin: boolean; username: string };

function readPartial(relative: string) {
  return readFile(path.join(process.cwd(), "public", relative), "utf8");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPiece(html: string, options: Options) {
  let out = html;

  out = out.replace(
    /<!--\s*@admin:start\s*-->([\s\S]*?)<!--\s*@admin:end\s*-->/g,
    (_match, inner: string) => (options.isAdmin ? inner : "")
  );

  out = out.replace(/\{\{USERNAME\}\}/g, escapeHtml(options.username));
  out = out.replace(/\{\{ISADMIN\}\}/g, options.isAdmin ? "true" : "false");

  return out;
}

export async function buildDashboard(options: Options) {
  let shell = await readPartial("dashboard/dashboard.html");

  for (const [name, files] of Object.entries(PARTS)) {
    const marker = `<!-- @include:${name} -->`;
    if (!shell.includes(marker)) continue;
    const parts = await Promise.all(files.map(readPartial));
    const combined = renderPiece(parts.join("\n"), options);
    shell = shell.replace(marker, combined);
  }

  shell = renderPiece(shell, options);

  // The markers themselves never reach the browser.
  return shell.replace(/<!--\s*@admin:(start|end)\s*-->/g, "");
}
