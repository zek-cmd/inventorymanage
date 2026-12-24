/**
 * The requisition screens: the submit form with its item picker, the admin
 * history table with sorting/search/pagination, the details panel, the report
 * dialog and CSV export.
 *
 * Ported from the dashboard's original module. The behaviour is
 * unchanged - same DOM ids, class strings, fetch URLs, messages and order of
 * operations - and the only additions are the types, so a mistake in a call
 * is caught while compiling.
 */
import Swal from "sweetalert2";

import { getApp, register } from "./registry";
import { swal } from "./sweet-alert";
import type { InventoryItem } from "./types";

/** The column a requisition sort can be applied to. */
type SortColumn =
  | "name"
  | "date"
  | "department"
  | "position"
  | "items"
  | "note"
  | "date_returned"
  | "status"
  | "approved_by";

/** Ascending or descending. */
type SortDirection = "asc" | "desc";

/** One item of a requisition, as /api/requisitions returns it. */
interface RequisitionItemRow {
  id: number | string;
  item: string;
  quantity: number | string;
  is_consumable: number | string;
  returned_quantity?: number | string | null;
  quantity_lost?: number | string | null;
  date_received?: string | null;
  created_at?: string | null;
}

/** One requisition header plus its items. */
interface RequisitionRecord {
  id: number | string;
  name: string;
  date: string;
  department?: string | null;
  position?: string | null;
  note?: string | null;
  item_summary?: string | null;
  status?: string;
  is_consumed?: number | string | boolean | null;
  approved_by?: string | null;
  date_returned?: string | null;
  created_at?: string | null;
  items?: RequisitionItemRow[];
}

/** The shape the API answers with for the small POST calls. */
interface RequisitionApiResponse {
  success?: boolean;
  message?: string;
  note?: string;
}

/** One item the submit form is about to send. */
interface RequisitionSubmitItem {
  item: string;
  quantity: number;
  is_consumable: string;
}

/** The values the report dialog resolves with. */
interface RequisitionReportValues {
  source: string;
  fromDate: string;
  toDate: string;
  preparedBy: string;
}

/** One listener this module added, kept so destroyRequisition can remove it. */
interface RequisitionEventHandler {
  element: EventTarget;
  type: string;
  handler: EventListener;
  useCapture?: boolean;
}

const app = getApp();

let requisitionData: RequisitionRecord[] = [];
let requisitionCurrentPage = 1;
const historyItemsPerPage = 5;
const eventHandlers = new Map<string, RequisitionEventHandler>();
let currentSortColumn: SortColumn | null = null;
let currentSortDirection: SortDirection = "asc";
let selectedRequisitionIds: Record<string, boolean> = {};
let activeDetailsRequisitionId: number | string | null = null;

/** Read a text-ish field of a row as a string. */
function asText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function sortData(
  data: RequisitionRecord[],
  column: SortColumn,
  direction: SortDirection,
): RequisitionRecord[] {
  return data.slice().sort((a, b) => {
    let valueA: string;
    let valueB: string;

    switch (column) {
      case "name":
        valueA = asText(a.name).toLowerCase();
        valueB = asText(b.name).toLowerCase();
        break;
      case "date":
        valueA = asText(a.date);
        valueB = asText(b.date);
        break;
      case "department":
        valueA = asText(a.department).toLowerCase();
        valueB = asText(b.department).toLowerCase();
        break;
      case "position":
        valueA = asText(a.position).toLowerCase();
        valueB = asText(b.position).toLowerCase();
        break;
      case "items":
        valueA = asText(a.item_summary).toLowerCase();
        valueB = asText(b.item_summary).toLowerCase();
        break;
      case "note":
        valueA = asText(a.note).toLowerCase();
        valueB = asText(b.note).toLowerCase();
        break;
      case "date_returned":
        valueA = asText(a.date_returned);
        valueB = asText(b.date_returned);
        break;
      case "status":
        valueA = asText(a.status).toLowerCase();
        valueB = asText(b.status).toLowerCase();
        break;
      case "approved_by":
        valueA = asText(a.approved_by).toLowerCase();
        valueB = asText(b.approved_by).toLowerCase();
        break;
      default:
        return 0;
    }

    if (valueA < valueB) return direction === "asc" ? -1 : 1;
    if (valueA > valueB) return direction === "asc" ? 1 : -1;
    return 0;
  });
}

function addSortListeners(): void {
  const sortableHeaders: { id: string; column: SortColumn }[] = [
    { id: "sortReqName", column: "name" },
    { id: "sortReqDate", column: "date" },
    { id: "sortReqDept", column: "department" },
    { id: "sortReqPosition", column: "position" },
    { id: "sortReqItems", column: "items" },
    { id: "sortReqNote", column: "note" },
    { id: "sortReqReturned", column: "date_returned" },
    { id: "sortReqStatus", column: "status" },
    { id: "sortReqApprovedBy", column: "approved_by" },
  ];

  for (let i = 0; i < sortableHeaders.length; i++) {
    const header = sortableHeaders[i];
    const element = document.getElementById(header.id);

    if (element) {
      const sortHandler: EventListener = () => {
        const column = header.column;
        if (currentSortColumn === column) {
          currentSortDirection = currentSortDirection === "asc" ? "desc" : "asc";
        } else {
          currentSortColumn = column;
          currentSortDirection = "asc";
        }

        requisitionCurrentPage = 1;
        renderRequisitions();
        updateSortIndicators();
      };

      element.addEventListener("click", sortHandler);
      element.style.cursor = "pointer";
      element.classList.add("select-none");
      eventHandlers.set("sort" + header.column, {
        element,
        type: "click",
        handler: sortHandler,
      });
    }
  }
}

function updateSortIndicators(): void {
  // Remove all indicators first
  const allHeaders = document.querySelectorAll(
    '#requisitionSection [id^="sortReq"]',
  );
  for (let i = 0; i < allHeaders.length; i++) {
    const header = allHeaders[i];
    // Remove existing arrows
    const existingArrow = header.querySelector(".sort-arrow");
    if (existingArrow) {
      existingArrow.remove();
    }
    // Reset opacity
    header.classList.remove("text-gray-900", "dark:text-white");
    header.classList.add("text-gray-500", "dark:text-gray-400");
  }

  // Add indicator to current sort column
  if (currentSortColumn) {
    const columnMap: Record<SortColumn, string> = {
      name: "sortReqName",
      date: "sortReqDate",
      department: "sortReqDept",
      position: "sortReqPosition",
      items: "sortReqItems",
      note: "sortReqNote",
      date_returned: "sortReqReturned",
      status: "sortReqStatus",
      approved_by: "sortReqApprovedBy",
    };

    const headerId = columnMap[currentSortColumn];
    const activeHeader = document.getElementById(headerId);

    if (activeHeader) {
      activeHeader.classList.remove("text-gray-500", "dark:text-gray-400");
      activeHeader.classList.add("text-gray-900", "dark:text-white");

      const arrow = document.createElement("span");
      arrow.className = "sort-arrow ml-1 inline-block text-xs";
      arrow.textContent = currentSortDirection === "asc" ? " \u25B2" : " \u25BC";
      activeHeader.appendChild(arrow);
    }
  }
}

const ITEM_ROW_HTML =
  '<div class="item-row flex flex-col xs:flex-row gap-2 items-stretch xs:items-start bg-gray-50 dark:bg-gray-800 rounded-lg p-2 xs:p-3">' +
  '<div class="flex-1">' +
  '<div class="relative">' +
  '<input type="text" placeholder="Search item..." class="item-search w-full px-3 py-1.5 xs:py-2 pr-8 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all" autocomplete="off" required>' +
  '<input type="hidden" class="item-value" value="">' +
  '<input type="hidden" class="item-consumable" value="0">' +
  '<svg class="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>' +
  '<ul class="item-dropdown absolute z-50 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg max-h-40 overflow-y-auto hidden"></ul>' +
  "</div>" +
  "</div>" +
  '<div class="flex gap-2">' +
  '<div class="w-20 xs:w-24">' +
  '<input type="number" min="1" placeholder="Qty" class="item-quantity w-full px-2 xs:px-3 py-1.5 xs:py-2 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all" required>' +
  "</div>" +
  '<button type="button" class="remove-item p-1.5 xs:p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-all cursor-pointer flex-shrink-0" title="Remove">' +
  '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>' +
  "</button>" +
  "</div>";

const ITEM_ROW_RESET_HTML =
  '<div class="item-row flex flex-col xs:flex-row gap-2 items-stretch xs:items-start bg-gray-50 dark:bg-gray-800 rounded-lg p-2 xs:p-3">' +
  '<div class="flex-1">' +
  '<div class="relative">' +
  '<input type="text" placeholder="Search item..." class="item-search w-full px-3 py-1.5 xs:py-2 pr-8 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all" autocomplete="off" required>' +
  '<input type="hidden" class="item-value" value="">' +
  '<input type="hidden" class="item-consumable" value="0">' +
  '<svg class="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>' +
  '<ul class="item-dropdown absolute z-50 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg max-h-40 overflow-y-auto hidden"></ul>' +
  "</div>" +
  "</div>" +
  '<div class="flex gap-2">' +
  '<div class="w-20 xs:w-24">' +
  '<input type="number" min="1" placeholder="Qty" class="item-quantity w-full px-2 xs:px-3 py-1.5 xs:py-2 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all" required>' +
  "</div>" +
  '<button type="button" class="remove-item p-1.5 xs:p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-all cursor-pointer flex-shrink-0" title="Remove">' +
  '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>' +
  "</button>" +
  "</div>" +
  "</div>";

function addItemRow(): void {
  const container = document.getElementById("requisitionItems");
  if (!container) {
    return;
  }

  const row = document.createElement("div");
  row.className =
    "item-row flex flex-col xs:flex-row gap-2 items-stretch xs:items-start bg-gray-50 dark:bg-gray-800 rounded-lg p-2 xs:p-3";
  row.innerHTML = ITEM_ROW_HTML;
  container.appendChild(row);
}

function filterItemDropdownForRow(input: HTMLInputElement): void {
  const parentElement = input.parentElement;
  if (!parentElement) {
    return;
  }

  const dropdown = parentElement.querySelector(
    ".item-dropdown",
  ) as HTMLUListElement | null;
  if (!dropdown) {
    return;
  }

  const items = window.inventoryItems || [];
  const query = input.value.toLowerCase();
  const filtered = items.filter((item) => {
    return item.item.toLowerCase().indexOf(query) !== -1;
  });

  while (dropdown.firstChild) {
    dropdown.removeChild(dropdown.firstChild);
  }

  if (filtered.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.className = "px-3 py-2 text-sm text-gray-500 dark:text-gray-400";
    emptyLi.textContent = "No items found";
    dropdown.appendChild(emptyLi);
  } else {
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < filtered.length; i++) {
      const item = filtered[i];
      const typeLabel = item.is_consumable == 1 ? "Consumable" : "Returnable";
      const li = document.createElement("li");
      li.className =
        "px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer text-gray-900 dark:text-gray-100 transition-colors";
      li.textContent = item.item + " (Stock: " + item.quantity + ") - " + typeLabel;

      (function (
        itemData: InventoryItem,
        inputEl: HTMLInputElement,
        parentEl: HTMLElement,
        dropdownEl: HTMLUListElement,
      ) {
        li.addEventListener("click", () => {
          inputEl.value = itemData.item;

          const itemValue = parentEl.querySelector(
            ".item-value",
          ) as HTMLInputElement | null;
          const itemConsumable = parentEl.querySelector(
            ".item-consumable",
          ) as HTMLInputElement | null;

          if (itemValue) itemValue.value = itemData.item;
          if (itemConsumable) itemConsumable.value = String(itemData.is_consumable);

          dropdownEl.classList.add("hidden");
        });
      })(item, input, parentElement, dropdown);

      fragment.appendChild(li);
    }

    dropdown.appendChild(fragment);
  }

  const allDropdowns = document.querySelectorAll(".item-dropdown");
  for (let j = 0; j < allDropdowns.length; j++) {
    allDropdowns[j].classList.add("hidden");
  }

  dropdown.classList.remove("hidden");
}

function submitRequisition(isAdmin: boolean): void {
  const items: RequisitionSubmitItem[] = [];
  const rows = document.querySelectorAll("#requisitionItems .item-row");
  let hasError = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const itemValue = row.querySelector(".item-value") as HTMLInputElement | null;
    const itemQuantity = row.querySelector(
      ".item-quantity",
    ) as HTMLInputElement | null;
    const itemConsumable = row.querySelector(
      ".item-consumable",
    ) as HTMLInputElement | null;

    const value = itemValue ? itemValue.value : "";
    const quantity = itemQuantity ? parseInt(itemQuantity.value) : 0;
    const isConsumable = itemConsumable ? itemConsumable.value : "0";

    if (value && quantity) {
      const inventoryItem = (window.inventoryItems || []).find((inv) => {
        return inv.item === value;
      });

      if (inventoryItem && quantity > Number(inventoryItem.quantity)) {
        app.showAlert(
          "error",
          "Insufficient Stock",
          value +
            " only has " +
            inventoryItem.quantity +
            " available. You requested " +
            quantity +
            ".",
        );
        hasError = true;
        return;
      }

      items.push({
        item: value,
        quantity: quantity,
        is_consumable: isConsumable,
      });
    }
  }

  if (hasError) {
    return;
  }

  if (items.length === 0) {
    app.showAlert("error", "Error", "Please add at least one item.");
    return;
  }

  const formData = new FormData();
  const reqName = document.getElementById("reqName") as HTMLInputElement | null;
  const reqDate = document.getElementById("reqDate") as HTMLInputElement | null;
  const reqDepartment = document.getElementById(
    "reqDepartment",
  ) as HTMLInputElement | null;
  const reqPosition = document.getElementById(
    "reqPosition",
  ) as HTMLInputElement | null;
  const reqNote = document.getElementById("reqNote") as HTMLTextAreaElement | null;

  formData.append("name", reqName ? reqName.value : "");
  formData.append("date", reqDate ? reqDate.value : "");
  formData.append("department", reqDepartment ? reqDepartment.value : "");
  formData.append("position", reqPosition ? reqPosition.value : "");
  formData.append("note", reqNote ? reqNote.value : "");
  formData.append("items", JSON.stringify(items));

  fetch("/api/requisitions/submit", {
    method: "POST",
    body: formData,
  })
    .then((response) => {
      return response.json();
    })
    .then((raw: unknown) => {
      const data = raw as RequisitionApiResponse;
      if (data.success) {
        const form = document.getElementById(
          "requisitionForm",
        ) as HTMLFormElement | null;
        if (form) form.reset();

        const requisitionItems = document.getElementById("requisitionItems");
        if (requisitionItems) {
          requisitionItems.innerHTML = ITEM_ROW_RESET_HTML;
        }

        if (isAdmin) {
          loadRequisitions();
          loadApprovedRequisitions();
        }
        loadRequisitionItems();

        app.showAlert("success", "Success", "Requisition submitted successfully!");
      }
    })
    .catch((error: unknown) => {
      console.error("Failed to submit requisition:", error);
    });
}

function loadRequisitions(
  onLoaded?: () => void,
  preserveCurrentPage?: boolean,
): void {
  if (!window.isAdmin) {
    return;
  }

  fetch("/api/requisitions")
    .then((response) => {
      return response.json();
    })
    .then((raw: unknown) => {
      requisitionData = raw as RequisitionRecord[];
      if (!preserveCurrentPage) {
        requisitionCurrentPage = 1;
      }
      renderRequisitions();
      if (typeof onLoaded === "function") onLoaded();
    })
    .catch((error: unknown) => {
      console.error("Failed to load requisitions:", error);
    });
}

function renderItemToggles(req: RequisitionRecord): string {
  if (!req.items || req.items.length === 0) {
    return "-";
  }

  let html = '<div class="space-y-1.5">';

  for (let i = 0; i < req.items.length; i++) {
    const item = req.items[i];
    const isConsumable = parseInt(String(item.is_consumable)) === 1;
    const resolved =
      (parseInt(String(item.returned_quantity)) || 0) +
      (parseInt(String(item.quantity_lost)) || 0);
    const isFullyResolved = resolved >= parseInt(String(item.quantity));
    const label = isConsumable ? "Consumable" : "Returnable";

    html += '<div class="flex items-center justify-between gap-2">';
    html +=
      '<span class="text-xs text-gray-700 dark:text-gray-300">' +
      app.escapeHtml(item.item) +
      ' <span class="text-gray-400">(x' +
      item.quantity +
      ")</span></span>";

    if (
      !isFullyResolved &&
      (req.status === "approved" ||
        req.status === "returned" ||
        req.status === "lost" ||
        req.is_consumed)
    ) {
      const toggleClass = isConsumable
        ? "bg-amber-500"
        : "bg-gray-300 dark:bg-gray-600";
      const knobClass = isConsumable ? "translate-x-5" : "translate-x-0";

      html +=
        '<button type="button" class="toggle-consumable relative inline-flex h-5 w-10 items-center rounded-full transition-colors cursor-pointer ' +
        toggleClass +
        '" data-item-id="' +
        item.id +
        '" data-current="' +
        item.is_consumable +
        '" title="Toggle consumable/returnable">';
      html +=
        '<span class="inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ' +
        knobClass +
        '"></span>';
      html += "</button>";
    } else {
      const badgeClass = isConsumable
        ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
        : "bg-gray-50 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300";
      html +=
        '<span class="px-2 py-0.5 rounded-full text-xs font-medium ' +
        badgeClass +
        '">' +
        label +
        "</span>";
    }

    html += "</div>";
  }

  html += "</div>";
  return html;
}

function renderItemSummary(req: RequisitionRecord): string {
  if (!req.items || req.items.length === 0) return "-";
  const parts: string[] = [];
  for (let i = 0; i < req.items.length; i++) {
    parts.push(
      app.escapeHtml(req.items[i].item) +
        ' <span class="text-gray-400">(x' +
        app.escapeHtml(req.items[i].quantity) +
        ")</span>",
    );
  }
  return parts.join("<br>");
}

function findRequisition(id: number | string | null): RequisitionRecord | null {
  for (let i = 0; i < requisitionData.length; i++) {
    if (String(requisitionData[i].id) === String(id)) return requisitionData[i];
  }
  return null;
}

function openRequisitionDetails(id: number | string): void {
  activeDetailsRequisitionId = id;
  renderRequisitionDetails();
  const modal = document.getElementById("requisitionDetailsModal");
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    document.body.style.overflow = "hidden";
  }
}

function closeRequisitionDetails(): void {
  const modal = document.getElementById("requisitionDetailsModal");
  if (!modal) return;
  const changedNote = modal.querySelector(
    ".detail-general-note",
  ) as HTMLTextAreaElement | null;
  if (changedNote && changedNote.value !== changedNote.defaultValue) {
    const subtitle = document.getElementById("requisitionDetailsSubtitle");
    if (subtitle) {
      subtitle.textContent = "Save or undo the edited general note before closing.";
      subtitle.className = "text-xs text-red-600 dark:text-red-400 mt-0.5";
    }
    changedNote.focus();
    return;
  }
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
  activeDetailsRequisitionId = null;
}

function renderRequisitionDetails(): void {
  const req = findRequisition(activeDetailsRequisitionId);
  const content = document.getElementById("requisitionDetailsContent");
  const subtitle = document.getElementById("requisitionDetailsSubtitle");
  if (!req || !content) return;

  if (subtitle) {
    subtitle.textContent = req.name + " \u2022 " + req.date;
    subtitle.className = "text-xs text-gray-500 dark:text-gray-400 mt-0.5";
  }

  const displayStatus = req.is_consumed ? "consumed" : req.status;
  let html =
    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 text-sm">' +
    detailField("Name", req.name) +
    detailField("Request date", req.date) +
    detailField("Department", req.department) +
    detailField("Position", req.position) +
    detailField("Status", displayStatus) +
    detailField("Approved by", req.approved_by || "-") +
    detailField("Date returned", req.date_returned || "-") +
    detailField("Created at", req.created_at || "-") +
    "</div>";

  html +=
    '<div class="mb-5"><label class="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">General note</label>' +
    '<textarea maxlength="2000" rows="3" class="detail-general-note w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800 outline-none focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500">' +
    app.escapeHtml(req.note || "") +
    "</textarea>" +
    '<div class="flex items-center justify-between mt-2"><span class="detail-general-note-status text-xs text-gray-500" aria-live="polite"></span>' +
    '<button type="button" class="save-general-note px-3 py-1.5 text-xs font-medium text-white bg-gray-600 hover:bg-gray-700 rounded-lg">Save note</button></div></div>';

  if (req.status === "pending") {
    html +=
      '<div class="flex gap-2 mb-5"><button type="button" class="detail-approve px-3 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">Approve</button>' +
      '<button type="button" class="detail-reject px-3 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg">Reject</button></div>';
  }

  html +=
    '<h4 class="text-sm font-semibold text-gray-900 dark:text-white mb-2">Requisition items</h4><div class="space-y-3">';
  for (let i = 0; i < (req.items || []).length; i++) {
    const item = req.items![i];
    const isConsumable = parseInt(String(item.is_consumable)) === 1;
    const toggleClass = isConsumable ? "bg-amber-500" : "bg-gray-500";
    const knobClass = isConsumable ? "translate-x-5" : "translate-x-0";
    const resolved =
      (parseInt(String(item.returned_quantity)) || 0) +
      (parseInt(String(item.quantity_lost)) || 0);
    const canToggle =
      resolved < parseInt(String(item.quantity)) &&
      (req.status === "approved" ||
        req.status === "returned" ||
        req.status === "lost" ||
        req.is_consumed);
    html +=
      '<section class="rounded-lg border border-gray-200 dark:border-gray-700 p-3 sm:p-4">' +
      '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">' +
      '<div><p class="text-sm font-semibold text-gray-900 dark:text-white">' +
      app.escapeHtml(item.item) +
      "</p>" +
      '<p class="text-xs text-gray-500 dark:text-gray-400">Requested: ' +
      app.escapeHtml(item.quantity) +
      " \u2022 Returned: " +
      app.escapeHtml(String(item.returned_quantity || 0)) +
      " \u2022 Lost: " +
      app.escapeHtml(String(item.quantity_lost || 0)) +
      " \u2022 Received: " +
      app.escapeHtml(item.date_received || "-") +
      " \u2022 Added: " +
      app.escapeHtml(item.created_at || "-") +
      "</p></div>" +
      '<div class="flex items-center gap-2"><span class="detail-type-label text-xs font-medium">' +
      (isConsumable ? "Consumable" : "Returnable") +
      "</span>" +
      (canToggle
        ? '<button type="button" class="detail-type-toggle relative inline-flex h-5 w-10 items-center rounded-full transition-colors ' +
          toggleClass +
          '" data-item-id="' +
          app.escapeHtml(item.id) +
          '" data-current="' +
          (isConsumable ? "1" : "0") +
          '" aria-label="Toggle consumable or returnable"><span class="inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ' +
          knobClass +
          '"></span></button>'
        : "") +
      "</div></div>" +
      "</section>";
  }
  html += "</div>";
  content.innerHTML = html;

  const generalNote = content.querySelector(
    ".detail-general-note",
  ) as HTMLTextAreaElement | null;
  if (generalNote) generalNote.defaultValue = generalNote.value;

  const approve = content.querySelector(".detail-approve");
  const reject = content.querySelector(".detail-reject");
  if (approve)
    approve.addEventListener("click", () => {
      updateRequisitionStatus(req.id, "approved");
    });
  if (reject)
    reject.addEventListener("click", () => {
      updateRequisitionStatus(req.id, "rejected");
    });
  const toggles = content.querySelectorAll(".detail-type-toggle");
  for (let t = 0; t < toggles.length; t++) {
    toggles[t].addEventListener("click", (event) => {
      updateDetailItemType(event.currentTarget as HTMLButtonElement);
    });
  }
  const saveNoteButton = content.querySelector(".save-general-note");
  if (saveNoteButton)
    saveNoteButton.addEventListener("click", (event) => {
      saveGeneralNote(event.currentTarget as HTMLButtonElement);
    });
}

function detailField(label: string, value: unknown): string {
  return (
    '<div><p class="text-xs font-medium uppercase tracking-wide text-gray-400">' +
    app.escapeHtml(label) +
    '</p><p class="mt-1 text-gray-800 dark:text-gray-200 whitespace-pre-wrap">' +
    app.escapeHtml(value) +
    "</p></div>"
  );
}

function updateDetailItemType(button: HTMLButtonElement): void {
  if (button.disabled) return;
  const newValue = button.getAttribute("data-current") === "1" ? "0" : "1";
  const formData = new FormData();
  formData.append("item_id", String(button.getAttribute("data-item-id")));
  formData.append("is_consumable", newValue);
  button.disabled = true;
  button.classList.add("opacity-60");

  fetch("/api/requisitions/toggle-item", { method: "POST", body: formData })
    .then((response) => response.json())
    .then((raw: unknown) => {
      const data = raw as RequisitionApiResponse;
      if (!data.success) throw new Error(data.message || "Unable to update item type.");
      const req = findRequisition(activeDetailsRequisitionId);
      if (req && req.items) {
        for (let i = 0; i < req.items.length; i++) {
          if (
            String(req.items[i].id) === button.getAttribute("data-item-id")
          )
            req.items[i].is_consumable = newValue;
        }
      }
      renderRequisitionDetails();
      loadRequisitions(() => {
        if (activeDetailsRequisitionId) renderRequisitionDetails();
      }, true);
      loadApprovedRequisitions();
      loadRequisitionItems();
      window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
      window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
    })
    .catch((error: unknown) => {
      button.disabled = false;
      button.classList.remove("opacity-60");
      const parent = button.parentElement;
      if (!parent) return;
      const label = parent.querySelector(".detail-type-label");
      if (label) label.textContent = (error as Error).message;
    });
}

function saveGeneralNote(button: HTMLButtonElement): void {
  if (button.disabled) return;
  const content = document.getElementById("requisitionDetailsContent");
  const textarea = content
    ? (content.querySelector(".detail-general-note") as HTMLTextAreaElement | null)
    : null;
  const status = content
    ? (content.querySelector(".detail-general-note-status") as HTMLElement | null)
    : null;
  if (!textarea) return;
  const formData = new FormData();
  formData.append("requisition_id", String(activeDetailsRequisitionId));
  formData.append("note", textarea.value.trim());
  button.disabled = true;
  button.textContent = "Saving...";
  if (status) status.textContent = "";

  fetch("/api/requisitions/note", { method: "POST", body: formData })
    .then((response) => response.json())
    .then((raw: unknown) => {
      const data = raw as RequisitionApiResponse;
      if (!data.success) throw new Error(data.message || "Unable to save note.");
      textarea.value = data.note || "";
      textarea.defaultValue = textarea.value;
      const req = findRequisition(activeDetailsRequisitionId);
      if (req) req.note = textarea.value;
      if (status) {
        status.textContent = "Saved";
        status.className =
          "detail-general-note-status text-xs text-emerald-600 dark:text-emerald-400";
      }
    })
    .catch((error: unknown) => {
      if (status) {
        status.textContent = (error as Error).message;
        status.className =
          "detail-general-note-status text-xs text-red-600 dark:text-red-400";
      }
    })
    .then(() => {
      button.disabled = false;
      button.textContent = "Save note";
    });
}

function renderRequisitions(): void {
  const searchInput = document.getElementById(
    "requisitionSearch",
  ) as HTMLInputElement | null;
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";

  let filteredData = requisitionData.filter((req) => {
    const summary = req.item_summary || "";
    return (
      req.name.toLowerCase().indexOf(searchTerm) !== -1 ||
      summary.toLowerCase().indexOf(searchTerm) !== -1
    );
  });

  // Sort data if a sort column is active
  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  const totalPages = Math.ceil(filteredData.length / historyItemsPerPage);
  const startIndex = (requisitionCurrentPage - 1) * historyItemsPerPage;
  const paginatedData = filteredData.slice(
    startIndex,
    startIndex + historyItemsPerPage,
  );

  const tbody = document.getElementById("requisitionTableBody");
  if (!tbody) {
    return;
  }

  while (tbody.firstChild) {
    tbody.removeChild(tbody.firstChild);
  }

  if (paginatedData.length === 0) {
    const emptyTr = document.createElement("tr");
    emptyTr.innerHTML =
      '<td colspan="5" class="px-3 py-4 text-sm text-center text-gray-500">No records found</td>';
    tbody.appendChild(emptyTr);
  } else {
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < paginatedData.length; i++) {
      const req = paginatedData[i];
      let statusClass = "";
      if (req.is_consumed) {
        statusClass =
          "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300";
      } else if (req.status === "pending")
        statusClass =
          "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300";
      else if (req.status === "approved")
        statusClass =
          "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300";
      else if (req.status === "rejected")
        statusClass = "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300";
      else if (req.status === "returned")
        statusClass =
          "bg-gray-50 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300";
      else if (req.status === "lost")
        statusClass = "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300";

      const tr = document.createElement("tr");
      tr.className =
        "requisition-history-row hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer";
      tr.setAttribute("tabindex", "0");
      tr.setAttribute("role", "button");
      tr.setAttribute("aria-label", "View requisition details for " + req.name);

      const isSelected = !!selectedRequisitionIds[req.id];
      tr.innerHTML =
        '<td class="px-2 py-3 text-center"><input type="checkbox" class="requisition-select-checkbox h-4 w-4 rounded border-gray-300 text-gray-600 focus:ring-gray-500 cursor-pointer" value="' +
        app.escapeHtml(req.id) +
        '" ' +
        (isSelected ? "checked" : "") +
        ' aria-label="Select requisition"></td>' +
        '<td class="px-3 py-3 text-sm" data-label="Name">' +
        app.escapeHtml(req.name) +
        "</td>" +
        '<td class="px-3 py-3 text-sm text-gray-500" data-label="Date">' +
        app.escapeHtml(req.date) +
        "</td>" +
        '<td class="px-3 py-3 text-sm font-medium" data-label="Items">' +
        renderItemSummary(req) +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Status"><span class="px-2 py-0.5 rounded-full text-xs font-medium ' +
        statusClass +
        '">' +
        app.escapeHtml(req.is_consumed ? "consumed" : req.status) +
        "</span></td>";

      const selectionCheckbox = tr.querySelector(".requisition-select-checkbox");
      if (selectionCheckbox) {
        selectionCheckbox.addEventListener("click", (event) => {
          event.stopPropagation();
        });
        selectionCheckbox.addEventListener("change", (event) => {
          const checkbox = event.currentTarget as HTMLInputElement;
          if (checkbox.checked) {
            selectedRequisitionIds[checkbox.value] = true;
          } else {
            delete selectedRequisitionIds[checkbox.value];
          }
          syncSelectAllRequisitions();
        });
      }

      (function (row: HTMLTableRowElement, requisition: RequisitionRecord) {
        row.addEventListener("click", () => {
          openRequisitionDetails(requisition.id);
        });
        row.addEventListener("keydown", (e) => {
          const target = e.target as HTMLElement | null;
          if (target && target.classList.contains("requisition-select-checkbox"))
            return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openRequisitionDetails(requisition.id);
          }
        });
      })(tr, req);

      fragment.appendChild(tr);
    }

    tbody.appendChild(fragment);
  }

  app.renderPagination(
    "requisitionPagination",
    totalPages,
    requisitionCurrentPage,
    (page) => {
      requisitionCurrentPage = page;
      renderRequisitions();
    },
  );

  // Update sort indicators after rendering
  updateSortIndicators();
  syncSelectAllRequisitions();
}

function syncSelectAllRequisitions(): void {
  const selectAll = document.getElementById(
    "selectAllRequisitions",
  ) as HTMLInputElement | null;
  const visibleCheckboxes = document.querySelectorAll(".requisition-select-checkbox");
  if (!selectAll) {
    return;
  }
  if (visibleCheckboxes.length === 0) {
    selectAll.checked = false;
    selectAll.indeterminate = false;
    return;
  }
  let selectedCount = 0;
  for (let i = 0; i < visibleCheckboxes.length; i++) {
    const checkbox = visibleCheckboxes[i] as HTMLInputElement;
    if (checkbox.checked) {
      selectedCount++;
    }
  }
  selectAll.checked = selectedCount === visibleCheckboxes.length;
  selectAll.indeterminate = selectedCount > 0 && selectedCount < visibleCheckboxes.length;
}

function updateRequisitionStatus(
  id: number | string,
  status: "approved" | "rejected",
): void {
  const actionText = status === "approved" ? "approve" : "reject";

  app
    .confirmDialog(
      "Are you sure?",
      "You want to " + actionText + " this requisition?",
      "question",
      "Yes, " + actionText + " it!",
      status === "approved" ? "#10b981" : "#ef4444",
    )
    .then((result) => {
      if (result.isConfirmed) {
        const formData = new FormData();
        formData.append("id", String(id));
        formData.append("status", status);

        fetch("/api/requisitions/status", {
          method: "POST",
          body: formData,
        })
          .then((response) => {
            return response.json();
          })
          .then((raw: unknown) => {
            const data = raw as RequisitionApiResponse;
            if (data.success) {
              if (String(activeDetailsRequisitionId) === String(id))
                closeRequisitionDetails();
              loadRequisitions();
              if (status === "approved") {
                window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
                loadApprovedRequisitions();
              }
              loadRequisitionItems();
              app.showAlert(
                "success",
                "Updated!",
                "Requisition " + status + " successfully!",
              );
            } else {
              app.showAlert("error", "Error", data.message || "Operation failed");
            }
          });
      }
    });
}

function toggleItemConsumable(button: HTMLElement): void {
  const itemId = button.getAttribute("data-item-id");
  const current = button.getAttribute("data-current");
  const newValue = current === "1" ? "0" : "1";
  const actionText = newValue === "1" ? "consumable" : "returnable";

  app
    .confirmDialog(
      "Change item type?",
      "Convert this item to " + actionText + "?",
      "question",
      "Yes, convert it!",
      "#f59e0b",
    )
    .then((result) => {
      if (result.isConfirmed) {
        const formData = new FormData();
        formData.append("item_id", String(itemId));
        formData.append("is_consumable", newValue);

        fetch("/api/requisitions/toggle-item", {
          method: "POST",
          body: formData,
        })
          .then((response) => {
            return response.json();
          })
          .then((raw: unknown) => {
            const data = raw as RequisitionApiResponse;
            if (data.success) {
              loadRequisitions();
              loadApprovedRequisitions();
              loadRequisitionItems();
              window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
              window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
              app.showAlert(
                "success",
                "Updated!",
                "Item converted to " + actionText + " successfully!",
              );
            } else {
              app.showAlert("error", "Error", data.message || "Operation failed");
            }
          });
      }
    });
}

function loadRequisitionItems(): void {
  fetch("/api/inventory")
    .then((response) => {
      return response.json();
    })
    .then((raw: unknown) => {
      window.inventoryItems = raw as InventoryItem[];
    })
    .catch((error: unknown) => {
      console.error("Failed to load requisition items:", error);
    });
}

function loadApprovedRequisitions(): void {
  if (!window.isAdmin) {
    return;
  }

  fetch("/api/requisitions/approved")
    .then((response) => {
      return response.json();
    })
    .then((raw: unknown) => {
      window.approvedRequisitions = raw as unknown[];
    })
    .catch((error: unknown) => {
      console.error("Failed to load approved requisitions:", error);
    });
}

function exportRequisitionsCSV(): void {
  const searchInput = document.getElementById(
    "requisitionSearch",
  ) as HTMLInputElement | null;
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";

  let filteredData = requisitionData.filter((req) => {
    const summary = req.item_summary || "";
    return (
      req.name.toLowerCase().indexOf(searchTerm) !== -1 ||
      summary.toLowerCase().indexOf(searchTerm) !== -1
    );
  });

  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  let csv =
    "Name,Date,Department,Position,Items,Note,Date Returned,Status,Approved By\n";

  for (let i = 0; i < filteredData.length; i++) {
    const req = filteredData[i];
    const displayStatus = req.is_consumed ? "consumed" : req.status;

    csv +=
      app.escapeCSV(req.name) +
      "," +
      app.escapeCSV(req.date) +
      "," +
      app.escapeCSV(req.department) +
      "," +
      app.escapeCSV(req.position) +
      "," +
      app.escapeCSV(req.item_summary || "") +
      "," +
      app.escapeCSV(req.note || "") +
      "," +
      app.escapeCSV(req.date_returned || "") +
      "," +
      app.escapeCSV(displayStatus) +
      "," +
      app.escapeCSV(req.approved_by || "") +
      "\n";
  }

  app.downloadCSV(csv, "requisitions");
}

function showRequisitionReportModal(): void {
  const today = new Date().toISOString().split("T")[0];
  const firstDay = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1,
  )
    .toISOString()
    .split("T")[0];
  const selectedIds = Object.keys(selectedRequisitionIds);
  const selectedOption =
    selectedIds.length > 0
      ? '<label style="color:' +
        app.dialogColors().body +
        ';cursor:pointer;font-size:14px;"><input type="radio" name="reportSource" value="selected"> Selected requisitions (' +
        selectedIds.length +
        ")</label>"
      : '<p style="color:' +
        app.dialogColors().hint +
        ';font-size:13px;line-height:1.35;margin:0;">Select requisitions from the history table to enable selected-record reporting.</p>';

  // Read once: the markup carries inline colours, so they come from the theme.
  const colors = app.dialogColors();

  swal
    .fire<RequisitionReportValues>({
      title: "Generate Requisition Report",
      icon: "question",
      width: "560px",
      padding: "1.25rem",
      heightAuto: false,
      showCancelButton: true,
      confirmButtonColor: app.themedColor("#262626", "#404040"),
      cancelButtonColor: app.themedColor("#737373", "#525252"),
      confirmButtonText: "Generate Report",
      html:
        '<div style="color:' +
        colors.body +
        ';text-align:left;">' +
        '<p style="color:' +
        colors.muted +
        ';font-size:14px;line-height:1.4;margin:0 0 14px;">Choose the report source and enter the name of the person who prepared the report.</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">' +
        '<label style="color:' +
        colors.body +
        ';cursor:pointer;font-size:14px;"><input type="radio" name="reportSource" value="date" checked> Date range</label>' +
        selectedOption +
        "</div>" +
        '<div id="reportDateRange" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">' +
        '<div><label for="reportFromDate" style="color:' +
        colors.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">From date</label>' +
        '<input id="reportFromDate" type="date" value="' +
        firstDay +
        '" max="' +
        today +
        '" class="swal2-input" style="color:' +
        colors.field +
        ';margin:0;width:100%;"></div>' +
        '<div><label for="reportToDate" style="color:' +
        colors.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">To date</label>' +
        '<input id="reportToDate" type="date" value="' +
        today +
        '" max="' +
        today +
        '" class="swal2-input" style="color:' +
        colors.field +
        ';margin:0;width:100%;"></div></div>' +
        '<div><label for="reportPreparedBy" style="color:' +
        colors.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">Prepared By</label>' +
        '<input id="reportPreparedBy" type="text" class="swal2-input" style="color:' +
        colors.field +
        ';margin:0;width:100%;" maxlength="100"></div>' +
        "</div>",
      didOpen: (popup) => {
        prepareCompactSweetAlert(popup);
        const dateRange = document.getElementById("reportDateRange");
        const sourceOptions = document.querySelectorAll(
          'input[name="reportSource"]',
        );
        const updateSource = () => {
          const checked = document.querySelector(
            'input[name="reportSource"]:checked',
          ) as HTMLInputElement | null;
          const selectedSource = checked ? checked.value : "";
          if (dateRange) {
            dateRange.style.display =
              selectedSource === "selected" ? "none" : "grid";
          }
        };
        for (let i = 0; i < sourceOptions.length; i++) {
          sourceOptions[i].addEventListener("change", updateSource);
        }
        updateSource();
      },
      preConfirm: () => {
        const sourceInput = document.querySelector(
          'input[name="reportSource"]:checked',
        ) as HTMLInputElement | null;
        const fromDateInput = document.getElementById(
          "reportFromDate",
        ) as HTMLInputElement | null;
        const toDateInput = document.getElementById(
          "reportToDate",
        ) as HTMLInputElement | null;
        const preparedByInput = document.getElementById(
          "reportPreparedBy",
        ) as HTMLInputElement | null;
        const source = sourceInput ? sourceInput.value : "";
        const fromDate = fromDateInput ? fromDateInput.value : "";
        const toDate = toDateInput ? toDateInput.value : "";
        const preparedBy = preparedByInput ? preparedByInput.value.trim() : "";

        if (source === "date" && (!fromDate || !toDate || fromDate > toDate)) {
          Swal.showValidationMessage("Please choose a valid date range.");
          return false;
        }
        if (!preparedBy) {
          Swal.showValidationMessage("Please enter the Prepared By name.");
          return false;
        }
        return {
          source: source,
          fromDate: fromDate,
          toDate: toDate,
          preparedBy: preparedBy,
        };
      },
    })
    .then((result) => {
      if (!result.isConfirmed || !result.value) {
        return;
      }
      const params = new URLSearchParams({ prepared_by: result.value.preparedBy });
      if (result.value.source === "selected") {
        params.set("ids", Object.keys(selectedRequisitionIds).join(","));
      } else {
        params.set("from_date", result.value.fromDate);
        params.set("to_date", result.value.toDate);
      }
      window.location.href = "/api/requisitions/report?" + params.toString();
    });
}

function prepareCompactSweetAlert(popup: HTMLElement): void {
  const htmlContainer = popup.querySelector(
    ".swal2-html-container",
  ) as HTMLElement | null;
  popup.style.maxHeight = "none";
  popup.style.overflow = "visible";
  if (htmlContainer) {
    htmlContainer.style.maxHeight = "none";
    htmlContainer.style.overflow = "visible";
    htmlContainer.style.margin = "0.75rem 0 0";
  }
}

function clearRequisitions(): void {
  // Read once: the markup carries inline colours, so they come from the theme.
  const colors = app.dialogColors();
  swal
    .fire<string>({
      title: "Clear Requisition History?",
      icon: "warning",
      width: "440px",
      padding: "1.25rem",
      heightAuto: false,
      showCancelButton: true,
      confirmButtonText: "Clear Selected",
      confirmButtonColor: "#ef4444",
      cancelButtonColor: app.themedColor("#737373", "#525252"),
      html:
        '<div style="color:' +
        colors.body +
        ';text-align:left;">' +
        '<p style="color:' +
        colors.muted +
        ';font-size:14px;line-height:1.4;margin:0 0 14px;">Select which type of records to clear. This cannot be undone.</p>' +
        '<label for="clearTypeSelect" style="color:' +
        colors.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">Requisition type</label>' +
        '<select id="clearTypeSelect" class="swal2-select" style="color:' +
        colors.field +
        ';margin:0;width:100%;">' +
        '<option value="">Select type...</option>' +
        '<option value="returned">Returned</option>' +
        '<option value="consumed">Consumed</option>' +
        "</select></div>",
      didOpen: prepareCompactSweetAlert,
      preConfirm: () => {
        const select = document.getElementById(
          "clearTypeSelect",
        ) as HTMLSelectElement | null;
        const selectedType = select ? select.value : "";
        if (!selectedType) {
          Swal.showValidationMessage("Please select a type.");
          return false;
        }
        return selectedType;
      },
    })
    .then((result) => {
      if (result.isConfirmed) {
        const selectedType = result.value;

        const formData = new FormData();
        formData.append("type", String(selectedType));

        fetch("/api/requisitions/clear-by-type", {
          method: "POST",
          body: formData,
        })
          .then((response) => {
            return response.json();
          })
          .then((raw: unknown) => {
            const data = raw as RequisitionApiResponse;
            if (data.success) {
              requisitionData = [];
              requisitionCurrentPage = 1;
              currentSortColumn = null;
              currentSortDirection = "asc";
              loadRequisitions();
              loadApprovedRequisitions();
              loadRequisitionItems();
              window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
              window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
              app.showAlert(
                "success",
                "Cleared!",
                "Selected records have been deleted.",
              );
            } else {
              app.showAlert("error", "Error", data.message || "Operation failed");
            }
          });
      }
    });
}

function initRequisition(isAdmin: boolean): void {
  app.destroyRequisition();

  loadRequisitionItems();

  const requisitionForm = document.getElementById("requisitionForm");
  if (requisitionForm) {
    const formHandler: EventListener = (e) => {
      e.preventDefault();
      submitRequisition(isAdmin);
    };
    requisitionForm.addEventListener("submit", formHandler);
    eventHandlers.set("requisitionForm", {
      element: requisitionForm,
      type: "submit",
      handler: formHandler,
    });
  }

  const addItemRowBtn = document.getElementById("addItemRow");
  if (addItemRowBtn) {
    const addRowHandler: EventListener = () => {
      addItemRow();
    };
    addItemRowBtn.addEventListener("click", addRowHandler);
    eventHandlers.set("addItemRow", {
      element: addItemRowBtn,
      type: "click",
      handler: addRowHandler,
    });
  }

  const requisitionItems = document.getElementById("requisitionItems");
  if (requisitionItems) {
    const removeHandler: EventListener = (e) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest(".remove-item")) {
        const rows = document.querySelectorAll("#requisitionItems .item-row");
        if (rows.length > 1) {
          const row = target.closest(".item-row");
          if (row) {
            row.remove();
          }
        }
      }
    };
    requisitionItems.addEventListener("click", removeHandler);
    eventHandlers.set("requisitionItems-click", {
      element: requisitionItems,
      type: "click",
      handler: removeHandler,
    });

    const inputHandler: EventListener = (e) => {
      const target = e.target as HTMLInputElement | null;
      if (target && target.classList.contains("item-search")) {
        filterItemDropdownForRow(target);
      }
    };
    requisitionItems.addEventListener("input", inputHandler);
    eventHandlers.set("requisitionItems-input", {
      element: requisitionItems,
      type: "input",
      handler: inputHandler,
    });

    const focusHandler: EventListener = (e) => {
      const target = e.target as HTMLInputElement | null;
      if (target && target.classList.contains("item-search")) {
        filterItemDropdownForRow(target);
      }
    };
    requisitionItems.addEventListener("focus", focusHandler, true);
    eventHandlers.set("requisitionItems-focus", {
      element: requisitionItems,
      type: "focus",
      handler: focusHandler,
      useCapture: true,
    });
  }

  if (isAdmin) {
    loadRequisitions();
    loadApprovedRequisitions();

    const requisitionSearch = document.getElementById(
      "requisitionSearch",
    ) as HTMLInputElement | null;
    if (requisitionSearch) {
      const searchHandler: EventListener = () => {
        requisitionCurrentPage = 1;
        renderRequisitions();
      };
      requisitionSearch.addEventListener("input", searchHandler);
      eventHandlers.set("requisitionSearch", {
        element: requisitionSearch,
        type: "input",
        handler: searchHandler,
      });
    }

    const selectAllRequisitions = document.getElementById(
      "selectAllRequisitions",
    ) as HTMLInputElement | null;
    if (selectAllRequisitions) {
      const selectAllHandler: EventListener = () => {
        const visibleCheckboxes = document.querySelectorAll(
          ".requisition-select-checkbox",
        );
        for (let i = 0; i < visibleCheckboxes.length; i++) {
          const checkbox = visibleCheckboxes[i] as HTMLInputElement;
          checkbox.checked = selectAllRequisitions.checked;
          if (selectAllRequisitions.checked) {
            selectedRequisitionIds[checkbox.value] = true;
          } else {
            delete selectedRequisitionIds[checkbox.value];
          }
        }
        syncSelectAllRequisitions();
      };
      selectAllRequisitions.addEventListener("change", selectAllHandler);
      eventHandlers.set("selectAllRequisitions", {
        element: selectAllRequisitions,
        type: "change",
        handler: selectAllHandler,
      });
    }

    const generateReportBtn = document.getElementById(
      "generateRequisitionReportBtn",
    );
    if (generateReportBtn) {
      const reportHandler: EventListener = () => {
        showRequisitionReportModal();
      };
      generateReportBtn.addEventListener("click", reportHandler);
      eventHandlers.set("generateRequisitionReportBtn", {
        element: generateReportBtn,
        type: "click",
        handler: reportHandler,
      });
    }

    const exportRequisitionsBtn = document.getElementById("exportRequisitionsBtn");
    if (exportRequisitionsBtn) {
      const exportHandler: EventListener = () => {
        exportRequisitionsCSV();
      };
      exportRequisitionsBtn.addEventListener("click", exportHandler);
      eventHandlers.set("exportRequisitionsBtn", {
        element: exportRequisitionsBtn,
        type: "click",
        handler: exportHandler,
      });
    }

    const clearRequisitionsBtn = document.getElementById("clearRequisitionsBtn");
    if (clearRequisitionsBtn) {
      const clearHandler: EventListener = () => {
        clearRequisitions();
      };
      clearRequisitionsBtn.addEventListener("click", clearHandler);
      eventHandlers.set("clearRequisitionsBtn", {
        element: clearRequisitionsBtn,
        type: "click",
        handler: clearHandler,
      });
    }

    const detailsModal = document.getElementById("requisitionDetailsModal");
    const closeDetailsBtn = document.getElementById("closeRequisitionDetails");
    if (closeDetailsBtn) {
      const closeDetailsHandler: EventListener = () => {
        closeRequisitionDetails();
      };
      closeDetailsBtn.addEventListener("click", closeDetailsHandler);
      eventHandlers.set("closeRequisitionDetails", {
        element: closeDetailsBtn,
        type: "click",
        handler: closeDetailsHandler,
      });
    }
    if (detailsModal) {
      const detailsBackdropHandler: EventListener = (e) => {
        if (e.target === detailsModal) closeRequisitionDetails();
      };
      detailsModal.addEventListener("click", detailsBackdropHandler);
      eventHandlers.set("requisitionDetailsModal", {
        element: detailsModal,
        type: "click",
        handler: detailsBackdropHandler,
      });
    }
    const detailsEscapeHandler: EventListener = (event) => {
      const e = event as KeyboardEvent;
      const modal = document.getElementById("requisitionDetailsModal");
      if (e.key === "Escape" && modal && !modal.classList.contains("hidden")) {
        e.stopImmediatePropagation();
        closeRequisitionDetails();
      }
    };
    document.addEventListener("keydown", detailsEscapeHandler);
    eventHandlers.set("requisitionDetailsEscape", {
      element: document,
      type: "keydown",
      handler: detailsEscapeHandler,
    });

    // Add sort listeners to table headers
    addSortListeners();

    // Listen for refresh events from other modules
    const refreshHistoryHandler: EventListener = () => {
      loadRequisitions();
    };
    window.addEventListener("refreshRequisitionHistory", refreshHistoryHandler);
    eventHandlers.set("refreshRequisitionHistory", {
      element: window,
      type: "refreshRequisitionHistory",
      handler: refreshHistoryHandler,
    });

    const refreshApprovedHandler: EventListener = () => {
      loadApprovedRequisitions();
    };
    window.addEventListener("refreshApprovedRequisitions", refreshApprovedHandler);
    eventHandlers.set("refreshApprovedRequisitions-event", {
      element: window,
      type: "refreshApprovedRequisitions",
      handler: refreshApprovedHandler,
    });
  }
}

function destroyRequisition(): void {
  eventHandlers.forEach((config) => {
    if (config && config.element) {
      if (config.useCapture) {
        config.element.removeEventListener(config.type, config.handler, true);
      } else {
        config.element.removeEventListener(config.type, config.handler);
      }
    }
  });
  eventHandlers.clear();

  requisitionData = [];
  requisitionCurrentPage = 1;
  currentSortColumn = null;
  currentSortDirection = "asc";
  selectedRequisitionIds = {};
}

register({
  initRequisition,
  destroyRequisition,
});
