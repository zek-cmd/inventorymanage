import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSessionUser, isAdminRole } from "@/lib/auth";

/**
 * Inventory report grouped by category, built the same way as the requisition
 * report (api/requisitions/report). The dashboard opens it with
 * window.location, so it answers HTML.
 */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  const params = new URL(req.url).searchParams;
  const categoryFilter = (params.get("category") ?? "").trim();
  const preparedBy = (params.get("prepared_by") ?? "").trim();
  // Out-of-stock rows (quantity 0) are left out unless this is ticked.
  const includeOutOfStock = params.get("include_out_of_stock") === "1";

  if (preparedBy === "" || preparedBy.length > 100) {
    return errorPage("Please provide a valid Prepared By name.");
  }

  const rows = await prisma.inventory.findMany({
    orderBy: [{ category: "asc" }, { item: "asc" }],
  });

  const groups = new Map<string, { item: string; quantity: number }[]>();
  for (const row of rows) {
    if (row.quantity <= 0 && !includeOutOfStock) continue;
    const category = (row.category ?? "").trim() || "Uncategorized";
    if (categoryFilter !== "" && category !== categoryFilter) continue;
    const list = groups.get(category) ?? [];
    list.push({ item: row.item, quantity: row.quantity });
    groups.set(category, list);
  }

  const categories = Array.from(groups.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([category, items]) => ({
      category,
      items,
      totalQuantity: items.reduce((sum, entry) => sum + entry.quantity, 0),
    }));

  return new NextResponse(
    renderReport({ categories, categoryFilter, preparedBy, includeOutOfStock }),
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** "Out of Stock" instead of a bare 0 on the printed report. */
function quantityLabel(quantity: number) {
  return quantity > 0 ? String(quantity) : "Out of Stock";
}

function errorPage(message: string) {
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Inventory Report</title></head>` +
      `<body style="font-family:Arial,sans-serif;padding:32px;color:#111827;">` +
      `<h1 style="font-size:18pt;">Inventory Report</h1>` +
      `<p style="font-size:11pt;color:#b91c1c;">${escapeHtml(message)}</p>` +
      `</body></html>`,
    { status: 422, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/** Same printable layout as the requisition report, grouped by category. */
function renderReport(input: {
  categories: { category: string; items: { item: string; quantity: number }[]; totalQuantity: number }[];
  categoryFilter: string;
  preparedBy: string;
  includeOutOfStock: boolean;
}) {
  const rangeLine =
    (input.categoryFilter === ""
      ? "All categories"
      : `Category: ${escapeHtml(input.categoryFilter)}`) +
    (input.includeOutOfStock ? " (including out-of-stock items)" : "");

  const body =
    input.categories.length === 0
      ? `<tr><td class="empty" colspan="4">No inventory items were recorded for this category.</td></tr>`
      : input.categories
          .map((group) => {
            const items = group.items
              .map(
                (entry) =>
                  `<div class="item-line">${escapeHtml(entry.item)} (${quantityLabel(entry.quantity)})</div>`
              )
              .join("");
            return (
              `<tr>` +
              `<td>${escapeHtml(group.category)}</td>` +
              `<td class="items">${items}</td>` +
              `<td class="qty">${group.totalQuantity}</td>` +
              `<td class="qty">${group.items.length}</td>` +
              `</tr>`
            );
          })
          .join("");

  const grandTotal = input.categories.reduce((sum, group) => sum + group.totalQuantity, 0);
  const grandItems = input.categories.reduce((sum, group) => sum + group.items.length, 0);

  const totalsRow =
    input.categories.length === 0
      ? ""
      : `<tfoot><tr>` +
        `<td><strong>Total</strong></td>` +
        `<td></td>` +
        `<td class="qty"><strong>${grandTotal}</strong></td>` +
        `<td class="qty"><strong>${grandItems}</strong></td>` +
        `</tr></tfoot>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Inventory Category Report</title>
    <style>
        @page { size: letter portrait; margin: 0.55in 0.55in 0.6in; }
        * { box-sizing: border-box; }
        body { margin: 0; color: #111827; font-family: Arial, sans-serif; background: #f3f4f6; }
        .toolbar { padding: 16px; text-align: center; }
        .print-button { border: 0; border-radius: 6px; background: #17365d; color: #fff; cursor: pointer; font-size: 14px; font-weight: 700; padding: 10px 18px; }
        .report { background: #fff; margin: 0 auto 24px; max-width: 8.5in; min-height: 10in; padding: 0.3in 0.18in 0.6in; }
        .school-header { display: block; height: auto; margin: 0 auto 10px; max-width: 100%; width: 6.3in; }
        h1 { font-size: 18pt; margin: 8px 0 3px; text-align: center; }
        .date-range { font-size: 10.5pt; font-style: italic; margin: 0 0 18px; text-align: center; }
        table { border-collapse: collapse; font-size: 9.5pt; table-layout: fixed; width: 100%; }
        th, td { border: 1px solid #d9d9d9; overflow-wrap: break-word; padding: 9px 10px; vertical-align: middle; }
        th { background: #17365d; color: #fff; font-size: 9pt; text-align: center; }
        tbody tr:nth-child(odd) { background: #f4f7fa; }
        tfoot td { background: #eef2f7; }
        .category { width: 26%; }
        .items { width: 50%; }
        .qty { width: 12%; text-align: center; }
        .empty { padding: 18px; text-align: center; }
        .item-line { line-height: 1.5; padding: 1px 0; }
        td.items { text-align: left; }
        .prepared-by { font-size: 10.5pt; margin-top: 34px; }
        .prepared-by strong { display: block; margin-bottom: 18px; }
        .prepared-by .name { border-top: 1px solid #111827; display: inline-block; min-width: 2.6in; padding-top: 4px; }
        @media print {
            body { background: #fff; }
            .toolbar { display: none; }
            .report { margin: 0; max-width: none; min-height: 0; padding: 0; }
            th {
    background: #ffffff !important;
    color: #111827 !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
}
            thead { display: table-header-group; }
            tr { break-inside: avoid; page-break-inside: avoid; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="print-button" type="button" onclick="window.print()">Print or Save as PDF</button>
    </div>
    <main class="report">
        <img class="school-header" src="/assets/images/softnet-report-header.png" alt="SOFTNET Information Technology Center">
        <h1>INVENTORY REPORT BY CATEGORY</h1>
        <p class="date-range">${rangeLine}</p>

        <table>
            <thead>
                <tr>
                    <th class="category">Category</th>
                    <th class="items">Items</th>
                    <th class="qty">Total Qty</th>
                    <th class="qty">Item Count</th>
                </tr>
            </thead>
            <tbody>
                ${body}
            </tbody>
            ${totalsRow}
        </table>

        <div class="prepared-by">
            <strong>Prepared By:</strong>
            <span class="name">${escapeHtml(input.preparedBy)}</span>
        </div>
    </main>
</body>
</html>`;
}
