import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { guard } from "@/lib/api";
import { sqlDateTime, toDateString } from "@/lib/shape";

/**
 * BackupController@download - data-only SQL dump of the four data tables.
 * Table structures and user accounts are left out, exactly like the PHP
 * controller, and the file name format matches too.
 */
const TABLES = ["inventory", "requisitions", "requisition_items", "returns"] as const;

export async function GET() {
  const denied = await guard(true, true)();
  if (denied) return denied;

  const now = new Date();
  const filename = `inventory_backup_${stamp(now)}.sql`;

  const sections: string[] = [];
  sections.push(
    "-- Inventory System data backup",
    `-- Generated: ${now.toISOString().slice(0, 19).replace("T", " ")} UTC`,
    "-- Contains data only; table structures and user accounts are excluded.",
    "",
    "SET NAMES utf8mb4;",
    "SET FOREIGN_KEY_CHECKS=0;",
    "START TRANSACTION;",
    ""
  );

  for (const table of TABLES) {
    const rows = await readTable(table);
    if (rows.length === 0) {
      sections.push(`-- No data in \`${table}\``, "");
      continue;
    }

    sections.push(`-- Data for \`${table}\``);
    for (const row of rows) {
      const columns = Object.keys(row)
        .map((column) => `\`${column.replace(/`/g, "``")}\``)
        .join(", ");
      const values = Object.values(row)
        .map((value) => quote(value))
        .join(", ");
      sections.push(`INSERT INTO \`${table}\` (${columns}) VALUES (${values});`);
    }
    sections.push("");
  }

  sections.push("COMMIT;", "SET FOREIGN_KEY_CHECKS=1;", "");

  return new NextResponse(sections.join("\n"), {
    headers: {
      "Content-Type": "application/sql; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Suggested-Filename": filename,
    },
  });
}

/** Each table in the same column order the MySQL tables have, ordered by id. */
async function readTable(table: (typeof TABLES)[number]): Promise<Record<string, unknown>[]> {
  if (table === "inventory") {
    const rows = await prisma.inventory.findMany({ orderBy: { id: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      item: row.item,
      quantity: row.quantity,
      date_added: toDateString(row.dateAdded),
      is_consumable: row.isConsumable ? 1 : 0,
      category: row.category,
      created_at: sqlDateTimeLocal(row.createdAt),
    }));
  }

  if (table === "requisitions") {
    const rows = await prisma.requisition.findMany({ orderBy: { id: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      date: toDateString(row.date),
      department: row.department,
      position: row.position,
      note: row.note,
      date_returned: toDateString(row.dateReturned),
      status: row.status,
      approved_by: row.approvedBy,
      created_at: sqlDateTimeLocal(row.createdAt),
    }));
  }

  if (table === "requisition_items") {
    const rows = await prisma.requisitionItem.findMany({ orderBy: { id: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      requisition_id: row.requisitionId,
      item: row.item,
      quantity: row.quantity,
      returned_quantity: row.returnedQuantity,
      quantity_lost: row.quantityLost,
      date_received: toDateString(row.dateReceived),
      is_consumable: row.isConsumable ? 1 : 0,
      created_at: row.createdAt ? sqlDateTimeLocal(row.createdAt) : null,
    }));
  }

  const rows = await prisma.return.findMany({ orderBy: { id: "asc" } });
  return rows.map((row) => ({
    id: row.id,
    requisition_id: row.requisitionId,
    requestor_name: row.requestorName,
    item: row.item,
    quantity_returned: row.quantityReturned,
    quantity_lost: row.quantityLost,
    return_date: toDateString(row.returnDate),
    checked_by: row.checkedBy,
    remarks: row.remarks,
    created_at: sqlDateTimeLocal(row.createdAt),
  }));
}

function stamp(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function sqlDateTimeLocal(value: Date) {
  return sqlDateTime(value) as string;
}

/** PHP's $pdo->quote(): NULL stays NULL, everything else becomes a string. */
function quote(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  const text = String(value)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'");
  return `'${text}'`;
}
