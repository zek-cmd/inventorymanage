import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { itemSummary, shapeRequisition, shapeRequisitionItem } from "@/lib/shape";

/**
 * RequisitionController@report - renders the printable report as a page, the
 * same way the PHP controller rendered app/views/requisition_report.php.
 * The dashboard opens it with window.location, so it must answer HTML.
 */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  const params = new URL(req.url).searchParams;
  const fromDate = params.get("from_date") ?? "";
  const toDate = params.get("to_date") ?? "";
  const preparedBy = (params.get("prepared_by") ?? "").trim();
  const selectedIds = (params.get("ids") ?? "")
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);

  const isSelectedReport = selectedIds.length > 0;

  const datesValid =
    isValidDate(fromDate) && isValidDate(toDate) && fromDate <= toDate;

  if (!isSelectedReport && !datesValid) {
    return errorPage("Please provide a valid date range.");
  }
  if (preparedBy === "" || preparedBy.length > 100) {
    return errorPage("Please provide a valid Prepared By name.");
  }

  const rows = await prisma.requisition.findMany({
    where: isSelectedReport
      ? { id: { in: selectedIds }, items: { some: {} } }
      : { date: { gte: startOf(fromDate), lte: startOf(toDate) }, items: { some: {} } },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    include: { items: true },
  });

  const requisitions = rows.map((row) => {
    const items = row.items.map(shapeRequisitionItem);
    return { ...shapeRequisition(row), item_summary: itemSummary(items) };
  });

  return new NextResponse(
    renderReport({
      requisitions,
      preparedBy,
      isSelectedReport,
      fromDate,
      toDate,
    }),
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}

function startOf(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function isValidDate(value: string) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** PHP date('F j, Y'). */
function displayDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function errorPage(message: string) {
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Requisition Report</title></head>` +
      `<body style="font-family:Arial,sans-serif;padding:32px;color:#111827;">` +
      `<h1 style="font-size:18pt;">Requisition Report</h1>` +
      `<p style="font-size:11pt;color:#b91c1c;">${escapeHtml(message)}</p>` +
      `</body></html>`,
    { status: 422, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/** The exact page from app/views/requisition_report.php. */
function renderReport(input: {
  requisitions: {
    name: string;
    date: string;
    item_summary: string;
    note: string | null;
  }[];
  preparedBy: string;
  isSelectedReport: boolean;
  fromDate: string;
  toDate: string;
}) {
  const rangeLine = input.isSelectedReport
    ? "Selected requisitions"
    : `Requests dated ${escapeHtml(displayDate(input.fromDate))} to ${escapeHtml(
        displayDate(input.toDate)
      )}`;

  const body =
    input.requisitions.length === 0
      ? `<tr><td class="empty" colspan="4">No requisitions were recorded within the selected date range.</td></tr>`
      : input.requisitions
          .map(
            (requisition) =>
              `<tr>` +
              `<td>${escapeHtml(requisition.name)}</td>` +
              `<td>${escapeHtml(displayDate(requisition.date))}</td>` +
              `<td>${escapeHtml(requisition.item_summary)}</td>` +
              `<td>${escapeHtml(requisition.note || "-")}</td>` +
              `</tr>`
          )
          .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Requisition Request Report</title>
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
        .requestor { width: 20%; }
        .date { width: 18%; }
        .items { width: 31%; }
        .note { width: 31%; }
        .empty { padding: 18px; text-align: center; }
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
        <h1>REQUISITION REPORT</h1>
        <p class="date-range">${rangeLine}</p>

        <table>
            <thead>
                <tr>
                    <th class="requestor">Name</th>
                    <th class="date">Date</th>
                    <th class="items">Items Requested</th>
                    <th class="note">Purpose</th>
                </tr>
            </thead>
            <tbody>
                ${body}
            </tbody>
        </table>

        <div class="prepared-by">
            <strong>Prepared By:</strong>
            <span class="name">${escapeHtml(input.preparedBy)}</span>
        </div>
    </main>
</body>
</html>`;
}
