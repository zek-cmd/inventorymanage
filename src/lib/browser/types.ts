/**
 * Shared types for the dashboard's browser code.
 *
 * The dashboard behaviour lives in TypeScript modules under src/lib/browser/
 * and they all register their functions on one object, window.InventoryApp,
 * exactly like the plain scripts did before. Keeping that single object means
 * the modules keep working in the same load order and the same HTML keeps
 * calling the same names.
 */
import type { SweetAlertIcon, SweetAlertResult } from "sweetalert2";

/** One row of the inventory table, as /api/inventory returns it. */
export interface InventoryItem {
  id: number;
  item: string;
  category?: string | null;
  quantity: number | string;
  date_added?: string | null;
  /** 1 (or true) for a consumable item, 0 (or false) for a returnable one. */
  is_consumable: number | string | boolean;
  [key: string]: unknown;
}

/** The result a SweetAlert dialog resolves with. */
export type AlertResult = SweetAlertResult<unknown>;

/** A function SweetAlert runs to validate a dialog before confirming. */
export type AlertPreConfirm = (
  inputValue?: unknown,
) => unknown | Promise<unknown>;

/** The full set of functions the dashboard modules publish. */
export interface InventoryAppApi {
  // utils
  renderPagination(
    paginationId: string,
    totalPages: number,
    currentPage: number,
    callback: (page: number) => void,
  ): void;
  cleanAllPagination(): void;
  escapeCSV(value: unknown): string;
  downloadCSV(csv: string, prefix: string): void;
  showAlert(
    type: SweetAlertIcon,
    title: string,
    text: string,
    timer?: number,
  ): Promise<AlertResult>;
  confirmDialog(
    title: string,
    text: string,
    icon?: SweetAlertIcon,
    confirmText?: string,
    confirmColor?: string,
    customHtml?: string,
    preConfirmFn?: AlertPreConfirm,
  ): Promise<AlertResult>;
  escapeHtml(text: unknown): string;
  isDarkMode(): boolean;
  themedColor(lightColor: string, darkColor: string): string;
  dialogColors(): { body: string; muted: string; hint: string; field: string };

  // theme
  initTheme(): void;
  destroyTheme(): void;

  // navigation
  initNavigation(): void;
  destroyNavigation(): void;

  // inventory
  initInventory(isAdmin: boolean): void;
  loadInventory(): Promise<InventoryItem[]>;
  renderInventory(isAdmin: boolean): void;
  editInventory(id: number | string): void;
  deleteInventory(id: number | string): void;
  destroyInventory(): void;

  // requisition
  initRequisition(isAdmin: boolean): void;
  destroyRequisition(): void;

  // returns
  initReturns(): void;
  destroyReturns(): void;

  // users
  initUsers(): void;
  destroyUsers(): void;

  // start-up and tear-down (app.js)
  destroyApp(): void;
}

/** Events the modules send to each other through window. */
export interface DashboardEventMap {
  refreshInventoryDisplay: CustomEvent<undefined>;
  refreshRequisitionHistory: CustomEvent<undefined>;
  refreshApprovedRequisitions: CustomEvent<undefined>;
  refreshReturns: CustomEvent<undefined>;
}

declare global {
  interface Window {
    /** Every dashboard module registers its functions here. */
    InventoryAppRegistry?: InventoryAppApi;
    /** Set by the dashboard page before any module starts. */
    isAdmin?: boolean;
    /** The inventory rows last loaded, shared with the requisition screens. */
    inventoryItems?: InventoryItem[];
    /** The approved requisitions last loaded, shared with the returns screen. */
    approvedRequisitions?: unknown[];
  }
}
