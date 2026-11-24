// @vitest-environment jsdom
/**
 * The plugin's own pages: both routes are registered, the default view is the
 * empty shell, and the settings route draws the settings page.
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
import { routes } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";

function routeElement(path: string): ReactElement {
  const route = routes.find((entry) => entry.path === path);
  expect(route, path).toBeTruthy();
  const component = (route as { component: ComponentType }).component;
  return createElement(component);
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
});

describe("the Manga page", () => {
  it("registers both routes", () => {
    installMangaPage();
    expect(routes.map((entry) => entry.path)).toEqual([
      MANGA_SETTINGS_PATH,
      MANGA_PAGE_PATH,
    ]);
  });

  it("draws the empty state and a link to its settings", () => {
    installMangaPage();
    render(routeElement(MANGA_PAGE_PATH));
    expect(screen.getByText("Manga")).toBeTruthy();
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
    const link = screen.getByText("Open settings").closest("a");
    expect(link?.getAttribute("href")).toBe(MANGA_SETTINGS_PATH);
  });

  it("draws the settings page on the settings route", () => {
    installMangaPage();
    render(routeElement(MANGA_SETTINGS_PATH));
    expect(screen.getByText("Settings")).toBeTruthy();
  });
});
