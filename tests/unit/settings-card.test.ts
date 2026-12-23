// @vitest-environment jsdom
/**
 * The link in Stash's plugin card: spliced into the header row, for this plugin
 * only, after the manifest link and before Enable/Disable.
 */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import * as React from "react";
import { installSettingsCardLink } from "../../src/features/settings/settings-card";
import { SETTINGS_PATH } from "../../src/features/settings/paths";
import { patches } from "./fakes/plugin-api";

installSettingsCardLink();

function cardOf(pluginID: string): Record<string, unknown> {
  return {
    topLevel: React.createElement(
      React.Fragment,
      null,
      React.createElement("a", { href: "/plugin/" + pluginID }, "link"),
      React.createElement("button", null, "Enable")
    ),
    children: [React.createElement("div", { pluginID, settings: [] })],
  };
}

function settingGroupPatch(): (...args: unknown[]) => unknown[] {
  const patch = patches
    .filter((entry) => entry.target === "SettingGroup")
    .pop();
  expect(patch, "a before-patch on SettingGroup").toBeTruthy();
  expect(patch?.order).toBe("before");
  return patch?.fn as (...args: unknown[]) => unknown[];
}

describe("the settings card link", () => {
  it("splices the link into this plugin's header row", () => {
    const args = settingGroupPatch()(cardOf("mangaTools"));
    const topLevel = (args[0] as { topLevel: ReactElement }).topLevel;
    render(topLevel);

    const settings = screen.getByText("Settings").closest("a");
    expect(settings?.getAttribute("href")).toBe(SETTINGS_PATH);
    expect(settings?.className).toContain("btn");

    // Order: the manifest link, ours, then Enable/Disable.
    const anchors = Array.from(document.querySelectorAll("a"));
    expect(anchors.map((anchor) => anchor.getAttribute("href"))).toEqual([
      "/plugin/mangaTools",
      SETTINGS_PATH,
    ]);
    expect(document.querySelector("button")?.textContent).toBe("Enable");
  });

  it("leaves another plugin's card alone", () => {
    const props = cardOf("otherPlugin");
    const args = settingGroupPatch()(props);
    expect(args[0]).toBe(props);
  });
});
