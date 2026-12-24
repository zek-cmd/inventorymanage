/**
 * Dark mode. The user picks light or dark with the toggle in the sidebar (and
 * the mobile menu), and the choice is remembered in localStorage. Until the
 * user picks one, the app follows the browser/OS setting.
 *
 * The .dark class goes on <html>; Tailwind reads it (see the @variant in
 * globals.css) and so does the SweetAlert2 styling, which means dialogs follow
 * the theme without any extra work.
 */
import { register } from "./registry";

const STORAGE_KEY = "inventory-theme";

/** "system" until the user clicks the toggle, then "light" or "dark". */
type ThemePreference = "system" | "light" | "dark";
type ActiveTheme = "light" | "dark";

let darkModeQuery: MediaQueryList | null = null;
let themeChangeHandler: ((event: MediaQueryListEvent) => void) | null = null;
let toggleHandlers: { element: HTMLElement; handler: EventListener }[] = [];

function readPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // Private mode or blocked storage: fall back to the system setting.
  }
  return "system";
}

function writePreference(value: ThemePreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Nothing to do: the theme still applies for this visit.
  }
}

function systemIsDark(): boolean {
  return darkModeQuery ? darkModeQuery.matches : false;
}

function resolveTheme(preference: ThemePreference): ActiveTheme {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return systemIsDark() ? "dark" : "light";
}

/** Every toggle button says what it will do next, and shows the right icon. */
function syncToggles(theme: ActiveTheme): void {
  const buttons = document.querySelectorAll<HTMLElement>(".theme-toggle");
  buttons.forEach((button) => {
    const nextLabel = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    button.setAttribute("aria-label", nextLabel);
    button.setAttribute("title", nextLabel);
    button.setAttribute("data-theme", theme);

    const label = button.querySelector<HTMLElement>(".theme-toggle-label");
    if (label) {
      label.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    }
  });
}

function applyTheme(theme: ActiveTheme): void {
  if (theme === "dark") {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
  document.documentElement.setAttribute("data-theme", theme);
  syncToggles(theme);
}

/**
 * Called by the toggle: flips to the opposite of what is on screen right now
 * and remembers that as the user's choice.
 */
function toggleTheme(): void {
  const current = resolveTheme(readPreference());
  const next: ActiveTheme = current === "dark" ? "light" : "dark";
  writePreference(next);
  applyTheme(next);
}

function destroyTheme(): void {
  if (darkModeQuery && themeChangeHandler) {
    darkModeQuery.removeEventListener("change", themeChangeHandler);
  }
  darkModeQuery = null;
  themeChangeHandler = null;

  for (const entry of toggleHandlers) {
    entry.element.removeEventListener("click", entry.handler);
  }
  toggleHandlers = [];
}

function initTheme(): void {
  destroyTheme();

  darkModeQuery = window.matchMedia("(prefers-color-scheme: dark)");

  // Only followed while the user has not picked a theme themselves.
  themeChangeHandler = () => {
    if (readPreference() === "system") {
      applyTheme(systemIsDark() ? "dark" : "light");
    }
  };
  darkModeQuery.addEventListener("change", themeChangeHandler);

  applyTheme(resolveTheme(readPreference()));

  const buttons = document.querySelectorAll<HTMLElement>(".theme-toggle");
  buttons.forEach((button) => {
    const handler: EventListener = (event) => {
      event.preventDefault();
      toggleTheme();
    };
    button.addEventListener("click", handler);
    toggleHandlers.push({ element: button, handler });
  });
}

register({ initTheme, destroyTheme });
