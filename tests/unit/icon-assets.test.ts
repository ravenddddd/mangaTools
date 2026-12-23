// @vitest-environment jsdom
/** Field icon asset operations and pruning after the icon setting changes. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { settings } from "../../src/core/settings";
import { saveSettings } from "../../src/core/settings/sync";
import {
  DEFAULT_ICONS,
  type IconChoices,
} from "../../src/features/icons/icon-model";
import {
  iconAssetPaths,
  pruneFieldIcons,
  uploadFieldIcon,
} from "../../src/api/icon-assets";
import { IconsSetting } from "../../src/features/icons/icon-settings";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  vi.restoreAllMocks();
  settings.settingsLoaded = true;
  settings.icons = { ...DEFAULT_ICONS };
});

describe("uploading a field icon", () => {
  it("runs the backend operation and answers an asset token", async () => {
    answers.pluginOperation = { path: "icons/uploaded-abc.svg" };
    await expect(
      uploadFieldIcon("data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E")
    ).resolves.toBe("asset:icons/uploaded-abc.svg");
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.upload",
        kind: "icon",
        data: "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E",
      },
    });
  });

  it("rejects an answer that is not an icon asset path", async () => {
    answers.pluginOperation = { path: "shops/uploaded-abc.png" };
    await expect(
      uploadFieldIcon("data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E")
    ).rejects.toThrow(/icon asset path/);
  });
});

describe("pruning field icons", () => {
  it("keeps deduplicated asset paths and ignores names and legacy data URIs", async () => {
    const icons: IconChoices = {
      mark: "asset:icons/uploaded-a.svg",
      raw: "asset:icons/uploaded-a.svg",
      cooked: "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E",
      censored: "chess-board",
      uncensored: "",
    };
    expect([...iconAssetPaths(icons)]).toStrictEqual(["icons/uploaded-a.svg"]);
    await pruneFieldIcons(icons);
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.prune",
        kind: "icon",
        keep: ["icons/uploaded-a.svg"],
      },
    });
  });

  it("runs after saving an icon setting that drops an uploaded icon", async () => {
    answers.pluginConfig = { mangaTools: {} };
    settings.icons = {
      ...DEFAULT_ICONS,
      mark: "asset:icons/uploaded-old.svg",
    };
    const view = render(
      React.createElement(IconsSetting, { persist: saveSettings })
    );
    fireEvent.click(view.container.querySelector("button") as HTMLElement);
    const markInput = document.querySelector(
      "input.text-input"
    ) as HTMLInputElement;
    fireEvent.change(markInput, { target: { value: "chess-board" } });
    fireEvent.click(
      document.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    await settle();

    const prune = mutations.filter(
      (entry) =>
        (entry.variables as { args?: { mode?: string } } | undefined)?.args
          ?.mode === "asset.prune"
    );
    expect(prune).toHaveLength(1);
    expect(prune[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.prune",
        kind: "icon",
        keep: [],
      },
    });
  });
});
