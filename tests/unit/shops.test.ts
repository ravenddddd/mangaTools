// @vitest-environment jsdom
/**
 * The shops a gallery links to: which link is a shop, which code it carries,
 * and the badges the details block draws for them.
 *
 * Ported from the first two blocks of `tests/sections/11-shops.js`. The
 * recognition is pure and driven directly; the badges are one render.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import {
  ShopBadges,
  shopOf,
  shopsIn,
  type ShopLink,
} from "../../src/features/shops/shops";

const CASES: [string, string, string][] = [
  [
    "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html",
    "DLsite",
    "BJ03044888",
  ],
  [
    "https://www.dlsite.com/maniax/work/=/product_id=RJ01668994.html",
    "DLsite",
    "RJ01668994",
  ],
  // A dotted-FQDN host: the trailing dot is the same site to a browser.
  [
    "https://www.dlsite.com./books/work/=/product_id/BJ03044888.html",
    "DLsite",
    "BJ03044888",
  ],
  // Case and a default port are already normalised by the URL parser.
  [
    "HTTPS://WWW.DLsite.com:443/maniax/work/=/product_id/RJ01668994.html",
    "DLsite",
    "RJ01668994",
  ],
  [
    "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_790745/",
    "FANZA",
    "d_790745",
  ],
  // The book shape, on a different subdomain and with no `cid=`.
  [
    "https://book.dmm.co.jp/product/6300672/b915awnmg04612/",
    "FANZA",
    "b915awnmg04612",
  ],
  // A shape this build does not know keeps the shop and loses only the code.
  ["https://book.dmm.co.jp/product/123456/", "FANZA", ""],
  ["https://dlsoft.dmm.co.jp/detail/hobe_0407/", "FANZA", "hobe_0407"],
  [
    "https://www.dlsite.com/pro/work/=/product_id/VJ008455.html",
    "DLsite",
    "VJ008455",
  ],
  [
    "https://ec.toranoana.jp/tora_r/ec/item/040030474993/",
    "Toranoana",
    "040030474993",
  ],
  [
    "https://www.melonbooks.co.jp/detail/detail.php?product_id=2500562",
    "Melonbooks",
    "2500562",
  ],
];

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("recognising a shop link", () => {
  for (const [url, name, code] of CASES) {
    it(`reads ${name} ${code || "(no code)"} from ${url}`, () => {
      const found = shopOf(url);
      expect(found, `${url} should be recognised`).toBeTruthy();
      expect(found?.shop.name).toBe(name);
      expect(found?.code).toBe(code);
    });
  }

  it("refuses a lookalike host, another site, junk and a dead scheme", () => {
    // `endsWith` on the bare domain would accept the first one.
    expect(shopOf("https://notdlsite.com/x")).toBeNull();
    expect(shopOf("https://www.pixiv.net/artworks/1")).toBeNull();
    expect(shopOf("not a url")).toBeNull();
    expect(shopOf("ftp://www.dlsite.com/x")).toBeNull();
  });
});

describe("the badges", () => {
  const recognised = () =>
    shopsIn([
      "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html",
      "https://www.pixiv.net/artworks/12345678",
      "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_790745/",
      // The same URL twice is one badge.
      "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html",
    ]);

  it("come from the urls, in the gallery's own order", () => {
    expect(
      recognised().map((link) => link.shop.name + ":" + link.code)
    ).toStrictEqual(["DLsite:BJ03044888", "FANZA:d_790745"]);
  });

  it("draw one per link, with the code beside it", () => {
    const container = render(
      React.createElement(ShopBadges, { links: recognised() })
    ).container;
    const badges = [...container.querySelectorAll(".manga-tools-shop-badge")];
    expect(badges.length).toBe(2);
    expect(
      [
        ...container.querySelectorAll(
          ".manga-tools-shop-badges > span.badge.badge-secondary.tag-item.tag-link"
        ),
      ].length
    ).toBe(2);
    expect(
      badges.map(
        (badge) => badge.querySelector(".manga-tools-shop-code")?.textContent
      )
    ).toStrictEqual(["BJ03044888", "d_790745"]);
    expect(badges[0].getAttribute("href")).toBe(
      "https://www.dlsite.com/books/work/=/product_id/BJ03044888.html"
    );
    expect(
      badges.map((badge) => badge.getAttribute("title")),
      "the tooltip names the shop only"
    ).toStrictEqual(["DLsite", "FANZA"]);
  });

  it("draw nothing for a gallery with no shop links", () => {
    const container = render(
      React.createElement(ShopBadges, { links: [] as ShopLink[] })
    ).container;
    expect(container.querySelector(".manga-tools-shop-badge")).toBeNull();
  });
});
