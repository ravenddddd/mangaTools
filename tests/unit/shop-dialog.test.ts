// @vitest-environment jsdom
/**
 * The shop list's settings control and the dialog behind it.
 *
 * Ported from `tests/sections/11-shops.js`. The control names the list, says how
 * long it is, and opens the editor; the settings page places it before the Shop
 * links switch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations } from "./fakes/plugin-api";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { ShopDialog, ShopsSetting } from "../../src/features/shops/shop-editor";
import { ShopForm } from "../../src/features/shops/shop-form";
import { builtinShops, type Shop } from "../../src/features/shops/shop-model";
import { settings } from "../../src/core/settings";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.shops = builtinShops();
  answers.pluginOperation = { path: "shops/uploaded-icon.png" };
  mutations.length = 0;
});

afterEach(() => {
  answers.failMutations = false;
  answers.pluginOperation = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pendingIconUpload() {
  let reader: {
    result: string;
    onload: (() => void) | null;
  } | null = null;
  class PendingFileReader {
    result = "";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(): void {
      reader = this;
    }
    abort(): void {}
  }
  let image: {
    onload: (() => void) | null;
    onerror: (() => void) | null;
  } | null = null;
  class PendingImage {
    naturalWidth = 64;
    naturalHeight = 64;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private source = "";
    get src(): string {
      return this.source;
    }
    set src(value: string) {
      this.source = value;
      image = this;
    }
  }
  vi.stubGlobal("FileReader", PendingFileReader);
  vi.stubGlobal("Image", PendingImage);
  const context = { drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/png;base64,ICON"
  );

  return {
    finish() {
      if (!reader) return;
      reader.result = "data:image/png;base64,SOURCE";
      reader.onload?.();
      image?.onload?.();
    },
    fail() {
      if (!reader) return;
      reader.result = "data:image/png;base64,SOURCE";
      reader.onload?.();
      image?.onerror?.();
    },
    finishImage() {
      image?.onload?.();
    },
  };
}

function renderDialog(onSave: (shops: Shop[]) => void = () => undefined) {
  return render(
    React.createElement(ShopDialog, {
      onClose: () => undefined,
      onSave,
    })
  ).container;
}

function openEditor(onSave: (shops: Shop[]) => void = () => undefined) {
  const container = renderDialog(onSave);
  fireEvent.click(
    container.querySelector(".manga-tools-shop-row") as HTMLElement
  );
  return container;
}

function chooseIcon(container: HTMLElement): void {
  const input = container.querySelector(
    '.manga-tools-shop-form input[type="file"]'
  ) as HTMLInputElement;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [{ name: "icon.png" }],
  });
  fireEvent.change(input);
}

describe("keyboard activation of a shop row", () => {
  it("does not intercept Enter on the Delete button", () => {
    const container = renderDialog();
    const row = container.querySelector(".manga-tools-shop-row") as HTMLElement;
    const remove = container.querySelector(
      ".manga-tools-shop-delete"
    ) as HTMLElement;

    fireEvent.keyDown(remove, { key: "Enter" });
    expect(row.classList.contains("is-open"), "Delete activates itself").toBe(
      false
    );

    fireEvent.keyDown(row, { key: "Enter" });
    expect(row.classList.contains("is-open"), "the row still activates").toBe(
      true
    );
  });
});

describe("a shop icon being read", () => {
  it("keeps edits made while the icon is still decoding", async () => {
    const upload = pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    const name = container.querySelector(
      ".manga-tools-shop-form input.text-input"
    ) as HTMLInputElement;
    chooseIcon(container);
    fireEvent.change(name, { target: { value: "Renamed" } });
    await act(async () => {
      upload.finish();
      await settle();
    });

    expect(name.value, "the later typing is kept").toBe("Renamed");
    fireEvent.click(
      container.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    expect(saved).toHaveLength(1);
    expect(saved[0][0].icon).toBe("asset:shops/uploaded-icon.png");
  });

  it("keeps the existing icon and reports a failed decode", async () => {
    settings.shops = [
      {
        name: "Example",
        icon: "asset:shops/uploaded-old.png",
        domains: ["example.com"],
        regexes: [],
      },
    ];
    const upload = pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    chooseIcon(container);
    await act(async () => {
      upload.fail();
      await settle();
    });

    expect(container.textContent).toContain("Could not read that image");
    fireEvent.click(
      container.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    expect(saved[0][0].icon, "a broken image does not clear the icon").toBe(
      "asset:shops/uploaded-old.png"
    );
  });

  it("reports an upload failure and keeps the existing icon", async () => {
    settings.shops = [
      {
        name: "Example",
        icon: "asset:shops/uploaded-old.png",
        domains: ["example.com"],
        regexes: [],
      },
    ];
    answers.failMutations = true;
    const upload = pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    chooseIcon(container);
    await act(async () => {
      upload.finish();
      await settle();
    });

    expect(container.textContent).toContain("Could not save that icon");
    fireEvent.click(
      container.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    expect(saved[0][0].icon).toBe("asset:shops/uploaded-old.png");
  });

  it("does not bring back a row deleted while its icon is decoding", async () => {
    const upload = pendingIconUpload();
    const container = openEditor();
    const count = container.querySelectorAll(".manga-tools-shop-entry").length;
    chooseIcon(container);
    fireEvent.click(
      container.querySelector(".manga-tools-shop-delete") as HTMLElement
    );

    await act(async () => {
      upload.finish();
      await settle();
    });

    expect(container.querySelectorAll(".manga-tools-shop-entry").length).toBe(
      count - 1
    );
    expect(
      mutations,
      "a cancelled upload never reaches the backend"
    ).toHaveLength(0);
  });

  it("fetches the site icon and stores it as an asset", async () => {
    answers.pluginOperation = (args: { mode?: string }) =>
      args.mode === "icon.fetch"
        ? { dataUrl: "data:image/png;base64,FETCHED" }
        : { path: "shops/uploaded-icon.png" };
    const upload = pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    fireEvent.click(
      container.querySelector(".manga-tools-shop-icon-fetch") as HTMLElement
    );
    await act(async () => {
      await settle();
    });
    await act(async () => {
      upload.finishImage();
      await settle();
    });
    fireEvent.click(
      container.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    expect(saved).toHaveLength(1);
    expect(saved[0][0].icon).toBe("asset:shops/uploaded-icon.png");
    expect(mutations.map((entry) => entry.variables as unknown)).toStrictEqual([
      {
        plugin_id: "mangaTools",
        args: { mode: "icon.fetch", domains: ["dlsite.com"] },
      },
      {
        plugin_id: "mangaTools",
        args: {
          mode: "asset.upload",
          kind: "shop",
          data: "data:image/png;base64,ICON",
        },
      },
    ]);
  });

  it("reports a site icon fetch failure and keeps the existing icon", async () => {
    settings.shops = [
      {
        name: "Example",
        icon: "asset:shops/uploaded-old.png",
        domains: ["example.com"],
        regexes: [],
      },
    ];
    answers.failMutations = true;
    pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    fireEvent.click(
      container.querySelector(".manga-tools-shop-icon-fetch") as HTMLElement
    );
    await act(async () => {
      await settle();
    });

    expect(container.textContent).toContain(
      "Could not fetch an icon from that site"
    );
    fireEvent.click(
      container.querySelector(".modal-footer .btn-primary") as HTMLElement
    );
    expect(saved[0][0].icon).toBe("asset:shops/uploaded-old.png");
  });

  it("disables Save until the icon is in the draft", async () => {
    const upload = pendingIconUpload();
    const saved: Shop[][] = [];
    const container = openEditor((shops) => saved.push(shops));
    const save = container.querySelector(
      ".modal-footer .btn-primary"
    ) as HTMLButtonElement;
    chooseIcon(container);
    expect(save.disabled, "Save waits for the upload").toBe(true);
    fireEvent.click(save);
    expect(saved).toStrictEqual([]);

    await act(async () => {
      upload.finish();
      await settle();
    });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(saved).toHaveLength(1);
    expect(saved[0][0].icon).toBe("asset:shops/uploaded-icon.png");
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: {
        mode: "asset.upload",
        kind: "shop",
        data: "data:image/png;base64,ICON",
      },
    });
  });
});

describe("the shops row", () => {
  it("has a button that opens the editor", () => {
    const container = render(
      React.createElement(ShopsSetting, { persist: async () => undefined })
    ).container;

    expect(container.querySelector("button"), "a way in").toBeTruthy();
  });

  it("draws the editor when the button is pressed", () => {
    const container = render(
      React.createElement(ShopsSetting, { persist: async () => undefined })
    ).container;

    fireEvent.click(container.querySelector("button") as HTMLElement);

    // The editor is a dialog with a row per shop and a way to add one.
    expect(container.ownerDocument.querySelectorAll("x-modal").length).toBe(1);
  });

  it("opens its hidden file input from the icon picker button", () => {
    const container = render(
      React.createElement(ShopForm, {
        shop: settings.shops[0],
        issues: { name: "", domains: "", domainAt: [], regexAt: [] },
        onChange: () => undefined,
      })
    ).container;
    const input = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement | null;
    expect(input, "a React file input is rendered").toBeTruthy();
    expect(input?.getAttribute("accept")).toBe("image/*");
    expect(input?.hasAttribute("hidden")).toBe(true);

    const click = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      fireEvent.click(
        container.querySelector(".manga-tools-shop-icon-pick") as HTMLElement
      );
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      click.mockRestore();
    }
  });
});
