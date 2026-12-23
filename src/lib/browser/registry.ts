/**
 * The one object every dashboard module registers its functions on.
 *
 * The modules load in a fixed order and call each other by name through this
 * object (app.renderInventory, app.escapeHtml, and so on), so the registry is
 * handed out as one shared value rather than imported piece by piece.
 */
import type { InventoryAppApi } from "./types";

/** The shared registry, created on first use. */
export function getApp(): InventoryAppApi {
  if (!window.InventoryAppRegistry) {
    // The modules fill it in as they load; it is complete before any of them
    // is called, because the dashboard starts work on DOMContentLoaded.
    window.InventoryAppRegistry = {} as InventoryAppApi;
  }
  return window.InventoryAppRegistry;
}

/** Add this module's functions to the registry. */
export function register(patch: Partial<InventoryAppApi>): void {
  Object.assign(getApp(), patch);
}
