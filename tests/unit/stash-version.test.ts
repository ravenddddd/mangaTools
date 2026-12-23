// @vitest-environment jsdom
/**
 * Stash server version probe, startup gate, and the settings-page guard.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers } from "./fakes/plugin-api";
import { renderAppGate } from "./fakes/gate";
import { resetClient } from "./fakes/store";
import { act, cleanup, render } from "@testing-library/react";
import * as React from "react";
import {
  compareVersions,
  MIN_STASH_VERSION,
  probeStashVersion,
} from "../../src/api/stash-version";
import { setBackendHealth } from "../../src/core/backend-health";
import { settings } from "../../src/core/settings";
import { setStashVersionHealth } from "../../src/core/stash-version-health";
import { MangaToolsSettings } from "../../src/features/settings/settings-page";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  setBackendHealth({ status: "unknown" as const });
  setStashVersionHealth({ status: "unknown" as const });
  settings.settingsLoaded = false;
});

describe("version comparison", () => {
  it("compares dotted versions with or without a leading v", () => {
    expect(compareVersions("v0.32.0", "v0.32.0")).toBe(0);
    expect(compareVersions("v0.33.1", "v0.32.0")).toBeGreaterThan(0);
    expect(compareVersions("v0.31.9", "v0.32.0")).toBeLessThan(0);
    expect(compareVersions("0.32.0-12-gabc", MIN_STASH_VERSION)).toBe(0);
  });

  it("rejects strings it cannot read", () => {
    expect(compareVersions("develop", "v0.32.0")).toBeUndefined();
    expect(compareVersions("v0.32.0", "unknown")).toBeUndefined();
  });
});

describe("the Stash version probe", () => {
  it("accepts the minimum version and newer ones", async () => {
    await expect(probeStashVersion()).resolves.toStrictEqual({
      status: "ok",
      version: "v0.32.0",
    });
    answers.stashVersion = "v0.33.0";
    await expect(probeStashVersion()).resolves.toStrictEqual({
      status: "ok",
      version: "v0.33.0",
    });
  });

  it("reports an older version as unsupported", async () => {
    answers.stashVersion = "v0.31.9";
    await expect(probeStashVersion()).resolves.toStrictEqual({
      status: "unsupported",
      version: "v0.31.9",
    });
  });

  it("reports an unexpected answer", async () => {
    answers.stashVersion = null;
    await expect(probeStashVersion()).resolves.toStrictEqual({
      status: "error",
      message: "the Stash version query returned an unexpected answer",
    });
  });

  it("reports a failed query", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      answers.failQueries = true;
      await expect(probeStashVersion()).resolves.toStrictEqual({
        status: "error",
        message: "no answer",
      });
    } finally {
      error.mockRestore();
    }
  });
});

describe("the startup gate with a version check", () => {
  it("waits for Python until the Stash version is accepted", () => {
    const view = renderAppGate();
    act(() => {
      setBackendHealth({ status: "ok", python: "3.13.7" });
    });
    expect(view.container.textContent).toBe("");

    act(() => {
      setStashVersionHealth({ status: "ok", version: "v0.32.0" });
    });
    expect(view.container.textContent).toBe("ready");
  });

  it("releases Stash's UI when the Stash version is refused", () => {
    const view = renderAppGate();
    act(() => {
      setStashVersionHealth({
        status: "unsupported",
        version: "v0.31.9",
      });
    });
    expect(view.container.textContent).toBe("ready");
  });

  it("keeps the gate wrapper when App re-renders after startup", () => {
    const view = renderAppGate(React.createElement("span", null, "ready"));
    act(() => {
      setStashVersionHealth({ status: "ok", version: "v0.32.0" });
      setBackendHealth({ status: "ok", python: "3.13.7" });
    });
    expect(view.container.textContent).toBe("ready");
    const node = view.container.firstChild;

    view.rerenderApp();
    expect(
      view.container.firstChild,
      "an App re-render does not remount the subtree"
    ).toBe(node);
  });
});

describe("the settings-page Stash version guard", () => {
  it("replaces the settings sections when Stash is too old", () => {
    setStashVersionHealth({
      status: "unsupported",
      version: "v0.31.9",
    });
    const view = render(React.createElement(MangaToolsSettings));

    expect(
      view.container.querySelector(".ErrorMessage-container")
    ).toBeTruthy();
    expect(view.container.querySelector("#mangaTools-uiLocale")).toBeNull();
    expect(view.container.textContent).toContain("Stash is too old");
    expect(view.container.textContent).toContain("Plugin features are paused");
    expect(view.container.textContent).toContain(
      "This plugin requires Stash v0.32.0 or later, but this server is running v0.31.9."
    );
    expect(
      view.container
        .querySelector(".ErrorMessage-container a")
        ?.getAttribute("href")
    ).toMatch(/\/settings\?tab=system$/);
  });

  it("shows the generic message when the version could not be read", () => {
    setStashVersionHealth({
      status: "error",
      message: "the Stash version query returned an unexpected answer",
    });
    const view = render(React.createElement(MangaToolsSettings));
    expect(view.container.textContent).toContain(
      "The Stash version could not be checked."
    );
  });
});
