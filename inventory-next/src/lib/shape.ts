/**
 * MySQL date columns come back from Prisma as Date objects. The PHP endpoints
 * sent 'Y-m-d' strings, and the dashboard JavaScript compares and displays
 * those strings, so every row is converted back before it leaves the API.
 */
export function toDateString(value: Date | null | undefined): string | null {
  if (!value) return null;
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** MySQL tinyint(1) values reached the browser as 1 or 0. */
export function toFlag(value: boolean | number | null | undefined): number {
  return value ? 1 : 0;
}

/** The yyyy-mm-dd a <input type="date"> expects, or '' when nothing is set. */
export function dateInputValue(value: Date | null | undefined): string {
  return toDateString(value) ?? "";
}

/** PHP date('Y-m-d') uses UTC; this matches that for "today". */
export function todayUtc(): string {
  return toDateString(new Date()) as string;
}

/** A MySQL timestamp as the original system displayed it: "2026-08-28 10:00:00". */
export function sqlDateTime(value: Date | null | undefined): string | null {
  if (!value) return null;
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${toDateString(value)} ` +
    `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
  );
}

export type InventoryRow = {
  id: number;
  item: string;
  quantity: number;
  date_added: string | null;
  is_consumable: number;
  category: string;
  created_at: string | null;
};

export function shapeInventory(row: {
  id: number;
  item: string;
  quantity: number;
  dateAdded: Date | null;
  isConsumable: boolean;
  category: string | null;
  createdAt: Date;
}): InventoryRow {
  return {
    id: row.id,
    item: row.item,
    quantity: row.quantity,
    date_added: toDateString(row.dateAdded),
    is_consumable: toFlag(row.isConsumable),
    category: row.category ?? "",
    created_at: sqlDateTime(row.createdAt),
  };
}

export type RequisitionRow = {
  id: number;
  name: string;
  date: string;
  department: string;
  position: string;
  note: string | null;
  date_returned: string | null;
  status: string | null;
  approved_by: string | null;
  created_at: string | null;
};

export type RequisitionItemRow = {
  id: number;
  requisition_id: number;
  item: string;
  quantity: number;
  returned_quantity: number;
  quantity_lost: number;
  date_received: string | null;
  is_consumable: number;
  created_at: string | null;
};

export function shapeRequisition(row: {
  id: number;
  name: string;
  date: Date;
  department: string;
  position: string;
  note: string | null;
  dateReturned: Date | null;
  status: string | null;
  approvedBy: string | null;
  createdAt: Date;
}): RequisitionRow {
  return {
    id: row.id,
    name: row.name,
    date: toDateString(row.date) as string,
    department: row.department,
    position: row.position,
    note: row.note,
    date_returned: toDateString(row.dateReturned),
    status: row.status,
    approved_by: row.approvedBy,
    created_at: sqlDateTime(row.createdAt),
  };
}

export function shapeRequisitionItem(row: {
  id: number;
  requisitionId: number;
  item: string;
  quantity: number;
  returnedQuantity: number;
  quantityLost: number;
  dateReceived: Date | null;
  isConsumable: boolean;
  createdAt: Date | null;
}): RequisitionItemRow {
  return {
    id: row.id,
    requisition_id: row.requisitionId,
    item: row.item,
    quantity: row.quantity,
    returned_quantity: row.returnedQuantity,
    quantity_lost: row.quantityLost,
    date_received: toDateString(row.dateReceived),
    is_consumable: toFlag(row.isConsumable),
    created_at: sqlDateTime(row.createdAt),
  };
}

/** Requisition::getItemSummary() - "Pencil (2) [R], Paper (5) [C]". */
export function itemSummary(items: RequisitionItemRow[]): string {
  return items
    .map((item) => {
      const type = item.is_consumable == 1 ? "C" : "R";
      return `${item.item} (${item.quantity}) [${type}]`;
    })
    .join(", ");
}

/** PHP: 'Pending' | 'Approved' | ... used by the tables and CSV exports. */
export function statusLabel(status: string | null | undefined): string {
  if (!status) return "Pending";
  return status.charAt(0).toUpperCase() + status.slice(1);
}
