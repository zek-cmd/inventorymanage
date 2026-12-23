/**
 * Starts the dashboard and cleans it up again.
 *
 * React inserts the dashboard HTML without running scripts, so nothing here
 * waits for the document's own load event: the component that loads these
 * modules sends a DOMContentLoaded itself once the last one is in place.
 */
import { getApp } from "./registry";

import "./theme";
import "./utils";
import "./inventory";
import "./requisition";
import "./returns";
import "./users";
import "./navigation";

let isInitialized = false;
let globalClickHandler: EventListener | null = null;
const modalCloseHandlers: Array<{ element: HTMLElement; handler: EventListener }> = [];
const modalClickHandlers: Array<{ element: HTMLElement; handler: EventListener }> = [];
const customEventListeners: Array<{
  element: EventTarget;
  type: string;
  handler: EventListener;
}> = [];

/** Close a modal, clear its forms and untick every checkbox inside. */
function resetModal(modal: HTMLElement): void {
  modal.classList.add("hidden");
  const forms = modal.querySelectorAll("form");
  forms.forEach((form) => {
    if (typeof form.reset === "function") {
      form.reset();
    }
    form.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      (checkbox as HTMLInputElement).checked = false;
    });
  });
}

function registerGlobalClickHandler(isAdmin: boolean): void {
  globalClickHandler = (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest(".item-search") && !target.closest(".item-dropdown")) {
      document.querySelectorAll(".item-dropdown").forEach((dropdown) => {
        dropdown.classList.add("hidden");
      });
    }

    if (isAdmin) {
      if (!target.closest("#returnRequisitionSearch") && !target.closest("#returnRequisitionDropdown")) {
        const returnDropdown = document.getElementById("returnRequisitionDropdown");
        if (returnDropdown) {
          returnDropdown.classList.add("hidden");
        }
      }
    }
  };

  document.addEventListener("click", globalClickHandler);
}

function initAdminModals(): void {
  document.querySelectorAll(".modal-close").forEach((button) => {
    const handler: EventListener = (event) => {
      const modal = (event.currentTarget as HTMLElement).closest(".fixed");
      if (modal) {
        resetModal(modal as HTMLElement);
      }
    };
    button.addEventListener("click", handler);
    modalCloseHandlers.push({ element: button as HTMLElement, handler });
  });

  const modalIds = ["addInventoryModal", "editInventoryModal", "addUserModal", "editUserModal"];
  for (const modalId of modalIds) {
    const modal = document.getElementById(modalId);
    if (modal) {
      const modalHandler: EventListener = (event) => {
        if (event.target === modal) {
          resetModal(modal);
        }
      };
      modal.addEventListener("click", modalHandler);
      modalClickHandlers.push({ element: modal, handler: modalHandler });
    }
  }

  const escapeHandler: EventListener = (event) => {
    if ((event as KeyboardEvent).key === "Escape") {
      document.querySelectorAll(".fixed:not(.hidden)").forEach((openModal) => {
        resetModal(openModal as HTMLElement);
      });
    }
  };
  document.addEventListener("keydown", escapeHandler);
  customEventListeners.push({ element: document, type: "keydown", handler: escapeHandler });
}

function startDashboard(): void {
  if (isInitialized) {
    return;
  }

  const app = getApp();
  const isAdmin = window.isAdmin || false;

  app.initTheme();
  app.initNavigation();

  app.initInventory(isAdmin);
  app.initRequisition(isAdmin);

  if (isAdmin) {
    app.initReturns();
    app.initUsers();
    initAdminModals();
  }

  registerGlobalClickHandler(isAdmin);

  isInitialized = true;
}

function destroyApp(): void {
  if (!isInitialized) {
    return;
  }

  const app = getApp();

  if (globalClickHandler) {
    document.removeEventListener("click", globalClickHandler);
    globalClickHandler = null;
  }

  for (const item of modalCloseHandlers) {
    item.element.removeEventListener("click", item.handler);
  }
  modalCloseHandlers.length = 0;

  for (const item of modalClickHandlers) {
    item.element.removeEventListener("click", item.handler);
  }
  modalClickHandlers.length = 0;

  for (const item of customEventListeners) {
    item.element.removeEventListener(item.type, item.handler);
  }
  customEventListeners.length = 0;

  app.destroyUsers();
  app.destroyReturns();
  app.destroyRequisition();
  app.destroyInventory();
  app.destroyNavigation();
  app.destroyTheme();

  app.cleanAllPagination();

  delete window.inventoryItems;
  delete window.approvedRequisitions;

  isInitialized = false;
}

document.addEventListener("DOMContentLoaded", () => {
  startDashboard();
});

window.addEventListener("beforeunload", () => {
  destroyApp();
});

window.addEventListener("pagehide", () => {
  destroyApp();
});

getApp().destroyApp = destroyApp;
