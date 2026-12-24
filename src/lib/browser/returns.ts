/**
 * The Returns screen: booking items back from an approved requisition, the
 * return history table with sorting and CSV export, and the return details
 * modal.
 *
 * Ported from the dashboard's original module. The behaviour is unchanged;
 * the only additions are the types and the ES module wiring, so the dashboard
 * keeps calling the same two names on the registry.
 */
import { getApp, register } from "./registry";

/** One row of the return history table, as /api/returns returns it. */
interface ReturnRecord {
  id: number | string;
  requisition_id: number | string;
  name?: string | null;
  item: string;
  quantity_returned: number | string;
  quantity_lost: number | string;
  return_date: string;
  checked_by?: string | null;
  remarks?: string | null;
  requisition_status?: string | null;
  request_date?: string | null;
  department?: string | null;
  position?: string | null;
  created_at?: string | null;
  approved_by?: string | null;
  requisition_note?: string | null;
}

/** One item of an approved requisition, as /api/requisitions/items returns it. */
interface RequisitionItem {
  id: number | string;
  item: string;
  quantity: number | string;
  returned_quantity?: number | string | null;
  quantity_lost?: number | string | null;
  is_consumable: number | string | boolean;
}

/** One approved requisition, as window.approvedRequisitions holds them. */
interface ApprovedRequisition {
  id: number | string;
  name?: string | null;
  items?: RequisitionItem[] | null;
}

/** One item the user filled in, sent along with the return. */
interface ReturnItemToProcess {
  id: string;
  name: string;
  qty_returned: number;
  qty_lost: number;
}

/** One listener added for this screen, kept so it can be removed again. */
interface StoredHandler {
  element: EventTarget;
  type: string;
  handler: EventListener;
}

let returnData: ReturnRecord[] = [];
let returnCurrentPage = 1;
const historyItemsPerPage = 5;
const eventHandlers = new Map<string, StoredHandler>();
let currentSortColumn: string | null = null;
let currentSortDirection: "asc" | "desc" = "asc";
let activeReturnId: number | string | null = null;

function initReturns(): void {
  if (!window.isAdmin) {
    return;
  }

  destroyReturns();

  loadReturns();

  const returnForm = document.getElementById("returnForm");
  if (returnForm) {
    const formHandler: EventListener = (e) => {
      e.preventDefault();
      processReturn();
    };
    returnForm.addEventListener("submit", formHandler);
    eventHandlers.set("returnForm", {
      element: returnForm,
      type: "submit",
      handler: formHandler,
    });
  }

  const returnRequisitionSearch = document.getElementById(
    "returnRequisitionSearch",
  ) as HTMLInputElement | null;
  if (returnRequisitionSearch) {
    const searchHandler: EventListener = (event) => {
      const input = event.currentTarget as HTMLInputElement;
      filterRequisitionDropdown(input.value);
    };
    returnRequisitionSearch.addEventListener("input", searchHandler);
    eventHandlers.set("returnRequisitionSearch-input", {
      element: returnRequisitionSearch,
      type: "input",
      handler: searchHandler,
    });

    const focusHandler: EventListener = (event) => {
      const input = event.currentTarget as HTMLInputElement;
      filterRequisitionDropdown(input.value);
    };
    returnRequisitionSearch.addEventListener("focus", focusHandler);
    eventHandlers.set("returnRequisitionSearch-focus", {
      element: returnRequisitionSearch,
      type: "focus",
      handler: focusHandler,
    });
  }

  const returnSearch = document.getElementById(
    "returnSearch",
  ) as HTMLInputElement | null;
  if (returnSearch) {
    const returnSearchHandler: EventListener = () => {
      returnCurrentPage = 1;
      renderReturns();
    };
    returnSearch.addEventListener("input", returnSearchHandler);
    eventHandlers.set("returnSearch", {
      element: returnSearch,
      type: "input",
      handler: returnSearchHandler,
    });
  }

  const exportReturnsBtn = document.getElementById("exportReturnsBtn");
  if (exportReturnsBtn) {
    const exportHandler: EventListener = () => {
      exportReturnsCSV();
    };
    exportReturnsBtn.addEventListener("click", exportHandler);
    eventHandlers.set("exportReturnsBtn", {
      element: exportReturnsBtn,
      type: "click",
      handler: exportHandler,
    });
  }

  const clearReturnsBtn = document.getElementById("clearReturnsBtn");
  if (clearReturnsBtn) {
    const clearHandler: EventListener = () => {
      clearReturns();
    };
    clearReturnsBtn.addEventListener("click", clearHandler);
    eventHandlers.set("clearReturnsBtn", {
      element: clearReturnsBtn,
      type: "click",
      handler: clearHandler,
    });
  }

  const returnDetailsModal = document.getElementById("returnDetailsModal");
  const closeReturnDetailsBtn = document.getElementById("closeReturnDetails");
  if (closeReturnDetailsBtn) {
    const closeDetailsHandler: EventListener = () => {
      closeReturnDetails();
    };
    closeReturnDetailsBtn.addEventListener("click", closeDetailsHandler);
    eventHandlers.set("closeReturnDetails", {
      element: closeReturnDetailsBtn,
      type: "click",
      handler: closeDetailsHandler,
    });
  }
  if (returnDetailsModal) {
    const backdropHandler: EventListener = (e) => {
      if (e.target === returnDetailsModal) closeReturnDetails();
    };
    returnDetailsModal.addEventListener("click", backdropHandler);
    eventHandlers.set("returnDetailsModal", {
      element: returnDetailsModal,
      type: "click",
      handler: backdropHandler,
    });
  }
  const detailsEscapeHandler: EventListener = (e) => {
    const modal = document.getElementById("returnDetailsModal");
    const key = (e as KeyboardEvent).key;
    if (key === "Escape" && modal && !modal.classList.contains("hidden")) {
      e.stopImmediatePropagation();
      closeReturnDetails();
    }
  };
  document.addEventListener("keydown", detailsEscapeHandler);
  eventHandlers.set("returnDetailsEscape", {
    element: document,
    type: "keydown",
    handler: detailsEscapeHandler,
  });

  // Add sort listeners to table headers
  addSortListeners();

  // Listen for events from other modules to refresh return dropdown data
  const refreshDropdownHandler: EventListener = () => {
    const reqIdInput = document.getElementById(
      "returnRequisitionId",
    ) as HTMLInputElement | null;
    const reqIdValue = reqIdInput ? reqIdInput.value : "";

    if (reqIdValue) {
      // A requisition is selected — reload its items
      loadReturnItems(reqIdValue);
    } else {
      // No requisition selected — clear stale dropdown state
      const dropdown = document.getElementById("returnRequisitionDropdown");
      if (dropdown) {
        dropdown.classList.add("hidden");
        while (dropdown.firstChild) {
          dropdown.removeChild(dropdown.firstChild);
        }
      }

      const searchInput = document.getElementById(
        "returnRequisitionSearch",
      ) as HTMLInputElement | null;
      if (searchInput) searchInput.value = "";

      const itemsContainer = document.getElementById("returnItems");
      if (itemsContainer) {
        itemsContainer.innerHTML =
          '<div class="text-xs text-gray-500 dark:text-gray-400 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg text-center">Select a requisition to load items</div>';
      }
    }
  };
  window.addEventListener("refreshApprovedRequisitions", refreshDropdownHandler);
  eventHandlers.set("refreshApprovedRequisitions", {
    element: window,
    type: "refreshApprovedRequisitions",
    handler: refreshDropdownHandler,
  });

  const refreshReturnsHandler: EventListener = () => {
    loadReturns();
  };
  window.addEventListener("refreshReturns", refreshReturnsHandler);
  eventHandlers.set("refreshReturns", {
    element: window,
    type: "refreshReturns",
    handler: refreshReturnsHandler,
  });
}

function sortData(
  data: ReturnRecord[],
  column: string,
  direction: "asc" | "desc",
): ReturnRecord[] {
  return data.slice().sort((a, b) => {
    let valueA: string | number;
    let valueB: string | number;

    switch (column) {
      case "requisition_id":
        valueA = parseInt(String(a.requisition_id)) || 0;
        valueB = parseInt(String(b.requisition_id)) || 0;
        break;
      case "name":
        valueA = (a.name || "").toLowerCase();
        valueB = (b.name || "").toLowerCase();
        break;
      case "item":
        valueA = (a.item || "").toLowerCase();
        valueB = (b.item || "").toLowerCase();
        break;
      case "quantity_returned":
        valueA = parseInt(String(a.quantity_returned)) || 0;
        valueB = parseInt(String(b.quantity_returned)) || 0;
        break;
      case "quantity_lost":
        valueA = parseInt(String(a.quantity_lost)) || 0;
        valueB = parseInt(String(b.quantity_lost)) || 0;
        break;
      case "return_date":
        valueA = a.return_date || "";
        valueB = b.return_date || "";
        break;
      case "checked_by":
        valueA = (a.checked_by || "").toLowerCase();
        valueB = (b.checked_by || "").toLowerCase();
        break;
      case "remarks":
        valueA = (a.remarks || "").toLowerCase();
        valueB = (b.remarks || "").toLowerCase();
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
  const sortableHeaders: { id: string; column: string }[] = [
    { id: "sortReturnReqId", column: "requisition_id" },
    { id: "sortReturnName", column: "name" },
    { id: "sortReturnItem", column: "item" },
    { id: "sortReturnDate", column: "return_date" },
  ];

  for (const header of sortableHeaders) {
    const element = document.getElementById(header.id) as HTMLElement | null;

    if (element) {
      const sortHandler: EventListener = () => {
        const column = header.column;
        if (currentSortColumn === column) {
          currentSortDirection = currentSortDirection === "asc" ? "desc" : "asc";
        } else {
          currentSortColumn = column;
          currentSortDirection = "asc";
        }

        returnCurrentPage = 1;
        renderReturns();
        updateSortIndicators();
      };

      element.addEventListener("click", sortHandler);
      element.style.cursor = "pointer";
      element.classList.add("select-none");
      eventHandlers.set("sort" + header.column, {
        element: element,
        type: "click",
        handler: sortHandler,
      });
    }
  }
}

function updateSortIndicators(): void {
  const allHeaders = document.querySelectorAll<HTMLElement>(
    '#returnSection [id^="sortReturn"]',
  );
  for (const header of Array.from(allHeaders)) {
    const existingArrow = header.querySelector(".sort-arrow");
    if (existingArrow) {
      existingArrow.remove();
    }
    header.classList.remove("text-gray-900", "dark:text-white");
    header.classList.add("text-gray-500", "dark:text-gray-400");
  }

  if (currentSortColumn) {
    const columnMap: Record<string, string> = {
      requisition_id: "sortReturnReqId",
      name: "sortReturnName",
      item: "sortReturnItem",
      quantity_returned: "sortReturnQty",
      quantity_lost: "sortReturnQtyLost",
      return_date: "sortReturnDate",
      checked_by: "sortReturnCheckedBy",
      remarks: "sortReturnRemarks",
    };

    const headerId = columnMap[currentSortColumn];
    const activeHeader = document.getElementById(headerId) as HTMLElement | null;

    if (activeHeader) {
      activeHeader.classList.remove("text-gray-500", "dark:text-gray-400");
      activeHeader.classList.add("text-gray-900", "dark:text-white");

      const arrow = document.createElement("span");
      arrow.className = "sort-arrow ml-1 inline-block text-xs";
      arrow.textContent = currentSortDirection === "asc" ? " ▲" : " ▼";
      activeHeader.appendChild(arrow);
    }
  }
}

function filterRequisitionDropdown(query: string): void {
  const dropdown = document.getElementById("returnRequisitionDropdown");
  if (!dropdown) {
    return;
  }

  const requisitions: ApprovedRequisition[] =
    (window.approvedRequisitions as ApprovedRequisition[] | undefined) || [];
  const filtered = requisitions.filter((req) => {
    if (!req.items || req.items.length === 0) {
      return false;
    }

    // Filter to only returnable items
    const returnableItems = req.items.filter((item) => {
      return parseInt(String(item.is_consumable)) !== 1;
    });

    if (returnableItems.length === 0) {
      return false;
    }

    const itemNames = returnableItems
      .map((i) => {
        return i.item + " (Qty: " + i.quantity + ")";
      })
      .join(", ");

    const searchStr = (
      "#" + req.id + " - " + req.name + " - " + itemNames
    ).toLowerCase();
    return searchStr.indexOf(query.toLowerCase()) !== -1;
  });

  while (dropdown.firstChild) {
    dropdown.removeChild(dropdown.firstChild);
  }

  if (filtered.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.className =
      "px-3 py-2 text-sm text-gray-500 dark:text-gray-400";
    emptyLi.textContent = "No requisitions found";
    dropdown.appendChild(emptyLi);
  } else {
    const fragment = document.createDocumentFragment();

    for (const req of filtered) {
      // Filter to only returnable items for display
      const requisitionItems: RequisitionItem[] = req.items || [];
      const returnableItems = requisitionItems.filter((item) => {
        return parseInt(String(item.is_consumable)) !== 1;
      });

      const itemNames = returnableItems
        .map((item) => {
          return item.item + " (Qty: " + item.quantity + ")";
        })
        .join(", ");

      const li = document.createElement("li");
      li.className =
        "px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer text-gray-900 dark:text-gray-100 transition-colors";
      li.textContent = "#" + req.id + " - " + req.name + " - " + itemNames;

      const reqData = req;
      const dropdownEl = dropdown;
      li.addEventListener("click", () => {
        const returnRequisitionSearch = document.getElementById(
          "returnRequisitionSearch",
        ) as HTMLInputElement | null;
        const returnRequisitionId = document.getElementById(
          "returnRequisitionId",
        ) as HTMLInputElement | null;

        if (returnRequisitionSearch)
          returnRequisitionSearch.value = "#" + reqData.id + " - " + reqData.name;
        if (returnRequisitionId) returnRequisitionId.value = String(reqData.id);

        loadReturnItems(String(reqData.id));
        dropdownEl.classList.add("hidden");
      });

      fragment.appendChild(li);
    }

    dropdown.appendChild(fragment);
  }

  dropdown.classList.remove("hidden");
}

function loadReturnItems(requisitionId: string): void {
  const app = getApp();
  fetch("/api/requisitions/items?id=" + requisitionId)
    .then((response) => {
      return response.json();
    })
    .then((rawItems: unknown) => {
      const container = document.getElementById("returnItems");
      if (!container) {
        return;
      }

      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }

      let items: RequisitionItem[] = Array.isArray(rawItems)
        ? (rawItems as RequisitionItem[])
        : [rawItems as RequisitionItem];

      if (items.length === 0) {
        const emptyDiv = document.createElement("div");
        emptyDiv.className =
          "text-xs text-gray-500 dark:text-gray-400 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg text-center";
        emptyDiv.textContent = "No items available for return";
        container.appendChild(emptyDiv);
        return;
      }

      const fragment = document.createDocumentFragment();

      for (const item of items) {
        const totalResolved =
          (parseInt(String(item.returned_quantity)) || 0) +
          (parseInt(String(item.quantity_lost)) || 0);
        const remaining = parseInt(String(item.quantity)) - totalResolved;

        if (remaining > 0 && parseInt(String(item.is_consumable)) !== 1) {
          const itemRow = document.createElement("div");
          itemRow.className =
            "return-item-row flex flex-col xs:flex-row gap-2 items-stretch xs:items-start bg-gray-50 dark:bg-gray-800 rounded-lg p-2 xs:p-3";
          itemRow.innerHTML =
            '<div class="flex-1">' +
            '<div class="text-xs xs:text-sm font-medium text-gray-900 dark:text-white mb-1">' +
            app.escapeHtml(item.item) +
            "</div>" +
            '<div class="text-xs text-gray-500 dark:text-gray-400">' +
            "Requested: " +
            item.quantity +
            " | " +
            "Returned: " +
            (item.returned_quantity || 0) +
            " | " +
            "Lost: " +
            (item.quantity_lost || 0) +
            " | " +
            '<span class="font-medium text-gray-600 dark:text-gray-400">Remaining: ' +
            remaining +
            "</span>" +
            "</div>" +
            '<input type="hidden" class="return-item-id" value="' +
            item.id +
            '">' +
            '<input type="hidden" class="return-item-name" value="' +
            app.escapeHtml(item.item) +
            '">' +
            '<input type="hidden" class="return-item-max" value="' +
            remaining +
            '">' +
            "</div>" +
            '<div class="flex gap-2 items-end">' +
            "<div>" +
            '<label class="block text-xs text-gray-500 dark:text-gray-400 mb-0.5">Returned</label>' +
            '<input type="number" min="0" max="' +
            remaining +
            '" value="0" class="return-qty w-20 xs:w-24 px-2 xs:px-3 py-1.5 xs:py-2 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all">' +
            "</div>" +
            "<div>" +
            '<label class="block text-xs text-gray-500 dark:text-gray-400 mb-0.5">Lost</label>' +
            '<input type="number" min="0" max="' +
            remaining +
            '" value="0" class="return-qty-lost w-20 xs:w-24 px-2 xs:px-3 py-1.5 xs:py-2 text-xs xs:text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 focus:ring-2 focus:ring-gray-500/20 focus:border-gray-500 outline-none transition-all">' +
            "</div>" +
            "</div>";

          fragment.appendChild(itemRow);
        }
      }

      if (fragment.children.length === 0) {
        const allReturnedDiv = document.createElement("div");
        allReturnedDiv.className =
          "text-xs text-gray-500 dark:text-gray-400 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg text-center";
        allReturnedDiv.textContent = "All items have been fully returned";
        container.appendChild(allReturnedDiv);
      } else {
        container.appendChild(fragment);

        const qtyInputs = container.querySelectorAll<HTMLInputElement>(
          ".return-qty, .return-qty-lost",
        );
        for (const input of Array.from(qtyInputs)) {
          input.addEventListener("input", (event: Event) => {
            const thisInput = event.currentTarget as HTMLInputElement;
            const row = thisInput.closest(".return-item-row");
            const maxInput = row?.querySelector(
              ".return-item-max",
            ) as HTMLInputElement | null;
            const qtyReturned =
              parseInt(
                (row?.querySelector(".return-qty") as HTMLInputElement | null)
                  ?.value ?? "",
              ) || 0;
            const qtyLost =
              parseInt(
                (
                  row?.querySelector(
                    ".return-qty-lost",
                  ) as HTMLInputElement | null
                )?.value ?? "",
              ) || 0;
            const max = parseInt(maxInput?.value ?? "") || 0;

            if (qtyReturned + qtyLost > max) {
              thisInput.value = String(
                Math.max(
                  0,
                  max -
                    (thisInput.classList.contains("return-qty")
                      ? qtyLost
                      : qtyReturned),
                ),
              );
            }
          });
        }
      }
    })
    .catch((error) => {
      console.error("Failed to load return items:", error);
    });
}

function processReturn(): void {
  const app = getApp();
  const requisitionId = document.getElementById(
    "returnRequisitionId",
  ) as HTMLInputElement | null;
  const returnDate = document.getElementById(
    "returnDate",
  ) as HTMLInputElement | null;
  const returnCheckedBy = document.getElementById(
    "returnCheckedBy",
  ) as HTMLInputElement | null;
  const returnRemarks = document.getElementById(
    "returnRemarks",
  ) as HTMLTextAreaElement | null;

  const reqIdValue = requisitionId ? requisitionId.value : "";

  if (!reqIdValue) {
    void app.showAlert("error", "Error", "Please select a requisition.");
    return;
  }

  const itemRows = document.querySelectorAll("#returnItems .return-item-row");
  const itemsToProcess: ReturnItemToProcess[] = [];

  for (const row of Array.from(itemRows)) {
    const itemId = (
      row.querySelector(".return-item-id") as HTMLInputElement | null
    )?.value;
    const itemName = (
      row.querySelector(".return-item-name") as HTMLInputElement | null
    )?.value;
    const qtyReturned =
      parseInt(
        (row.querySelector(".return-qty") as HTMLInputElement | null)?.value ??
          "",
      ) || 0;
    const qtyLost =
      parseInt(
        (row.querySelector(".return-qty-lost") as HTMLInputElement | null)
          ?.value ?? "",
      ) || 0;

    if (qtyReturned > 0 || qtyLost > 0) {
      itemsToProcess.push({
        id: itemId ?? "",
        name: itemName ?? "",
        qty_returned: qtyReturned,
        qty_lost: qtyLost,
      });
    }
  }

  if (itemsToProcess.length === 0) {
    void app.showAlert(
      "error",
      "Error",
      "Please enter at least one quantity to return or mark as lost.",
    );
    return;
  }

  const formData = new FormData();
  formData.append("requisition_id", reqIdValue);
  formData.append("return_date", returnDate ? returnDate.value : "");
  formData.append("checked_by", returnCheckedBy ? returnCheckedBy.value : "");
  formData.append("remarks", returnRemarks ? returnRemarks.value : "");
  formData.append("items", JSON.stringify(itemsToProcess));

  fetch("/api/returns/process", {
    method: "POST",
    body: formData,
  })
    .then((response) => {
      return response.json();
    })
    .then((data: { success?: boolean; message?: string }) => {
      if (data.success) {
        const returnForm = document.getElementById(
          "returnForm",
        ) as HTMLFormElement | null;
        if (returnForm) returnForm.reset();

        const returnReqId = document.getElementById(
          "returnRequisitionId",
        ) as HTMLInputElement | null;
        const returnReqSearch = document.getElementById(
          "returnRequisitionSearch",
        ) as HTMLInputElement | null;
        const returnItems = document.getElementById("returnItems");

        if (returnReqId) returnReqId.value = "";
        if (returnReqSearch) returnReqSearch.value = "";
        if (returnItems) {
          returnItems.innerHTML =
            '<div class="text-xs text-gray-500 dark:text-gray-400 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg text-center">Select a requisition to load items</div>';
        }

        loadReturns();
        window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
        window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
        window.dispatchEvent(new CustomEvent("refreshRequisitionHistory"));

        void app.showAlert("success", "Success", "Items processed successfully!");
      } else {
        void app.showAlert("error", "Error", data.message || "Return failed");
      }
    })
    .catch((error) => {
      console.error("Failed to process return:", error);
    });
}

function loadReturns(): void {
  if (!window.isAdmin) {
    return;
  }

  fetch("/api/returns")
    .then((response) => {
      return response.json();
    })
    .then((data: ReturnRecord[]) => {
      returnData = data;
      returnCurrentPage = 1;
      renderReturns();
    })
    .catch((error) => {
      console.error("Failed to load returns:", error);
    });
}

function renderReturns(): void {
  const app = getApp();
  const searchInput = document.getElementById(
    "returnSearch",
  ) as HTMLInputElement | null;
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";

  let filteredData = returnData.filter((ret) => {
    return (
      String(ret.requisition_id).indexOf(searchTerm) !== -1 ||
      ret.item.toLowerCase().indexOf(searchTerm) !== -1 ||
      (ret.name && ret.name.toLowerCase().indexOf(searchTerm) !== -1) === true
    );
  });

  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  const totalPages = Math.ceil(filteredData.length / historyItemsPerPage);
  const startIndex = (returnCurrentPage - 1) * historyItemsPerPage;
  const paginatedData = filteredData.slice(
    startIndex,
    startIndex + historyItemsPerPage,
  );

  const tbody = document.getElementById("returnTableBody");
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

    for (const ret of paginatedData) {
      const returnStatus =
        ret.requisition_status ||
        ((parseInt(String(ret.quantity_lost)) || 0) > 0 ? "lost" : "returned");
      const returnStatusClass =
        returnStatus === "lost"
          ? "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300"
          : "bg-gray-50 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300";
      const tr = document.createElement("tr");
      tr.className =
        "hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer";
      tr.setAttribute("tabindex", "0");
      tr.setAttribute("role", "button");
      tr.setAttribute(
        "aria-label",
        "View return details for " + (ret.item || "item"),
      );
      tr.innerHTML =
        '<td class="px-3 py-3 text-sm font-medium" data-label="Requisition ID">#' +
        app.escapeHtml(String(ret.requisition_id)) +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Requestor">' +
        app.escapeHtml(ret.name || "Deleted Requisition") +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Item">' +
        app.escapeHtml(ret.item) +
        ' <span class="text-gray-400">(returned x' +
        app.escapeHtml(String(ret.quantity_returned || 0)) +
        ", lost x" +
        app.escapeHtml(String(ret.quantity_lost || 0)) +
        ")</span></td>" +
        '<td class="px-3 py-3 text-sm text-gray-500" data-label="Return Date">' +
        app.escapeHtml(ret.return_date) +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Status"><span class="px-2 py-0.5 rounded-full text-xs font-medium ' +
        returnStatusClass +
        '">' +
        app.escapeHtml(returnStatus) +
        "</span></td>";
      const row = tr;
      const returnRecord = ret;
      row.addEventListener("click", () => {
        openReturnDetails(returnRecord.id);
      });
      row.addEventListener("keydown", (e) => {
        const key = (e as KeyboardEvent).key;
        if (key === "Enter" || key === " ") {
          e.preventDefault();
          openReturnDetails(returnRecord.id);
        }
      });
      fragment.appendChild(tr);
    }

    tbody.appendChild(fragment);
  }

  app.renderPagination(
    "returnPagination",
    totalPages,
    returnCurrentPage,
    (page) => {
      returnCurrentPage = page;
      renderReturns();
    },
  );

  updateSortIndicators();
}

function openReturnDetails(id: number | string): void {
  let record: ReturnRecord | null = null;
  for (const candidate of returnData) {
    if (String(candidate.id) === String(id)) {
      record = candidate;
      break;
    }
  }
  if (!record) return;
  activeReturnId = id;
  const subtitle = document.getElementById("returnDetailsSubtitle");
  const content = document.getElementById("returnDetailsContent");
  const modal = document.getElementById("returnDetailsModal");
  if (subtitle)
    subtitle.textContent =
      (record.name || "Deleted Requisition") + " • " + record.return_date;
  if (content) {
    content.innerHTML =
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">' +
      returnDetailField("Return record ID", "#" + record.id) +
      returnDetailField("Requisition ID", "#" + (record.requisition_id || "-")) +
      returnDetailField("Requestor", record.name || "Deleted Requisition") +
      returnDetailField("Request date", record.request_date || "-") +
      returnDetailField("Department", record.department || "-") +
      returnDetailField("Position", record.position || "-") +
      returnDetailField("Item", record.item) +
      returnDetailField("Quantity returned", String(record.quantity_returned || 0)) +
      returnDetailField("Quantity lost", String(record.quantity_lost || 0)) +
      returnDetailField("Return date", record.return_date) +
      returnDetailField("Checked by", record.checked_by || "-") +
      returnDetailField("Recorded at", record.created_at || "-") +
      returnDetailField("Requisition status", record.requisition_status || "-") +
      returnDetailField("Approved by", record.approved_by || "-") +
      returnDetailField("Requisition note", record.requisition_note || "-") +
      returnDetailField("Remarks", record.remarks || "-") +
      "</div>";
  }
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    document.body.style.overflow = "hidden";
  }
}

function returnDetailField(label: string, value: unknown): string {
  const app = getApp();
  return (
    '<div><p class="text-xs font-medium uppercase tracking-wide text-gray-400">' +
    app.escapeHtml(label) +
    '</p><p class="mt-1 text-gray-800 dark:text-gray-200 whitespace-pre-wrap">' +
    app.escapeHtml(value) +
    "</p></div>"
  );
}

function closeReturnDetails(): void {
  const modal = document.getElementById("returnDetailsModal");
  if (modal) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
  document.body.style.overflow = "";
  activeReturnId = null;
}

function exportReturnsCSV(): void {
  const app = getApp();
  const searchInput = document.getElementById(
    "returnSearch",
  ) as HTMLInputElement | null;
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";

  let filteredData = returnData.filter((ret) => {
    return (
      String(ret.requisition_id).indexOf(searchTerm) !== -1 ||
      ret.item.toLowerCase().indexOf(searchTerm) !== -1 ||
      (ret.name && ret.name.toLowerCase().indexOf(searchTerm) !== -1) === true
    );
  });

  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  let csv =
    "Requisition ID,Requestor,Item,Quantity Returned,Quantity Lost,Return Date,Checked By,Remarks\n";

  for (const ret of filteredData) {
    csv +=
      "#" +
      ret.requisition_id +
      "," +
      app.escapeCSV(ret.name || "Deleted Requisition") +
      "," +
      app.escapeCSV(ret.item) +
      "," +
      ret.quantity_returned +
      "," +
      (ret.quantity_lost || 0) +
      "," +
      app.escapeCSV(ret.return_date) +
      "," +
      app.escapeCSV(ret.checked_by || "") +
      "," +
      app.escapeCSV(ret.remarks || "") +
      "\n";
  }

  app.downloadCSV(csv, "returns");
}

function clearReturns(): void {
  const app = getApp();
  app
    .confirmDialog(
      "Clear Return History?",
      "This will permanently delete all return records. This action cannot be undone!",
      "warning",
      "Yes, clear all!",
      "#ef4444",
    )
    .then((result) => {
      if (result.isConfirmed) {
        fetch("/api/returns/clear", {
          method: "POST",
        })
          .then((response) => {
            return response.json();
          })
          .then((data: { success?: boolean }) => {
            if (data.success) {
              returnData = [];
              returnCurrentPage = 1;
              currentSortColumn = null;
              currentSortDirection = "asc";
              renderReturns();
              window.dispatchEvent(new CustomEvent("refreshInventoryDisplay"));
              window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
              window.dispatchEvent(new CustomEvent("refreshRequisitionHistory"));
              void app.showAlert(
                "success",
                "Cleared!",
                "All return records have been deleted.",
              );
            }
          });
      }
    });
}

function destroyReturns(): void {
  eventHandlers.forEach((config) => {
    if (config && config.element) {
      config.element.removeEventListener(config.type, config.handler);
    }
  });
  eventHandlers.clear();

  returnData = [];
  returnCurrentPage = 1;
  currentSortColumn = null;
  currentSortDirection = "asc";
  activeReturnId = null;
}

register({
  initReturns,
  destroyReturns,
});
