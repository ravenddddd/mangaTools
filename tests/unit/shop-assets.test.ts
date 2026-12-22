// @vitest-environment jsdom
/** Shop icon uploads and pruning, and how `asset:` tokens become URLs. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { settings } from "../../src/core/settings";
import { saveSettings } from "../../src/core/settings/sync";
import { ShopsSetting } from "../../src/features/shops/shop-editor";
import { builtinShops, type Shop } from "../../src/features/shops/shop-model";
import {
  fetchShopIcon,
  pruneShopIcons,
  shopIconPaths,
  uploadShopIcon,
} from "../../src/api/shop-assets";
import { shopIconUrl } from "../../src/features/shops/shops";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const shop = (name: string, icon: string): Shop => ({
  name,
  icon,
  domains: [name.toLowerCase() + ".test"],
  regexes: [],
});

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  vi.restoreAllMocks();
  settings.settingsLoaded = true;
  settings.shops = builtinShops();
});

describe("shop icon URLs", () => {
  it("serves uploaded and built-in icons under the asset base", () => {
    const base = "/plugin/mangaTools/";
    expect(
      shopIconUrl(shop("Example", "asset:shops/uploaded-a.png"), base)
    ).toBe("/plugin/mangaTools/assets/shops/uploaded-a.png");
    expect(shopIconUrl(shop("DLsite", "builtin:dlsite"), base)).toBe(
      "/plugin/mangaTools/assets/shops/favicon-dlsite.ico"
    );
    expect(
      shopIconUrl(shop("Old", "data:image/png;base64,AA=="), base),
      "legacy data URIs are not drawn"
    ).toBe("");
    expect(shopIconUrl(shop("Example", "asset:shops/uploaded-a.png"), "")).toBe(
      ""
    );
  });
});

describe("fetching a shop icon", () => {
  it("runs the backend operation with the shop domains", async () => {
    answers.pluginOperation = {
      dataUrl: "data:image/png;base64,FETCHED",
    };
    await expect(fetchShopIcon(["dlsite.com", "www.dlsite.com"])).resolves.toBe(
      "data:image/png;base64,FETCHED"
    );
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "icon.fetch",
        domains: ["dlsite.com", "www.dlsite.com"],
      },
    });
  });

  it("rejects an answer that is not an image data URI", async () => {
    answers.pluginOperation = { dataUrl: "https://example.test/icon.png" };
    await expect(fetchShopIcon(["dlsite.com"])).rejects.toThrow(
      /icon data URI/
    );
  });
});

describe("uploading a shop icon", () => {
  it("runs the backend operation and answers an asset token", async () => {
    answers.pluginOperation = { path: "shops/uploaded-abc.png" };
    await expect(uploadShopIcon("data:image/png;base64,AA==")).resolves.toBe(
      "asset:shops/uploaded-abc.png"
    );
    expect(mutations).toHaveLength(1);
    expect(mutations[0].text).toContain("runPluginOperation");
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.upload",
        kind: "shop",
        data: "data:image/png;base64,AA==",
      },
    });
  });

  it("rejects an answer that is not a shop asset path", async () => {
    answers.pluginOperation = { path: "icons/elsewhere.png" };
    await expect(uploadShopIcon("data:image/png;base64,AA==")).rejects.toThrow(
      /shop icon path/
    );
  });
});

describe("pruning shop icons", () => {
  it("keeps the deduplicated asset paths the shops reference", async () => {
    const shops = [
      shop("One", "asset:shops/uploaded-a.png"),
      shop("Two", "asset:shops/uploaded-a.png"),
      shop("Three", "builtin:dlsite"),
      shop("Four", "data:image/png;base64,AA=="),
    ];
    expect([...shopIconPaths(shops)]).toStrictEqual(["shops/uploaded-a.png"]);

    await pruneShopIcons(shops);
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.prune",
        kind: "shop",
        keep: ["shops/uploaded-a.png"],
      },
    });
  });

  const pruneMutations = () =>
    mutations.filter(
      (entry) =>
        (entry.variables as { args?: { mode?: string } } | undefined)?.args
          ?.mode === "asset.prune"
    );

  const saveFromEditor = async (shops: Shop[], removeRow: boolean) => {
    settings.shops = shops;
    settings.settingsLoaded = true;
    answers.pluginConfig = { mangaTools: {} };
    const view = render(
      React.createElement(ShopsSetting, { persist: saveSettings })
    );
    fireEvent.click(view.container.querySelector("button") as HTMLElement);
    if (removeRow) {
      fireEvent.click(
        document.querySelector(".manga-tools-shop-delete") as HTMLElement
      );
    }
    fireEvent.click(
      document.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    await settle();
  };

  it("prunes after a shop save that changes the uploaded icons", async () => {
    await saveFromEditor([shop("One", "asset:shops/uploaded-a.png")], true);

    const prune = pruneMutations();
    expect(prune).toHaveLength(1);
    expect(prune[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.prune",
        kind: "shop",
        keep: [],
      },
    });
  });

  it("does not prune when the uploaded icons did not change", async () => {
    await saveFromEditor([shop("One", "asset:shops/uploaded-a.png")], false);

    expect(pruneMutations()).toHaveLength(0);
  });
});
