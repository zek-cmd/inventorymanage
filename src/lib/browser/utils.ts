/**
 * Shared helpers used by every dashboard screen: pagination, CSV export,
 * alerts and escaping.
 *
 * Ported from the dashboard's original helper script. The behaviour is unchanged; the only
 * additions are the types, so a mistake in a call is caught while compiling.
 */
import Swal, { type SweetAlertOptions } from "sweetalert2";

import { getApp, register } from "./registry";
import type { AlertPreConfirm, AlertResult } from "./types";
import { swal } from "./sweet-alert";

/** The listeners added for one pagination bar, kept so they can be removed. */
interface PaginationHandler {
  element: HTMLElement;
  type: string;
  handler: EventListener;
}

const paginationElements = new Map<string, PaginationHandler[]>();

function cleanupPagination(paginationId: string): void {
  const handlers = paginationElements.get(paginationId);
  if (handlers && handlers.length > 0) {
    for (const item of handlers) {
      item.element.removeEventListener(item.type, item.handler);
    }
    paginationElements.delete(paginationId);
  }
}

/** Draw the Prev/1/2/.../Next bar for a table and wire up its buttons. */
function renderPagination(
  paginationId: string,
  totalPages: number,
  currentPage: number,
  callback: (page: number) => void,
): void {
  const pagination = document.getElementById(paginationId);
  if (!pagination) {
    return;
  }

  cleanupPagination(paginationId);

  while (pagination.firstChild) {
    pagination.removeChild(pagination.firstChild);
  }

  if (totalPages <= 1) {
    return;
  }

  const paginationHandlers: PaginationHandler[] = [];
  const addButton = (
    label: string,
    className: string,
    disabled: boolean,
    onClick: (event: Event) => void,
  ): void => {
    const button = document.createElement("button");
    button.className = className;
    button.textContent = label;
    button.disabled = disabled;
    button.addEventListener("click", onClick);
    paginationHandlers.push({ element: button, type: "click", handler: onClick });
    pagination.appendChild(button);
  };

  addButton(
    "Prev",
    "px-3 py-1.5 text-sm rounded-lg transition-all " +
      (currentPage === 1
        ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"),
    currentPage === 1,
    (event) => {
      event.preventDefault();
      if (currentPage > 1) {
        callback(currentPage - 1);
      }
    },
  );

  for (let page = 1; page <= totalPages; page++) {
    const isActive = currentPage === page;
    const pageClassName =
      "px-3 py-1.5 text-sm rounded-lg transition-all cursor-pointer " +
      (isActive
        ? "bg-gray-600 text-white shadow-sm"
        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800");
    addButton(String(page), pageClassName, false, (event) => {
      event.preventDefault();
      callback(page);
    });
  }

  addButton(
    "Next",
    "px-3 py-1.5 text-sm rounded-lg transition-all " +
      (currentPage === totalPages
        ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"),
    currentPage === totalPages,
    (event) => {
      event.preventDefault();
      if (currentPage < totalPages) {
        callback(currentPage + 1);
      }
    },
  );

  paginationElements.set(paginationId, paginationHandlers);
}

function cleanAllPagination(): void {
  for (const key of Array.from(paginationElements.keys())) {
    cleanupPagination(key);
  }
  paginationElements.clear();
}

/** Quote a CSV cell so commas, quotes and line breaks do not break the file. */
function escapeCSV(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  if (str.indexOf(",") !== -1 || str.indexOf('"') !== -1 || str.indexOf("\n") !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/** Save the given CSV text as inventory_20240131_142500.csv. */
function downloadCSV(csv: string, prefix: string): void {
  const now = new Date();
  const timestamp =
    now.getFullYear() +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0") +
    "_" +
    String(now.getHours()).padStart(2, "0") +
    String(now.getMinutes()).padStart(2, "0") +
    String(now.getSeconds()).padStart(2, "0");

  const filename = prefix + "_" + timestamp + ".csv";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 100);
}

/** A short self-closing status message ("Saved!", "Deleted!"). */
function showAlert(
  type: SweetAlertOptions["icon"],
  title: string,
  text: string,
  timer = 2000,
): Promise<AlertResult> {
  return swal.fire({
    icon: type,
    title,
    text,
    timer,
    showConfirmButton: false,
  });
}

/** A yes/no dialog, used before anything is deleted or approved. */
function confirmDialog(
  title: string,
  text: string,
  icon: SweetAlertOptions["icon"] = "warning",
  confirmText = "Yes",
  confirmColor = "#d33",
  customHtml?: string,
  preConfirmFn?: AlertPreConfirm,
): Promise<AlertResult> {
  const config: SweetAlertOptions = {
    title,
    text,
    icon,
    showCancelButton: true,
    confirmButtonColor: confirmColor,
    cancelButtonColor: isDarkMode() ? "#525252" : "#a3a3a3",
    confirmButtonText: confirmText,
  };

  if (customHtml) {
    config.html = customHtml;
  }

  if (preConfirmFn) {
    config.preConfirm = preConfirmFn;
  }

  return swal.fire(config);
}

/** Make text safe to drop inside a table cell. */
function escapeHtml(text: unknown): string {
  if (!text) {
    return "";
  }
  const div = document.createElement("div");
  div.appendChild(document.createTextNode(String(text)));
  return div.innerHTML;
}

/**
 * True while dark mode is on. Dialogs styled by class need nothing extra, the
 * .dark rules in globals.css recolour them; dialogs whose markup carries
 * inline colours use this to pick a matching set, because an inline style
 * beats the stylesheet.
 */
function isDarkMode(): boolean {
  return document.documentElement.classList.contains("dark");
}

/** The chosen colour in dark mode, the other one in light mode. */
function themedColor(lightColor: string, darkColor: string): string {
  return isDarkMode() ? darkColor : lightColor;
}

/**
 * Body, muted and hint text plus field text for a dialog with inline colours:
 * black and gray in light mode, gray on black in dark mode.
 */
function dialogColors(): {
  body: string;
  muted: string;
  hint: string;
  field: string;
} {
  return isDarkMode()
    ? { body: "#e5e5e5", muted: "#d4d4d4", hint: "#a3a3a3", field: "#f5f5f5" }
    : { body: "#262626", muted: "#525252", hint: "#737373", field: "#171717" };
}

register({
  renderPagination,
  cleanAllPagination,
  escapeCSV,
  downloadCSV,
  showAlert,
  confirmDialog,
  escapeHtml,
  isDarkMode,
  themedColor,
  dialogColors,
});

export { getApp };
export { Swal };
