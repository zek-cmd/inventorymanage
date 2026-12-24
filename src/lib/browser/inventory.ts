/**
 * The inventory screen: table, sorting, search, add/edit/delete and CSV/report
 * export.
 *
 * Ported from the dashboard's original inventory script. The behaviour is
 * unchanged - same DOM ids, class strings, fetch URLs, messages and order of
 * operations - and the only additions are the types, so a mistake in a call is
 * caught while compiling.
 */
import { getApp, register } from "./registry";
import { swal } from "./sweet-alert";
import type { InventoryItem } from "./types";

/** The column a sort can be applied to. */
type SortColumn = "item" | "category" | "quantity" | "type" | "date_added";

/** Ascending or descending. */
type SortDirection = "asc" | "desc";

/** One listener this module added, kept so destroyInventory can remove it. */
interface InventoryEventHandler {
  element: HTMLElement | Window;
  type: string;
  handler: EventListener;
}

/** The payload the report dialog resolves with. */
interface InventoryReportValues {
  category: string;
  preparedBy: string;
  includeOutOfStock: boolean;
}

const app = getApp();

let inventoryData: InventoryItem[] = [];
let inventoryCurrentPage = 1;
const inventoryItemsPerPage = 10;
const eventHandlers = new Map<string, InventoryEventHandler>();
let currentSortColumn: SortColumn | null = null;
let currentSortDirection: SortDirection = "asc";

/** Read a text-ish field of a row as a lowercase-able string. */
function asText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function sortData(
  data: InventoryItem[],
  column: SortColumn,
  direction: SortDirection,
): InventoryItem[] {
  return data.slice().sort((a, b) => {
    let valueA: string | number;
    let valueB: string | number;

    switch (column) {
      case "item":
        valueA = asText(a.item).toLowerCase();
        valueB = asText(b.item).toLowerCase();
        break;
      case "category":
        valueA = asText(a.category).toLowerCase();
        valueB = asText(b.category).toLowerCase();
        break;
      case "quantity":
        valueA = parseInt(String(a.quantity)) || 0;
        valueB = parseInt(String(b.quantity)) || 0;
        break;
      case "type":
        valueA = a.is_consumable == 1 ? "consumable" : "returnable";
        valueB = b.is_consumable == 1 ? "consumable" : "returnable";
        break;
      case "date_added":
        valueA = asText(a.date_added);
        valueB = asText(b.date_added);
        break;
      default:
        return 0;
    }

    if (valueA < valueB) return direction === "asc" ? -1 : 1;
    if (valueA > valueB) return direction === "asc" ? 1 : -1;
    return 0;
  });
}

function updateSortIndicators(): void {
  // Remove all indicators first
  const allHeaders = document.querySelectorAll('[id^="sort"]');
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
      item: "sortItem",
      category: "sortCategory",
      quantity: "sortQty",
      type: "sortType",
      date_added: "sortAdded",
    };

    const headerId = columnMap[currentSortColumn];
    const activeHeader = document.getElementById(headerId);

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

function addSortListeners(isAdmin: boolean): void {
  const sortableHeaders: { id: string; column: SortColumn }[] = [
    { id: "sortItem", column: "item" },
    { id: "sortCategory", column: "category" },
    { id: "sortQty", column: "quantity" },
    { id: "sortType", column: "type" },
    { id: "sortAdded", column: "date_added" },
  ];

  for (const header of sortableHeaders) {
    const element = document.getElementById(header.id);

    if (element) {
      const column = header.column;
      const sortHandler = (): void => {
        if (currentSortColumn === column) {
          currentSortDirection = currentSortDirection === "asc" ? "desc" : "asc";
        } else {
          currentSortColumn = column;
          currentSortDirection = "asc";
        }

        inventoryCurrentPage = 1;
        app.renderInventory(isAdmin);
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

function loadInventory(): Promise<InventoryItem[]> {
  return fetch("/api/inventory")
    .then((response) => response.json() as Promise<InventoryItem[]>)
    .then((data) => {
      inventoryData = data;
      window.inventoryItems = data;
      return data;
    })
    .catch((error: unknown) => {
      console.error("Failed to load inventory:", error);
      return [] as InventoryItem[];
    });
}

function renderInventory(isAdmin: boolean): void {
  const searchInput = document.getElementById("inventorySearch") as HTMLElement | null;
  const searchTerm = searchInput
    ? (searchInput as HTMLInputElement).value.toLowerCase()
    : "";

  let filteredData = inventoryData.filter((item) => {
    return (
      asText(item.item).toLowerCase().indexOf(searchTerm) !== -1 ||
      (!!item.category && asText(item.category).toLowerCase().indexOf(searchTerm) !== -1)
    );
  });

  // Sort data if a sort column is active
  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  const totalPages = Math.ceil(filteredData.length / inventoryItemsPerPage);
  const startIndex = (inventoryCurrentPage - 1) * inventoryItemsPerPage;
  const paginatedData = filteredData.slice(startIndex, startIndex + inventoryItemsPerPage);

  const tbody = document.getElementById("inventoryTableBody");
  if (!tbody) {
    return;
  }

  while (tbody.firstChild) {
    tbody.removeChild(tbody.firstChild);
  }

  const colSpan = isAdmin ? 6 : 5;

  if (paginatedData.length === 0) {
    const emptyTr = document.createElement("tr");
    emptyTr.innerHTML =
      '<td colspan="' +
      colSpan +
      '" class="px-3 py-4 text-sm text-center text-gray-500">No records found</td>';
    tbody.appendChild(emptyTr);
  } else {
    const fragment = document.createDocumentFragment();

    for (const item of paginatedData) {
      const typeClass =
        item.is_consumable == 1
          ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
          : "bg-gray-50 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300";
      const typeLabel = item.is_consumable == 1 ? "Consumable" : "Returnable";

      // Quantity of 0 (or less, which can happen if a requisition was approved
      // against low stock) is presented as Out of Stock instead of a bare "0".
      let quantity = parseInt(String(item.quantity), 10);
      if (isNaN(quantity)) quantity = 0;
      const quantityCell =
        quantity <= 0
          ? '<span class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300">Out of Stock</span>'
          : '<span class="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">' +
            quantity +
            "</span>";

      const tr = document.createElement("tr");
      tr.className = "hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors";

      let rowHTML =
        '<td class="px-3 py-3 text-sm font-medium" data-label="Item">' +
        app.escapeHtml(item.item) +
        "</td>" +
        '<td class="px-3 py-3 text-sm text-gray-500" data-label="Category">' +
        app.escapeHtml(item.category || "-") +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Quantity">' +
        quantityCell +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Type"><span class="px-2 py-0.5 rounded-full text-xs font-medium ' +
        typeClass +
        '">' +
        typeLabel +
        "</span></td>" +
        '<td class="px-3 py-3 text-sm text-gray-500" data-label="Date Added">' +
        app.escapeHtml(item.date_added || "-") +
        "</td>";

      if (isAdmin) {
        rowHTML +=
          '<td class="px-3 py-3 text-sm text-right" data-label="Actions">' +
          '<button class="p-1.5 rounded-md text-gray-400 hover:text-yellow-600 hover:bg-yellow-50 dark:hover:bg-yellow-900/20 transition-all cursor-pointer edit-inventory-btn" data-id="' +
          item.id +
          '" title="Edit">' +
          '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>' +
          "</button>" +
          '<button class="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all cursor-pointer delete-inventory-btn" data-id="' +
          item.id +
          '" title="Delete">' +
          '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>' +
          "</button>" +
          "</td>";
      }

      tr.innerHTML = rowHTML;

      if (isAdmin) {
        const editBtn = tr.querySelector(".edit-inventory-btn");
        const deleteBtn = tr.querySelector(".delete-inventory-btn");

        if (editBtn) {
          ((itemId: number) => {
            editBtn.addEventListener("click", () => {
              app.editInventory(itemId);
            });
          })(item.id);
        }

        if (deleteBtn) {
          ((itemId: number) => {
            deleteBtn.addEventListener("click", () => {
              app.deleteInventory(itemId);
            });
          })(item.id);
        }
      }

      fragment.appendChild(tr);
    }

    tbody.appendChild(fragment);
  }

  app.renderPagination("inventoryPagination", totalPages, inventoryCurrentPage, (page: number) => {
    inventoryCurrentPage = page;
    app.renderInventory(isAdmin);
  });

  // Update sort indicators after rendering
  updateSortIndicators();
}

function editInventory(id: number | string): void {
  fetch("/api/inventory/get?id=" + id)
    .then((response) => response.json() as Promise<InventoryItem>)
    .then((item) => {
      const editInvId = document.getElementById("editInvId") as HTMLInputElement | null;
      const editInvItem = document.getElementById("editInvItem") as HTMLInputElement | null;
      const editInvCategory = document.getElementById(
        "editInvCategory",
      ) as HTMLSelectElement | null;
      const editInvQuantity = document.getElementById(
        "editInvQuantity",
      ) as HTMLInputElement | null;
      const editInvDateAdded = document.getElementById(
        "editInvDateAdded",
      ) as HTMLInputElement | null;
      const editInvIsConsumable = document.getElementById(
        "editInvIsConsumable",
      ) as HTMLInputElement | null;

      if (editInvId) editInvId.value = String(item.id);
      if (editInvItem) editInvItem.value = asText(item.item);
      if (editInvCategory) editInvCategory.value = asText(item.category);
      if (editInvQuantity) editInvQuantity.value = String(item.quantity);
      if (editInvDateAdded) editInvDateAdded.value = asText(item.date_added);
      if (editInvIsConsumable) editInvIsConsumable.checked = item.is_consumable == 1;

      const modal = document.getElementById("editInventoryModal");
      if (modal) modal.classList.remove("hidden");
    })
    .catch((error: unknown) => {
      console.error("Failed to edit inventory item:", error);
    });
}

function deleteInventory(id: number | string): void {
  app.confirmDialog("Are you sure?", "You won't be able to revert this!").then((result) => {
    if (result.isConfirmed) {
      const formData = new FormData();
      formData.append("id", String(id));

      fetch("/api/inventory/delete", {
        method: "POST",
        body: formData,
      })
        .then((response) => response.json() as Promise<{ success?: boolean }>)
        .then((data) => {
          if (data.success) {
            loadInventory().then(() => {
              app.renderInventory(true);
              app.showAlert("success", "Deleted!", "Item has been deleted.");
            });
          }
        });
    }
  });
}

function addInventoryItem(isAdmin: boolean): void {
  const invItem = document.getElementById("invItem") as HTMLInputElement | null;
  const invCategory = document.getElementById("invCategory") as HTMLSelectElement | null;
  const invQuantity = document.getElementById("invQuantity") as HTMLInputElement | null;
  const invDateAdded = document.getElementById("invDateAdded") as HTMLInputElement | null;
  const invIsConsumable = document.getElementById("invIsConsumable") as HTMLInputElement | null;

  const formData = new FormData();
  formData.append("item", invItem ? invItem.value : "");
  formData.append("category", invCategory ? invCategory.value : "");
  formData.append("quantity", invQuantity ? invQuantity.value : "");
  formData.append("date_added", invDateAdded ? invDateAdded.value : "");
  formData.append("is_consumable", invIsConsumable && invIsConsumable.checked ? "1" : "0");

  fetch("/api/inventory/add", {
    method: "POST",
    body: formData,
  })
    .then((response) => response.json() as Promise<{ success?: boolean; message?: string }>)
    .then((data) => {
      if (data.success) {
        const modal = document.getElementById("addInventoryModal");
        const form = document.getElementById("addInventoryForm") as HTMLFormElement | null;

        if (modal) modal.classList.add("hidden");
        if (form) form.reset();
        if (invIsConsumable) invIsConsumable.checked = false;

        loadInventory().then(() => {
          app.renderInventory(isAdmin);
          app.showAlert("success", "Success", "Item added successfully!");
        });
      } else {
        app.showAlert("error", "Error", data.message || "Unable to add the item.");
      }
    })
    .catch((error: unknown) => {
      console.error("Failed to add inventory item:", error);
    });
}

function updateInventoryItem(isAdmin: boolean): void {
  const editInvId = document.getElementById("editInvId") as HTMLInputElement | null;
  const editInvItem = document.getElementById("editInvItem") as HTMLInputElement | null;
  const editInvCategory = document.getElementById("editInvCategory") as HTMLSelectElement | null;
  const editInvQuantity = document.getElementById("editInvQuantity") as HTMLInputElement | null;
  const editInvDateAdded = document.getElementById(
    "editInvDateAdded",
  ) as HTMLInputElement | null;
  const editInvIsConsumable = document.getElementById(
    "editInvIsConsumable",
  ) as HTMLInputElement | null;

  const formData = new FormData();
  formData.append("id", editInvId ? editInvId.value : "");
  formData.append("item", editInvItem ? editInvItem.value : "");
  formData.append("category", editInvCategory ? editInvCategory.value : "");
  formData.append("quantity", editInvQuantity ? editInvQuantity.value : "");
  formData.append("date_added", editInvDateAdded ? editInvDateAdded.value : "");
  formData.append(
    "is_consumable",
    editInvIsConsumable && editInvIsConsumable.checked ? "1" : "0",
  );

  fetch("/api/inventory/update", {
    method: "POST",
    body: formData,
  })
    .then((response) => response.json() as Promise<{ success?: boolean; message?: string }>)
    .then((data) => {
      if (data.success) {
        const modal = document.getElementById("editInventoryModal");
        if (modal) modal.classList.add("hidden");

        loadInventory().then(() => {
          app.renderInventory(isAdmin);
          window.dispatchEvent(new CustomEvent("refreshRequisitionHistory"));
          window.dispatchEvent(new CustomEvent("refreshApprovedRequisitions"));
          window.dispatchEvent(new CustomEvent("refreshReturns"));
          app.showAlert("success", "Success", "Item updated successfully!");
        });
      } else {
        app.showAlert("error", "Error", data.message || "Unable to update the item.");
      }
    })
    .catch((error: unknown) => {
      console.error("Failed to update inventory item:", error);
    });
}

function exportInventoryCSV(): void {
  const searchInput = document.getElementById("inventorySearch") as HTMLElement | null;
  const searchTerm = searchInput ? (searchInput as HTMLInputElement).value.toLowerCase() : "";

  let filteredData = inventoryData.filter((item) => {
    return (
      asText(item.item).toLowerCase().indexOf(searchTerm) !== -1 ||
      (!!item.date_added && asText(item.date_added).toLowerCase().indexOf(searchTerm) !== -1) ||
      (!!item.category && asText(item.category).toLowerCase().indexOf(searchTerm) !== -1)
    );
  });

  // Sort exported data if a sort column is active
  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  let csv = "Item,Category,Quantity,Type,Date Added\n";

  for (const item of filteredData) {
    const type = item.is_consumable == 1 ? "Consumable" : "Returnable";
    csv +=
      app.escapeCSV(item.item) +
      "," +
      app.escapeCSV(item.category || "") +
      "," +
      item.quantity +
      "," +
      type +
      "," +
      app.escapeCSV(item.date_added || "") +
      "\n";
  }

  app.downloadCSV(csv, "inventory");
}

function prepareCompactSweetAlert(popup: HTMLElement): void {
  const htmlContainer = popup.querySelector(".swal2-html-container") as HTMLElement | null;
  popup.style.maxHeight = "none";
  popup.style.overflow = "visible";
  if (htmlContainer) {
    htmlContainer.style.maxHeight = "none";
    htmlContainer.style.overflow = "visible";
    htmlContainer.style.margin = "0.75rem 0 0";
  }
}

function showInventoryReportModal(): void {
  const categories: string[] = [];
  for (const row of inventoryData) {
    const category = asText(row.category).trim() || "Uncategorized";
    if (categories.indexOf(category) === -1) {
      categories.push(category);
    }
  }
  categories.sort();
  let categoryOptions = '<option value="">All categories</option>';
  for (const category of categories) {
    categoryOptions +=
      '<option value="' +
      category.replace(/"/g, "&quot;") +
      '">' +
      category.replace(/</g, "&lt;") +
      "</option>";
  }

  // Read once: the markup carries inline colours, so they come from the theme.
  const c = app.dialogColors();

  swal
    .fire<InventoryReportValues>({
      title: "Generate Inventory Report",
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
        c.body +
        ';text-align:left;">' +
        '<p style="color:' +
        c.muted +
        ';font-size:14px;line-height:1.4;margin:0 0 14px;">Choose a category and enter the name of the person who prepared the report.</p>' +
        '<div style="margin-bottom:14px;">' +
        '<label for="reportCategory" style="color:' +
        c.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">Category</label>' +
        '<select id="reportCategory" class="swal2-select" style="color:' +
        c.field +
        ';margin:0;width:100%;">' +
        categoryOptions +
        "</select></div>" +
        '<div><label for="reportPreparedBy" style="color:' +
        c.body +
        ';display:block;font-size:14px;font-weight:600;margin-bottom:5px;">Prepared By</label>' +
        '<input id="reportPreparedBy" type="text" class="swal2-input" style="color:' +
        c.field +
        ';margin:0;width:100%;" maxlength="100"></div>' +
        '<div style="margin-top:14px;">' +
        '<label for="reportIncludeOutOfStock" style="color:' +
        c.body +
        ';display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;">' +
        '<input id="reportIncludeOutOfStock" type="checkbox" style="width:16px;height:16px;margin:0;cursor:pointer;">' +
        '<span>Include items that are Out of Stock</span>' +
        "</label>" +
        '<p style="color:' +
        c.hint +
        ';font-size:12.5px;line-height:1.35;margin:4px 0 0 24px;">When unchecked, only items with a quantity above 0 appear on the report.</p>' +
        "</div>" +
        "</div>",
      didOpen: (popup) => {
        prepareCompactSweetAlert(popup);
        const checkbox = document.getElementById(
          "reportIncludeOutOfStock",
        ) as HTMLInputElement | null;
        if (checkbox) {
          checkbox.checked = false;
        }
      },
      preConfirm: () => {
        const categorySelect = document.getElementById(
          "reportCategory",
        ) as HTMLSelectElement | null;
        const preparedByInput = document.getElementById(
          "reportPreparedBy",
        ) as HTMLInputElement | null;
        const outOfStockInput = document.getElementById(
          "reportIncludeOutOfStock",
        ) as HTMLInputElement | null;
        const category = categorySelect ? categorySelect.value : "";
        const preparedBy = preparedByInput ? preparedByInput.value.trim() : "";
        const includeOutOfStock = outOfStockInput ? outOfStockInput.checked : false;

        if (!preparedBy) {
          swal.showValidationMessage("Please enter the Prepared By name.");
          return false;
        }
        return { category, preparedBy, includeOutOfStock };
      },
    })
    .then((result) => {
      if (!result.isConfirmed || !result.value) {
        return;
      }
      const params = new URLSearchParams({ prepared_by: result.value.preparedBy });
      if (result.value.category) {
        params.set("category", result.value.category);
      }
      if (result.value.includeOutOfStock) {
        params.set("include_out_of_stock", "1");
      }
      window.location.href = "/api/inventory/report?" + params.toString();
    });
}

function initInventory(isAdmin: boolean): void {
  app.destroyInventory();

  loadInventory().then(() => {
    app.renderInventory(isAdmin);
  });

  const inventorySearch = document.getElementById("inventorySearch");
  if (inventorySearch) {
    const searchHandler = (): void => {
      inventoryCurrentPage = 1;
      app.renderInventory(isAdmin);
    };
    inventorySearch.addEventListener("input", searchHandler);
    eventHandlers.set("inventorySearch", {
      element: inventorySearch,
      type: "input",
      handler: searchHandler,
    });
  }

  if (isAdmin) {
    const addInventoryBtn = document.getElementById("addInventoryBtn");
    if (addInventoryBtn) {
      const addBtnHandler = (): void => {
        const modal = document.getElementById("addInventoryModal");
        if (modal) {
          modal.classList.remove("hidden");
        }
      };
      addInventoryBtn.addEventListener("click", addBtnHandler);
      eventHandlers.set("addInventoryBtn", {
        element: addInventoryBtn,
        type: "click",
        handler: addBtnHandler,
      });
    }

    const addInventoryForm = document.getElementById("addInventoryForm");
    if (addInventoryForm) {
      const addFormHandler = (e: Event): void => {
        e.preventDefault();
        addInventoryItem(isAdmin);
      };
      addInventoryForm.addEventListener("submit", addFormHandler);
      eventHandlers.set("addInventoryForm", {
        element: addInventoryForm,
        type: "submit",
        handler: addFormHandler,
      });
    }

    const editInventoryForm = document.getElementById("editInventoryForm");
    if (editInventoryForm) {
      const editFormHandler = (e: Event): void => {
        e.preventDefault();
        updateInventoryItem(isAdmin);
      };
      editInventoryForm.addEventListener("submit", editFormHandler);
      eventHandlers.set("editInventoryForm", {
        element: editInventoryForm,
        type: "submit",
        handler: editFormHandler,
      });
    }

    const exportInventoryBtn = document.getElementById("exportInventoryBtn");
    if (exportInventoryBtn) {
      const exportHandler = (): void => {
        exportInventoryCSV();
      };
      exportInventoryBtn.addEventListener("click", exportHandler);
      eventHandlers.set("exportInventoryBtn", {
        element: exportInventoryBtn,
        type: "click",
        handler: exportHandler,
      });
    }

    const generateInventoryReportBtn = document.getElementById("generateInventoryReportBtn");
    if (generateInventoryReportBtn) {
      const reportHandler = (): void => {
        showInventoryReportModal();
      };
      generateInventoryReportBtn.addEventListener("click", reportHandler);
      eventHandlers.set("generateInventoryReportBtn", {
        element: generateInventoryReportBtn,
        type: "click",
        handler: reportHandler,
      });
    }
  }

  // Add sort listeners to table headers
  addSortListeners(isAdmin);

  // Listen for refresh event from other modules
  const refreshDisplayHandler = (): void => {
    loadInventory().then(() => {
      app.renderInventory(window.isAdmin || false);
    });
  };
  window.addEventListener("refreshInventoryDisplay", refreshDisplayHandler);
  eventHandlers.set("refreshInventoryDisplay", {
    element: window,
    type: "refreshInventoryDisplay",
    handler: refreshDisplayHandler,
  });
}

function destroyInventory(): void {
  eventHandlers.forEach((config) => {
    if (config && config.element) {
      config.element.removeEventListener(config.type, config.handler);
    }
  });
  eventHandlers.clear();

  inventoryData = [];
  inventoryCurrentPage = 1;
  currentSortColumn = null;
  currentSortDirection = "asc";
}

register({
  initInventory,
  loadInventory,
  renderInventory,
  editInventory,
  deleteInventory,
  destroyInventory,
});
