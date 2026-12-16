/**
 * The shops a gallery's links can point at, matched against the configured list.
 *
 * A gallery's links live in **Stash's own `urls`** — plain strings, no label —
 * and this module derives everything from them: which shop a link belongs to, the
 * product code inside it, and the icon. Nothing is stored and nothing is written:
 * change the link and the badge follows (at the next store refresh), with no
 * second copy to migrate.
 *
 * The list itself is data — its shape and rules are in shop-model.ts, and the
 * settings page edits it. This module is the half that knows the running plugin:
 * where a built-in icon is served from, and the list currently in force
 * (`settings.shops`, which `refreshSettings` keeps fresh).
 *
 * **Recognition is by registered domain**, not by matching the whole URL: a
 * `book.dmm.co.jp` link is FANZA, and a shop may move its pages around without
 * changing its host. The code is then read by the shop's own patterns, tried in
 * the order entered — the first one that captures wins. A link on the right host
 * whose shape no pattern knows keeps its icon and shows no code; guessing a code
 * would be worse than showing none.
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import { assetBase } from "@/core/store";
import { settings } from "@/core/settings";
import {
  BUILTIN_ICONS,
  BUILTIN_SHOPS,
  builtinShops,
  codeOf,
  compilePattern,
  domainOwner,
  isValidDomain,
  moveItem,
  nameTaken,
  normalizeDomain,
  patternsOf,
  type Shop,
  shopsFromJson,
  shopsToJson,
} from "./shop-model";

export type { Shop };
export {
  BUILTIN_ICONS,
  BUILTIN_SHOPS,
  builtinShops,
  compilePattern,
  domainOwner,
  isValidDomain,
  moveItem,
  nameTaken,
  normalizeDomain,
  shopsFromJson,
  shopsToJson,
};

const PluginApi = requirePluginApi();

/** One recognised link: the shop, the code ("" when unparsed), and the URL. */
export interface ShopLink {
  shop: Shop;
  code: string;
  url: string;
}

/**
 * Each shop's patterns, compiled once.
 *
 * A shop object is replaced rather than edited — the settings reader builds a new
 * list and the editor saves a new one — so the cache can be keyed by the object
 * itself: a shop that has moved has a different key and is compiled again. Without
 * it every link of every render rebuilt its patterns from source.
 */
const COMPILED = new WeakMap<Shop, RegExp[]>();

function patternsFor(shop: Shop): RegExp[] {
  const cached = COMPILED.get(shop);
  if (cached) return cached;

  const patterns = patternsOf(shop);
  COMPILED.set(shop, patterns);
  return patterns;
}

/** The shop a link belongs to, and its code, or null for any other link. */
export function shopOf(raw: string): ShopLink | null {
  let url: URL;
  try {
    url = new URL(String(raw));
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  // A trailing dot is the dotted-FQDN spelling of the same host, and WHATWG's
  // URL keeps it: `www.dlsite.com.` is the same site to a browser. Left on, it
  // fails both the equality and the `.dlsite.com` test below.
  const host = url.hostname.toLowerCase().replace(/\.$/, "");

  for (const shop of settings.shops) {
    const matched = shop.domains.some(
      (domain) => host === domain || host.endsWith("." + domain)
    );
    if (!matched) continue;

    return {
      shop,
      code: codeOf(patternsFor(shop), String(raw)),
      url: String(raw),
    };
  }
  return null;
}

/** The recognised links among a gallery's `urls`, in their own order. */
export function shopsIn(urls: string[]): ShopLink[] {
  const out: ShopLink[] = [];
  const seen = new Set<string>();

  urls.forEach((raw) => {
    const found = shopOf(raw);
    if (!found || seen.has(found.url)) return;
    seen.add(found.url);
    out.push(found);
  });

  return out;
}

/**
 * Where a shop's icon is served from.
 *
 * `assetBase` is the plugin's own asset root, known once the half has started;
 * before that a built-in icon is "" and callers draw no image rather than a broken
 * one. An uploaded icon is a data URI and needs no base at all — the plugin has no
 * files of its own it can write, so an image the user picks is kept in the
 * settings as one.
 */
export function shopIconUrl(shop: Shop): string {
  const icon = shop.icon || "";
  if (icon.startsWith("data:image/")) return icon;

  const prefix = "builtin:";
  if (!icon.startsWith(prefix)) return "";
  const key = icon.slice(prefix.length);
  if (BUILTIN_ICONS.indexOf(key) === -1) return "";
  if (!assetBase) return "";
  return assetBase + "assets/shops/favicon-" + key + ".ico";
}

/**
 * A stand-in icon for a shop that has none: its first character, on a colour
 * derived from its name.
 *
 * The colour is the name's hash rather than a stored value, so the same shop is
 * the same block everywhere it is drawn — badges, link heads, the editor — and
 * on every browser, with nothing to keep in step. 45% saturation keeps every hue
 * readable under white type; 38% lightness keeps it dark enough for Stash's dark
 * theme.
 */
export interface ShopLetter {
  letter: string;
  color: string;
}

export function shopLetter(shop: Shop): ShopLetter | null {
  if (shopIconUrl(shop)) return null;

  const name = shop.name.trim();
  if (!name) return null;

  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }

  return {
    letter: Array.from(name)[0].toUpperCase(),
    color: "hsl(" + (hash % 360) + ", 45%, 38%)",
  };
}

/**
 * A shop's icon, or the first letter of its name on the colour that name gives
 * it. One block in the editor, the link-row heads and the badges.
 */
export function ShopIcon(props: { shop: Shop; alt?: string }) {
  const src = shopIconUrl(props.shop);
  if (src) {
    return (
      <img
        className="manga-tools-shop-icon"
        src={src}
        alt={props.alt ?? ""}
        draggable={false}
      />
    );
  }

  const letter = shopLetter(props.shop);
  if (!letter) return null;

  return (
    <span
      className="manga-tools-shop-letter"
      aria-hidden="true"
      style={{ backgroundColor: letter.color }}
    >
      {letter.letter}
    </span>
  );
}

/**
 * The badges in the manga info block: icon and code, each one a link.
 *
 * Each is Stash's native tag pill (a Bootstrap Badge with `tag-item tag-link`),
 * so the theme paints the shell and only the icon and code layout is ours. No
 * shop name: the icon says which shop, and the code is what a reader actually
 * needs to find the work there. The name lives in the `title`.
 */
export function ShopBadges(props: { links: ShopLink[] }) {
  const Badge = PluginApi.libraries.Bootstrap.Badge;

  return (
    <span className="manga-tools-shop-badges">
      {props.links.map((link) => {
        const title = link.shop.name + (link.code ? " · " + link.code : "");

        return (
          <Badge
            key={link.url}
            variant="secondary"
            className="tag-item tag-link"
          >
            <a
              className="manga-tools-shop-badge"
              href={link.url}
              title={title}
              target="_blank"
              rel="noreferrer"
            >
              <ShopIcon shop={link.shop} alt={link.shop.name} />
              {link.code ? (
                <span className="manga-tools-shop-code">{link.code}</span>
              ) : null}
            </a>
          </Badge>
        );
      })}
    </span>
  );
}

// Exported for the unit tests, which reach them directly.
