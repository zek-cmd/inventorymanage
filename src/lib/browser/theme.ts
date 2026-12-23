/**
 * Dark mode follows the browser setting, exactly as it did before: the .dark
 * class goes on <html> and Tailwind takes it from there.
 */
import { register } from "./registry";

let darkModeQuery: MediaQueryList | null = null;
let themeChangeHandler: ((event: MediaQueryListEvent) => void) | null = null;

function applyTheme(isDark: boolean): void {
  if (isDark) {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
}

function destroyTheme(): void {
  if (darkModeQuery && themeChangeHandler) {
    darkModeQuery.removeEventListener("change", themeChangeHandler);
    darkModeQuery = null;
    themeChangeHandler = null;
  }
}

function initTheme(): void {
  destroyTheme();

  darkModeQuery = window.matchMedia("(prefers-color-scheme: dark)");

  themeChangeHandler = (event) => {
    applyTheme(event.matches);
  };

  applyTheme(darkModeQuery.matches);

  darkModeQuery.addEventListener("change", themeChangeHandler);
}

register({ initTheme, destroyTheme });
