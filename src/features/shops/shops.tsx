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
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { Tip } from "@/ui/tip";
import { Badge } from "@/native/stash";
import { assetPathOf, assetUrl } from "@/core/assets";
import { assetBase } from "@/core/store";
import { settings } from "@/core/settings";
import { builtinKeyOf, codeOf, patternsOf, type Shop } from "./shop-model";

export type { Shop };

/** One recognised link: the shop, the code ("" when unparsed), and the URL. */
export interface ShopLink {
  /** Shop whose domain the link matched. */
  shop: Shop;
  /** Product code parsed from the link, or "" when no pattern captures it. */
  code: string;
  /** The original link URL. */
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

/**
 * The shop a link belongs to, or null for any other link.
 *
 * Host matching only: unlike `shopOf`, this does not parse the product code.
 *
 * @param raw - The link URL to match.
 * @returns The matched shop, or null for any other link
 */
export function shopFor(raw: string): Shop | null {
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
    if (matched) return shop;
  }
  return null;
}

/** The shop a link belongs to, and its code, or null for any other link.
 *
 * @param raw - The link URL to match.
 * @returns The matched shop link, or null for any other link
 */
export function shopOf(raw: string): ShopLink | null {
  const shop = shopFor(raw);
  if (!shop) return null;
  return {
    shop,
    code: codeOf(patternsFor(shop), String(raw)),
    url: String(raw),
  };
}

/** The recognised links among a gallery's `urls`, in their own order.
 *
 * @param urls - The gallery's raw link URLs.
 * @returns The recognised shop links, deduplicated in their own order
 */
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
 * An uploaded icon lives under the plugin's `assets` directory and a built-in
 * under `assets/shops/`. `base` is the plugin's asset root, known once the half
 * has started; before that the answer is "" and callers draw no image rather than
 * a broken one.
 *
 * @param shop - Shop whose icon is resolved
 * @param base - Plugin asset root; defaults to the running plugin's root
 * @returns The icon URL, or "" when there is none to draw
 */
export function shopIconUrl(shop: Shop, base = assetBase): string {
  const icon = shop.icon || "";
  const path = assetPathOf(icon);
  if (path) return assetUrl(path, base);

  const key = builtinKeyOf(icon);
  if (!key || !base) return "";
  return base + "assets/shops/favicon-" + key + ".ico";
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
  /** Uppercase first character of the shop's name. */
  letter: string;
  /** Background colour derived from the shop's name. */
  color: string;
}

/** Derives the initial-letter fallback icon for a shop.
 *
 * @param shop - The shop whose fallback icon is derived.
 * @returns The letter and colour, or null when the shop has an icon or no name
 */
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
 *
 * @param props - The component props, carrying the shop and optional alt text.
 * @returns The shop icon element, or null when neither icon nor letter is available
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
 * needs to find the work there. The name lives in the tooltip.
 *
 * @param props - The component props, carrying the recognised shop links.
 * @returns The badges element
 */
export function ShopBadges(props: { links: ShopLink[] }) {
  return (
    <span className="manga-tools-shop-badges">
      {props.links.map((link) => (
        <Badge key={link.url} variant="secondary" className="tag-item tag-link">
          <Tip label={link.shop.name}>
            <a
              className="manga-tools-shop-badge"
              href={link.url}
              target="_blank"
              rel="noreferrer"
            >
              <ShopIcon shop={link.shop} alt={link.shop.name} />
              {link.code ? (
                <span className="manga-tools-shop-code">{link.code}</span>
              ) : null}
            </a>
          </Tip>
        </Badge>
      ))}
    </span>
  );
}
