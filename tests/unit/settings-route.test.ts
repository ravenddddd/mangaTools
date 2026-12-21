// @vitest-environment jsdom
/**
 * The plugin's settings route: registered at its path, and the settings page is
 * what it draws. No page is mounted under `/plugins/mangaTools` itself.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import type { ComponentType, ReactElement } from "react";
import { SETTINGS_PATH } from "../../src/features/settings/paths";
import { installSettingsRoute } from "../../src/features/settings/route";
import { routes } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { settings } from "../../src/core/settings";

function routeElement(): ReactElement {
  const route = routes.find((entry) => entry.path === SETTINGS_PATH);
  expect(route, SETTINGS_PATH).toBeTruthy();
  const component = (route as { component: ComponentType }).component;
  return createElement(component);
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  settings.settingsLoaded = true;
  routes.length = 0;
});

describe("the settings page", () => {
  it("registers only the settings route", () => {
    installSettingsRoute();
    expect(routes.map((entry) => entry.path)).toEqual([SETTINGS_PATH]);
  });

  it("draws the settings page", () => {
    installSettingsRoute();
    const container = render(routeElement()).container;

    // Stash's settings layout: a centred column of titled cards, and no page
    // title of its own — each section heading is the h1.
    const page = container.querySelector(".mk-settings-page");
    expect(page).not.toBeNull();
    const sections = page?.querySelectorAll(".setting-section") ?? [];
    expect(sections).toHaveLength(8);
    expect(sections[0]?.querySelector("h1")?.textContent).toBe("Interface");
    expect(sections[1]?.querySelector("h1")?.textContent).toBe("Reader");
    expect(sections[5]?.querySelector("h1")?.textContent).toBe(
      "How the manga info is shown"
    );
    expect(sections[7]?.querySelector("h1")?.textContent).toBe("Maintenance");
    for (const section of [...sections]) {
      expect(section.querySelector(".card")).not.toBeNull();
    }
  });
});
