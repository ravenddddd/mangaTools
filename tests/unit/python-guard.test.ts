// @vitest-environment jsdom
/**
 * Python backend probe, startup gate, and the settings-page guard.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers } from "./fakes/plugin-api";
import { renderAppGate } from "./fakes/gate";
import { resetClient } from "./fakes/store";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { probeBackend } from "../../src/api/backend-probe";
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

describe("the Python probe", () => {
  it("reports a supported interpreter", async () => {
    answers.pluginOperation = () => ({
      python: "3.13.7",
      minimum: "3.10",
      supported: true,
    });
    await expect(probeBackend()).resolves.toStrictEqual({
      status: "ok",
      python: "3.13.7",
    });
  });

  it("reports an old interpreter as unsupported", async () => {
    answers.pluginOperation = {
      python: "3.8.18",
      minimum: "3.10",
      supported: false,
    };
    await expect(probeBackend()).resolves.toStrictEqual({
      status: "unsupported",
      python: "3.8.18",
      minimum: "3.10",
    });
  });

  it("recognises a missing Python executable", async () => {
    answers.pluginOperation = () => {
      throw new Error('exec: "python": executable file not found in $PATH');
    };
    await expect(probeBackend()).resolves.toStrictEqual({
      status: "missing",
    });
  });

  it("reports an unexpected probe failure", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      answers.pluginOperation = () => {
        throw new Error("the probe broke");
      };
      await expect(probeBackend()).resolves.toStrictEqual({
        status: "error",
        message: "the probe broke",
      });
    } finally {
      error.mockRestore();
    }
  });
});

describe("the startup gate", () => {
  it("holds App content until the probe settles", () => {
    const view = renderAppGate();
    expect(view.container.textContent).toBe("");

    act(() => {
      setStashVersionHealth({ status: "ok", version: "v0.32.0" });
      setBackendHealth({ status: "ok", python: "3.13.7" });
    });
    expect(view.container.textContent).toBe("ready");
  });
});

describe("the settings-page Python guard", () => {
  it("replaces the settings sections when Python is missing", async () => {
    answers.pythonPath = "C:\\Python310\\python.exe";
    setBackendHealth({ status: "missing" });
    const view = render(React.createElement(MangaToolsSettings));

    expect(
      view.container.querySelector(".ErrorMessage-container")
    ).toBeTruthy();
    expect(view.container.querySelector("#mangaTools-uiLocale")).toBeNull();
    await waitFor(() => {
      expect(view.container.textContent).toContain("C:\\Python310\\python.exe");
    });
    expect(view.container.textContent).toContain("Python is unavailable");
    expect(view.container.textContent).toContain("Plugin features are paused");
    expect(
      view.container
        .querySelector(".ErrorMessage-container a")
        ?.getAttribute("href")
    ).toMatch(/\/settings\?tab=system$/);
  });

  it("shows the found and minimum versions for an unsupported interpreter", () => {
    setBackendHealth({
      status: "unsupported",
      python: "3.8.18",
      minimum: "3.10",
    });
    const view = render(React.createElement(MangaToolsSettings));
    expect(view.container.textContent).toContain(
      "Stash found Python 3.8.18, but Python 3.10 or later is required."
    );
  });
});
