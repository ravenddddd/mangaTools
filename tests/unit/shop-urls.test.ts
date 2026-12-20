// @vitest-environment jsdom
/**
 * The shop head at the front of a link row in Stash's edit form.
 *
 * Ported from the decoration blocks of `tests/sections/11-shops.js`. The URL
 * field is not a patchable component, so the plugin does this by DOM surgery —
 * and the property worth pinning is that every write is guarded: a pass that
 * saw its own insertion would insert again, forever.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { act, cleanup, render } from "@testing-library/react";
import * as React from "react";
import { settings } from "../../src/core/settings";
import { emit } from "../../src/core/store";
import { builtinShops } from "../../src/features/shops/shop-model";
import {
  decorateShopUrls,
  ShopUrlHeads,
  watchShopUrls,
} from "../../src/features/shops/shop-urls";

const DL_URL = "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html";
const FANZA_URL = "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_790745/";
const MELON_URL =
  "https://www.melonbooks.co.jp/detail/detail.php?product_id=2500562";

/** A form with one URL row (a scrape button and an input) and one plain text row */
function editForm(url = DL_URL): HTMLFormElement {
  document.body.innerHTML = `
    <form>
      <div class="input-group" id="url-row">
        <button type="button" class="scrape-url-button">scrape</button>
        <input type="text" value="${url}" />
      </div>
      <div class="input-group" id="text-row">
        <input type="text" value="not a link" />
      </div>
    </form>`;
  return document.querySelector("form") as HTMLFormElement;
}

const prefix = (form: Element) =>
  form.querySelector("#url-row .manga-tools-shop-prefix") as HTMLElement | null;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.shopLinks = true;
  settings.shops = builtinShops();
});

describe("the head on a link row", () => {
  it("is added only to a row that is a link row", () => {
    const form = editForm();
    decorateShopUrls(form);

    expect(prefix(form), "the URL row gets a head").toBeTruthy();
    expect(
      form.querySelector("#text-row .manga-tools-shop-prefix"),
      "a plain text row does not — the scrape button is what identifies one"
    ).toBeNull();
  });

  it("names the shop, and the product code on hover", () => {
    const form = editForm();
    decorateShopUrls(form);

    const head = prefix(form);
    expect(head?.getAttribute("data-shop")).toBe("DLsite");
    expect(
      head?.querySelector(".input-group-text")?.getAttribute("title")
    ).toBe("DLsite · BJ03044888");
  });

  it("does not insert again on a second pass", () => {
    const form = editForm();
    decorateShopUrls(form);
    decorateShopUrls(form);

    expect(form.querySelectorAll(".manga-tools-shop-prefix").length).toBe(1);
  });

  it("rewrites the head when the link becomes another shop", () => {
    const form = editForm();
    decorateShopUrls(form);
    const head = prefix(form);

    const input = form.querySelector("#url-row input") as HTMLInputElement;
    input.value = FANZA_URL;
    decorateShopUrls(form);

    expect(head?.getAttribute("data-shop")).toBe("FANZA");
    expect(
      head?.querySelector(".input-group-text")?.getAttribute("title")
    ).toBe("FANZA · d_790745");
    expect(form.querySelectorAll(".manga-tools-shop-prefix").length).toBe(1);
  });

  it("takes the head away when the link stops being one", () => {
    const form = editForm();
    decorateShopUrls(form);
    expect(prefix(form)).toBeTruthy();

    const input = form.querySelector("#url-row input") as HTMLInputElement;
    input.value = "https://www.pixiv.net/artworks/1";
    decorateShopUrls(form);

    expect(prefix(form)).toBeNull();
  });

  it("draws nothing at all when shop links are switched off", () => {
    settings.shopLinks = false;
    const form = editForm();
    decorateShopUrls(form);
    expect(prefix(form)).toBeNull();
  });
});

describe("watching the form", () => {
  const shopOf = (form: Element) =>
    form
      .querySelector("#url-row .manga-tools-shop-prefix")
      ?.getAttribute("data-shop");

  it("re-decorates a value React rewrote in place", () => {
    const form = editForm();
    const run = () => decorateShopUrls(form);
    run();
    watchShopUrls(form, run);

    const input = form.querySelector("#url-row input") as HTMLInputElement;

    // The drag-reorder case: two rows swap values and no event is dispatched, so
    // `dragend` is the only signal there is.
    input.value = FANZA_URL;
    form.dispatchEvent(new Event("dragend"));
    expect(shopOf(form), "dragend re-decorates the row").toBe("FANZA");

    // A rewrite that lands on blur is the other one.
    input.value = MELON_URL;
    form.dispatchEvent(new Event("change"));
    expect(shopOf(form), "change does too").toBe("Melonbooks");
  });

  it("notices a row added to the form", async () => {
    const form = editForm();
    const run = () => decorateShopUrls(form);
    run();
    const stop = watchShopUrls(form, run);

    // A row becomes a link row when it grows a scrape button; the observer, not
    // the decorator, is what brings the pass back.
    const row = form.querySelector("#text-row") as HTMLElement;
    const input = row.querySelector("input") as HTMLInputElement;
    input.value = MELON_URL;
    const button = document.createElement("button");
    button.className = "scrape-url-button";
    row.appendChild(button);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      row.querySelector(".manga-tools-shop-prefix")?.getAttribute("data-shop"),
      "the new row is decorated"
    ).toBe("Melonbooks");
    stop();
  });

  it("stops listening when the form goes away", () => {
    const form = editForm();
    const run = () => decorateShopUrls(form);
    run();
    const stop = watchShopUrls(form, run);
    stop();

    const input = form.querySelector("#url-row input") as HTMLInputElement;
    input.value = FANZA_URL;
    form.dispatchEvent(new Event("dragend"));

    expect(shopOf(form), "a stopped watcher hears nothing").toBe("DLsite");
  });
});

describe("the mounted URL heads", () => {
  function heads(): HTMLElement {
    const form = editForm();
    const host = document.createElement("div");
    form.appendChild(host);
    render(React.createElement(ShopUrlHeads), { container: host });
    return form;
  }

  it("follows the shop-links switch while the form stays mounted", () => {
    settings.shopLinks = false;
    const form = heads();
    expect(prefix(form)).toBeNull();

    act(() => {
      settings.shopLinks = true;
      emit();
    });
    expect(prefix(form)?.getAttribute("data-shop")).toBe("DLsite");

    act(() => {
      settings.shopLinks = false;
      emit();
    });
    expect(prefix(form)).toBeNull();
  });

  it("re-decorates when the shop list changes", () => {
    const form = heads();
    expect(prefix(form)?.getAttribute("data-shop")).toBe("DLsite");

    act(() => {
      settings.shops = settings.shops.map((shop) =>
        shop.name === "DLsite" ? { ...shop, name: "DLsite Edited" } : shop
      );
      emit();
    });
    expect(prefix(form)?.getAttribute("data-shop")).toBe("DLsite Edited");

    act(() => {
      settings.shops = settings.shops.filter(
        (shop) => shop.name !== "DLsite Edited"
      );
      emit();
    });
    expect(prefix(form)).toBeNull();
  });
});
