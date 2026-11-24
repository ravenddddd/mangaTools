// @vitest-environment jsdom
/**
 * The plugin's own pages: one registered route covering both paths, the default
 * view is the empty shell, and the settings path draws the settings page — and
 * only the settings page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import type { ComponentType, ReactElement } from "react";
import {
  MANGA_PAGE_PATH,
  MANGA_SETTINGS_PATH,
  installMangaPage,
} from "../../src/manga/page";
import { fakeHistory, routes } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";

function routeElement(): ReactElement {
  const route = routes.find((entry) => entry.path === MANGA_PAGE_PATH);
  expect(route, MANGA_PAGE_PATH).toBeTruthy();
  const component = (route as { component: ComponentType }).component;
  return createElement(component);
}

/** Draws the plugin's route at an address and returns what landed in the page */
function drawAt(pathname: string): HTMLElement {
  fakeHistory.location.pathname = pathname;
  return render(routeElement()).container;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  routes.length = 0;
  fakeHistory.location.pathname = "/galleries";
});

describe("the Manga page", () => {
  it("registers one route, covering both paths", () => {
    installMangaPage();
    // Two registrations would render both pages on the settings URL: Stash
    // renders every registered route that matches, and v5 matches a prefix.
    expect(routes.map((entry) => entry.path)).toEqual([MANGA_PAGE_PATH]);
  });

  it("draws the empty state and a link to its settings", () => {
    installMangaPage();
    drawAt(MANGA_PAGE_PATH);
    expect(screen.getByText("Manga")).toBeTruthy();
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
    const link = screen.getByText("Open settings").closest("a");
    expect(link?.getAttribute("href")).toBe(MANGA_SETTINGS_PATH);
  });

  it("draws the settings page on the settings path, and not the page under it", () => {
    installMangaPage();
    const container = drawAt(MANGA_SETTINGS_PATH);

    // Stash's settings layout: a centred column of titled cards, and no page
    // title of its own — each section heading is the h1.
    const page = container.querySelector(".mk-settings-page");
    expect(page).not.toBeNull();
    const sections = page?.querySelectorAll(".setting-section") ?? [];
    expect(sections).toHaveLength(6);
    expect(sections[0]?.querySelector("h1")?.textContent).toBe("Reader");
    expect(sections[5]?.querySelector("h1")?.textContent).toBe("Maintenance");
    for (const section of [...sections]) {
      expect(section.querySelector(".card")).not.toBeNull();
    }
    expect(
      container.textContent,
      "the page's empty state is not drawn under the settings"
    ).not.toContain("Nothing here yet.");
  });
});
