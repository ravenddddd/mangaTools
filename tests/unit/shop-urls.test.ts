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
import { NS } from "../../src/core/languages";
import { decorateShopUrls } from "../../src/shops/shop-urls";

const DL_URL = "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html";
const FANZA_URL = "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_790745/";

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
  document.body.innerHTML = "";
  NS.shopLinks = true;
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
    NS.shopLinks = false;
    const form = editForm();
    decorateShopUrls(form);
    expect(prefix(form)).toBeNull();
  });
});
