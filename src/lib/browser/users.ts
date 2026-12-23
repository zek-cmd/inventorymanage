/**
 * The Users screen: listing, sorting, searching, adding, editing and deleting
 * accounts, plus the SQL backup download button.
 *
 * Ported from the dashboard's original module. The behaviour is unchanged;
 * the only additions are the types, so a mistake in a call is caught while
 * compiling.
 */
import { getApp, register } from "./registry";
import type { InventoryAppApi } from "./types";

/** One user row, as /api/users returns it. */
interface UserRow {
  id: number | string;
  username?: string | null;
  name?: string | null;
  role?: string | null;
  created_at?: string | null;
}

/** The columns the users table can be sorted by. */
type SortColumn = "username" | "name" | "role" | "created_at";

/** A listener added for one element, kept so it can be removed again. */
interface EventHandlerConfig {
  element: HTMLElement;
  type: string;
  handler: EventListener;
}

/** The answer /api/users/add, /update and /delete return. */
interface ApiResult {
  success?: boolean;
  message?: string;
}

/** The options showSaveFilePicker takes. */
interface SaveFilePickerOptions {
  suggestedName: string;
  types: Array<{ description: string; accept: Record<string, string[]> }>;
}

/** The writable stream a picked file handle hands out. */
interface WritableStreamLike {
  write(blob: Blob): Promise<void>;
  close(): Promise<void>;
}

/** The part of the File System Access handle the backup uses. */
interface FileHandleLike {
  createWritable(): Promise<WritableStreamLike>;
}

/** The browser's save-file picker, when it has one. */
type SaveFilePicker = (
  options: SaveFilePickerOptions,
) => Promise<FileHandleLike>;

let userData: UserRow[] = [];
let userCurrentPage = 1;
const usersPerPage = 10;
const eventHandlers = new Map<string, EventHandlerConfig>();
let currentSortColumn: SortColumn | null = null;
let currentSortDirection: "asc" | "desc" = "asc";

function initUsers(): void {
  const app = getApp();

  if (!window.isAdmin) {
    return;
  }

  destroyUsers();

  loadUsers();

  const addUserBtn = document.getElementById("addUserBtn");
  if (addUserBtn) {
    const addBtnHandler = (): void => {
      const modal = document.getElementById("addUserModal");
      if (modal) {
        modal.classList.remove("hidden");
      }
    };
    addUserBtn.addEventListener("click", addBtnHandler);
    eventHandlers.set("addUserBtn", {
      element: addUserBtn,
      type: "click",
      handler: addBtnHandler,
    });
  }

  const backupSqlBtn = document.getElementById("backupSqlBtn") as HTMLButtonElement | null;
  if (backupSqlBtn) {
    const backupHandler = (): void => {
      void downloadSqlBackup(backupSqlBtn);
    };
    backupSqlBtn.addEventListener("click", backupHandler);
    eventHandlers.set("backupSqlBtn", {
      element: backupSqlBtn,
      type: "click",
      handler: backupHandler,
    });
  }

  const userSearch = document.getElementById("userSearch") as HTMLInputElement | null;
  if (userSearch) {
    const searchHandler = (): void => {
      userCurrentPage = 1;
      renderUsers();
    };
    userSearch.addEventListener("input", searchHandler);
    eventHandlers.set("userSearch", {
      element: userSearch,
      type: "input",
      handler: searchHandler,
    });
  }

  const addUserForm = document.getElementById("addUserForm");
  if (addUserForm) {
    const addFormHandler = (e: Event): void => {
      e.preventDefault();
      addUser();
    };
    addUserForm.addEventListener("submit", addFormHandler);
    eventHandlers.set("addUserForm", {
      element: addUserForm,
      type: "submit",
      handler: addFormHandler,
    });
  }

  const editUserForm = document.getElementById("editUserForm");
  if (editUserForm) {
    const editFormHandler = (e: Event): void => {
      e.preventDefault();
      updateUser();
    };
    editUserForm.addEventListener("submit", editFormHandler);
    eventHandlers.set("editUserForm", {
      element: editUserForm,
      type: "submit",
      handler: editFormHandler,
    });
  }

  // Add sort listeners to table headers
  addSortListeners();
}

function backupFilename(): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, "0");
  return (
    "inventory_backup_" +
    now.getFullYear() +
    "-" +
    pad(now.getMonth() + 1) +
    "-" +
    pad(now.getDate()) +
    "_" +
    pad(now.getHours()) +
    pad(now.getMinutes()) +
    pad(now.getSeconds()) +
    ".sql"
  );
}

async function downloadSqlBackup(button: HTMLButtonElement): Promise<void> {
  if (button.disabled) return;
  const status = document.getElementById("backupSqlStatus");
  const originalContent = button.innerHTML;
  const filename = backupFilename();
  let fileHandle: FileHandleLike | null = null;

  try {
    const picker = (
      window as unknown as { showSaveFilePicker?: SaveFilePicker }
    ).showSaveFilePicker;
    if (picker) {
      fileHandle = await picker({
        suggestedName: filename,
        types: [
          { description: "SQL backup", accept: { "application/sql": [".sql"] } },
        ],
      });
    }

    button.disabled = true;
    button.textContent = "Preparing...";
    showBackupStatus(status, "Preparing the inventory SQL backup...", false);

    const response = await fetch("/api/backup/sql", { credentials: "same-origin" });
    if (!response.ok) throw new Error("The backup could not be generated.");
    const blob = await response.blob();

    if (fileHandle) {
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    }

    showBackupStatus(status, "SQL backup saved successfully.", false, true);
  } catch (error) {
    const err = error as { name?: string; message?: string } | null;
    if (err && err.name === "AbortError") {
      showBackupStatus(status, "Backup cancelled.", false);
    } else {
      showBackupStatus(status, err?.message || "The backup could not be saved.", true);
    }
  } finally {
    button.disabled = false;
    button.innerHTML = originalContent;
  }
}

function showBackupStatus(
  element: HTMLElement | null,
  message: string,
  isError: boolean,
  isSuccess?: boolean,
): void {
  if (!element) return;
  element.textContent = message;
  element.className =
    "px-4 sm:px-5 py-2 text-xs border-t border-gray-100 dark:border-gray-800 " +
    (isError
      ? "text-red-600 dark:text-red-400"
      : isSuccess
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-gray-500 dark:text-gray-400");
}

function sortData(
  data: UserRow[],
  column: SortColumn,
  direction: "asc" | "desc",
): UserRow[] {
  return data.slice().sort((a, b) => {
    let valueA: string;
    let valueB: string;

    switch (column) {
      case "username":
        valueA = (a.username || "").toLowerCase();
        valueB = (b.username || "").toLowerCase();
        break;
      case "name":
        valueA = (a.name || "").toLowerCase();
        valueB = (b.name || "").toLowerCase();
        break;
      case "role":
        valueA = (a.role || "").toLowerCase();
        valueB = (b.role || "").toLowerCase();
        break;
      case "created_at":
        valueA = a.created_at || "";
        valueB = b.created_at || "";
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
  const sortableHeaders: Array<{ id: string; column: SortColumn }> = [
    { id: "sortUserUsername", column: "username" },
    { id: "sortUserName", column: "name" },
    { id: "sortUserRole", column: "role" },
    { id: "sortUserCreated", column: "created_at" },
  ];

  for (const header of sortableHeaders) {
    const element = document.getElementById(header.id);

    if (element) {
      const sortHandler = (): void => {
        const column = header.column;
        if (currentSortColumn === column) {
          currentSortDirection = currentSortDirection === "asc" ? "desc" : "asc";
        } else {
          currentSortColumn = column;
          currentSortDirection = "asc";
        }

        userCurrentPage = 1;
        renderUsers();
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
  const allHeaders = document.querySelectorAll('#usersSection [id^="sortUser"]');
  for (const header of Array.from(allHeaders)) {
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
      username: "sortUserUsername",
      name: "sortUserName",
      role: "sortUserRole",
      created_at: "sortUserCreated",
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

function loadUsers(): void {
  if (!window.isAdmin) {
    return;
  }

  fetch("/api/users")
    .then((response) => response.json() as Promise<UserRow[]>)
    .then((data) => {
      userData = data;
      userCurrentPage = 1;
      renderUsers();
    })
    .catch((error: unknown) => {
      console.error("Failed to load users:", error);
    });
}

function renderUsers(): void {
  const app: InventoryAppApi = getApp();

  const searchInput = document.getElementById("userSearch") as HTMLInputElement | null;
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";

  let filteredData = userData.filter((user) => {
    return (
      (user.username || "").toLowerCase().indexOf(searchTerm) !== -1 ||
      (user.name || "").toLowerCase().indexOf(searchTerm) !== -1 ||
      (user.role || "").toLowerCase().indexOf(searchTerm) !== -1
    );
  });

  // Sort data if a sort column is active
  if (currentSortColumn) {
    filteredData = sortData(filteredData, currentSortColumn, currentSortDirection);
  }

  const totalPages = Math.ceil(filteredData.length / usersPerPage);
  const startIndex = (userCurrentPage - 1) * usersPerPage;
  const paginatedData = filteredData.slice(startIndex, startIndex + usersPerPage);

  const tbody = document.getElementById("userTableBody");
  if (!tbody) {
    return;
  }

  while (tbody.firstChild) {
    tbody.removeChild(tbody.firstChild);
  }

  if (paginatedData.length === 0) {
    const emptyTr = document.createElement("tr");
    emptyTr.innerHTML =
      '<td colspan="5" class="px-3 py-4 text-sm text-center text-gray-500">No users found</td>';
    tbody.appendChild(emptyTr);
  } else {
    const fragment = document.createDocumentFragment();

    for (const user of paginatedData) {
      const roleClass =
        user.role === "admin"
          ? "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
          : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300";

      const tr = document.createElement("tr");
      tr.className = "hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors";
      tr.innerHTML =
        '<td class="px-3 py-3 text-sm" data-label="Username">' +
        app.escapeHtml(user.username) +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Name">' +
        app.escapeHtml(user.name) +
        "</td>" +
        '<td class="px-3 py-3 text-sm" data-label="Role"><span class="px-2 py-0.5 rounded-full text-xs font-medium ' +
        roleClass +
        '">' +
        app.escapeHtml(user.role) +
        "</span></td>" +
        '<td class="px-3 py-3 text-sm text-gray-500" data-label="Created At">' +
        app.escapeHtml(user.created_at || "-") +
        "</td>" +
        '<td class="px-3 py-3 text-sm text-right" data-label="Actions">' +
        '<button class="p-1.5 rounded-md text-gray-400 hover:text-yellow-600 hover:bg-yellow-50 dark:hover:bg-yellow-900/20 transition-all cursor-pointer edit-user-btn" data-id="' +
        user.id +
        '" title="Edit">' +
        '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>' +
        "</button>" +
        '<button class="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all cursor-pointer delete-user-btn" data-id="' +
        user.id +
        '" title="Delete">' +
        '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>' +
        "</button>" +
        "</td>";

      const editBtn = tr.querySelector(".edit-user-btn");
      const deleteBtn = tr.querySelector(".delete-user-btn");

      if (editBtn) {
        const userId = user.id;
        editBtn.addEventListener("click", () => {
          editUser(userId);
        });
      }

      if (deleteBtn) {
        const userId = user.id;
        deleteBtn.addEventListener("click", () => {
          deleteUser(userId);
        });
      }

      fragment.appendChild(tr);
    }

    tbody.appendChild(fragment);
  }

  app.renderPagination("userPagination", totalPages, userCurrentPage, (page) => {
    userCurrentPage = page;
    renderUsers();
  });

  // Update sort indicators after rendering
  updateSortIndicators();
}

function addUser(): void {
  const app = getApp();

  const newUsername = document.getElementById("newUsername") as HTMLInputElement | null;
  const newPassword = document.getElementById("newPassword") as HTMLInputElement | null;
  const newName = document.getElementById("newName") as HTMLInputElement | null;
  const newRole = document.getElementById("newRole") as HTMLSelectElement | null;

  const formData = new FormData();
  formData.append("username", newUsername ? newUsername.value : "");
  formData.append("password", newPassword ? newPassword.value : "");
  formData.append("name", newName ? newName.value : "");
  formData.append("role", newRole ? newRole.value : "");

  fetch("/api/users/add", {
    method: "POST",
    body: formData,
  })
    .then((response) => response.json() as Promise<ApiResult>)
    .then((data) => {
      if (data.success) {
        const modal = document.getElementById("addUserModal");
        const form = document.getElementById("addUserForm") as HTMLFormElement | null;

        if (modal) modal.classList.add("hidden");
        if (form) form.reset();

        loadUsers();
        void app.showAlert("success", "Success", "User created successfully!");
      } else {
        void app.showAlert("error", "Error", data.message || "Failed to create user");
      }
    })
    .catch((error: unknown) => {
      console.error("Failed to add user:", error);
    });
}

function editUser(id: number | string): void {
  fetch("/api/users/get?id=" + id)
    .then((response) => response.json() as Promise<UserRow>)
    .then((user) => {
      const editUserId = document.getElementById("editUserId") as HTMLInputElement | null;
      const editUsername = document.getElementById("editUsername") as HTMLInputElement | null;
      const editPassword = document.getElementById("editPassword") as HTMLInputElement | null;
      const editName = document.getElementById("editName") as HTMLInputElement | null;
      const editRole = document.getElementById("editRole") as HTMLSelectElement | null;

      if (editUserId) editUserId.value = String(user.id);
      if (editUsername) editUsername.value = user.username || "";
      if (editPassword) editPassword.value = "";
      if (editName) editName.value = user.name || "";
      if (editRole) editRole.value = user.role || "";

      const modal = document.getElementById("editUserModal");
      if (modal) modal.classList.remove("hidden");
    })
    .catch((error: unknown) => {
      console.error("Failed to edit user:", error);
    });
}

function updateUser(): void {
  const app = getApp();

  const editUserId = document.getElementById("editUserId") as HTMLInputElement | null;
  const editUsername = document.getElementById("editUsername") as HTMLInputElement | null;
  const editPassword = document.getElementById("editPassword") as HTMLInputElement | null;
  const editName = document.getElementById("editName") as HTMLInputElement | null;
  const editRole = document.getElementById("editRole") as HTMLSelectElement | null;

  const formData = new FormData();
  formData.append("id", editUserId ? editUserId.value : "");
  formData.append("username", editUsername ? editUsername.value : "");
  formData.append("name", editName ? editName.value : "");
  formData.append("role", editRole ? editRole.value : "");

  const password = editPassword ? editPassword.value : "";
  if (password) {
    formData.append("password", password);
  }

  fetch("/api/users/update", {
    method: "POST",
    body: formData,
  })
    .then((response) => response.json() as Promise<ApiResult>)
    .then((data) => {
      if (data.success) {
        const modal = document.getElementById("editUserModal");
        if (modal) modal.classList.add("hidden");

        loadUsers();
        void app.showAlert("success", "Success", "User updated successfully!");
      } else {
        void app.showAlert("error", "Error", data.message || "Failed to update user");
      }
    })
    .catch((error: unknown) => {
      console.error("Failed to update user:", error);
    });
}

function deleteUser(id: number | string): void {
  const app = getApp();

  void app.confirmDialog("Are you sure?", "You won't be able to revert this!").then((result) => {
    if (result.isConfirmed) {
      const formData = new FormData();
      formData.append("id", String(id));

      fetch("/api/users/delete", {
        method: "POST",
        body: formData,
      })
        .then((response) => response.json() as Promise<ApiResult>)
        .then((data) => {
          if (data.success) {
            loadUsers();
            void app.showAlert("success", "Deleted!", "User has been deleted.");
          } else {
            void app.showAlert("error", "Error", data.message || "Failed to delete user");
          }
        });
    }
  });
}

function destroyUsers(): void {
  eventHandlers.forEach((config) => {
    if (config && config.element) {
      config.element.removeEventListener(config.type, config.handler);
    }
  });
  eventHandlers.clear();

  userData = [];
  userCurrentPage = 1;
  currentSortColumn = null;
  currentSortDirection = "asc";
}

register({ initUsers, destroyUsers });
