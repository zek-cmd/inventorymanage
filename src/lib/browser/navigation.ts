/**
 * The sidebar (and the mobile menu) switch between the four screens without
 * leaving the page, and mark the current one as active.
 */
import { register } from "./registry";

interface NavHandler {
  type: string;
  handler: EventListener;
}

const navigationClickHandlers = new Map<HTMLElement, NavHandler>();

let navLinks: NodeListOf<Element> | null = null;
let mobileMenuBtn: HTMLElement | null = null;
let mobileMenu: HTMLElement | null = null;
let logoutHandlers: { element: HTMLElement; handler: EventListener }[] = [];

const ACTIVE_CLASSES = ["bg-gray-100", "dark:bg-gray-800", "text-gray-900", "dark:text-white"];
const INACTIVE_CLASSES = [
  "text-gray-600",
  "dark:text-gray-400",
  "hover:bg-gray-50",
  "dark:hover:bg-gray-800",
  "hover:text-gray-900",
  "dark:hover:text-white",
];

/** Show one section and hide the other three. */
function showSection(section: string): void {
  const sections: Record<string, HTMLElement | null> = {
    inventory: document.getElementById("inventorySection"),
    requisition: document.getElementById("requisitionSection"),
    return: document.getElementById("returnSection"),
    users: document.getElementById("usersSection"),
  };

  for (const key of Object.keys(sections)) {
    const element = sections[key];
    if (element) {
      element.style.display = "none";
    }
  }

  const targetSection = sections[section];
  if (targetSection) {
    targetSection.style.display = "block";
  }
}

/** Mark every link for this section as active, in the sidebar AND the mobile menu. */
function updateActiveNav(section: string | null): void {
  const allLinks = document.querySelectorAll(".nav-link");
  allLinks.forEach((link) => {
    const isActive = link.getAttribute("data-section") === section;
    link.classList.remove(...(isActive ? INACTIVE_CLASSES : ACTIVE_CLASSES));
    link.classList.add(...(isActive ? ACTIVE_CLASSES : INACTIVE_CLASSES));
    if (isActive) {
      link.classList.add("is-active");
      link.setAttribute("aria-current", "page");
    } else {
      link.classList.remove("is-active");
      link.removeAttribute("aria-current");
    }
  });
}

function destroyNavigation(): void {
  navigationClickHandlers.forEach((config, element) => {
    if (element && config) {
      element.removeEventListener(config.type, config.handler);
    }
  });

  navigationClickHandlers.clear();
  logoutHandlers = [];
  navLinks = null;
  mobileMenuBtn = null;
  mobileMenu = null;
}

function initNavigation(): void {
  destroyNavigation();

  mobileMenuBtn = document.getElementById("mobileMenuBtn");
  mobileMenu = document.getElementById("mobileMenu");

  if (mobileMenuBtn && mobileMenu) {
    const menu = mobileMenu;
    const mobileMenuHandler: EventListener = () => {
      menu.classList.toggle("hidden");
    };
    mobileMenuBtn.addEventListener("click", mobileMenuHandler);
    navigationClickHandlers.set(mobileMenuBtn, { type: "click", handler: mobileMenuHandler });
  }

  navLinks = document.querySelectorAll(".nav-link");

  // Logout buttons (sidebar + mobile header) end the session on the server, so
  // there is no /logout file to link to.
  const logoutButtons = document.querySelectorAll<HTMLElement>("[data-action='logout']");
  logoutButtons.forEach((button) => {
    const logoutHandler: EventListener = (event) => {
      event.preventDefault();
      window.location.href = "/logout";
    };
    button.addEventListener("click", logoutHandler);
    logoutHandlers.push({ element: button, handler: logoutHandler });
  });

  const currentLink = document.querySelector(".nav-link.is-active") || navLinks[0];
  if (currentLink) {
    updateActiveNav(currentLink.getAttribute("data-section"));
  }

  navLinks.forEach((link) => {
    const navClickHandler: EventListener = (event) => {
      event.preventDefault();
      const section = (event.currentTarget as HTMLElement).getAttribute("data-section");
      if (section) {
        showSection(section);
        updateActiveNav(section);
        if (mobileMenu) {
          mobileMenu.classList.add("hidden");
        }
      }
    };
    link.addEventListener("click", navClickHandler);
    navigationClickHandlers.set(link as HTMLElement, { type: "click", handler: navClickHandler });
  });
}

register({ initNavigation, destroyNavigation });
