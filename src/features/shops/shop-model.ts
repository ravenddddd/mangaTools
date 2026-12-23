/**
 * The shop list as data: its shape, the presets it starts as, and the rules that
 * read it.
 *
 * Split from `shops.tsx` for one reason — **this half knows nothing about the
 * plugin.** `store.ts` parses the settings before any UI module has loaded, and a
 * model that imported `assetBase` from `store.ts` would be a cycle: core would ask
 * this module for a default while this module was still waiting for core. Here
 * there is no import at all, so the settings reader can use it directly and the
 * React side (icons, badges, matching against `settings.shops`) stays in shops.tsx.
 *
 * **A shop has no id.** Its name is what it is called and how it is told apart:
 * two entries may not share a name, nor a domain, and that pair of rules is all
 * the identity the list needs. The editor's greyed-out built-ins ask the same two
 * questions (`nameTaken`, `domainOwner`), so "already added" is a consequence of
 * the rules rather than a third kind of state.
 *
 * @packageDocumentation
 */

/** One shop, as the settings store it. */
export interface Shop {
  /** The shop's own name — its identity in the list, and the badge's hover text. */
  name: string;
  /**
   * How to draw it, as one string:
   *   - `builtin:<key>` — one of the icons shipped in `assets/shops/`;
   *   - `asset:<path>` — an image uploaded through the Python backend, stored
   *     under the plugin's `assets` directory;
   *   - `""` — no icon: the badge shows the code alone.
   */
  icon: string;
  /**
   * Registered domains a link has to be on, or under. At least one; no domain may
   * appear under two shops in the list.
   */
  domains: string[];
  /**
   * Product-code patterns, tried top to bottom; capture group 1 is the code. May be
   * empty — a shop that is recognised but whose links carry no code.
   */
  regexes: string[];
}

/** One of the icons the plugin ships with, for `icon`: "builtin:<key>". */
export const BUILTIN_ICONS = ["dlsite", "fanza", "toranoana", "melonbooks"];

/** Prefix of an icon stored under the plugin's `assets` directory. */
export const ASSET_PREFIX = "asset:";

/** Folder under `assets/` holding uploaded shop icons. */
export const SHOP_ASSET_PREFIX = "shops/";

/**
 * Whether a path is a safe relative path under `assets/`.
 *
 * Each segment starts with a letter or digit and holds only letters, digits,
 * dots, underscores and hyphens: the value comes from settings, and it is
 * joined onto the plugin's asset URL.
 *
 * @param path - Relative path to check
 * @returns True when every segment is safe
 */
export function isAssetPath(path: string): boolean {
  if (!path) return false;
  return path
    .split("/")
    .every((segment) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment));
}

/**
 * Reads the assets path of an `asset:` icon.
 *
 * @param icon - Stored icon value
 * @returns The path, or null for any other value
 */
export function assetPathOf(icon: string): string | null {
  if (!icon.startsWith(ASSET_PREFIX)) return null;
  const path = icon.slice(ASSET_PREFIX.length);
  return isAssetPath(path) ? path : null;
}

/**
 * Whether an assets path names an uploaded shop icon.
 *
 * @param path - Relative path under `assets/`
 * @returns True when the path is safe and under `shops/`
 */
export function isShopAssetPath(path: string): boolean {
  return path.startsWith(SHOP_ASSET_PREFIX) && isAssetPath(path);
}

/**
 * Reads the shop-icon path of an `asset:` icon.
 *
 * @param icon - Stored icon value
 * @returns The path under `shops/`, or null for any other value
 */
export function shopAssetPathOf(icon: string): string | null {
  if (!icon.startsWith(ASSET_PREFIX)) return null;
  const path = icon.slice(ASSET_PREFIX.length);
  return isShopAssetPath(path) ? path : null;
}

/**
 * Reads the built-in icon key of a `builtin:` value.
 *
 * @param icon - Stored icon value
 * @returns The known key, or null when it is not a built-in icon
 */
export function builtinKeyOf(icon: string): string | null {
  const prefix = "builtin:";
  if (!icon.startsWith(prefix)) return null;
  const key = icon.slice(prefix.length);
  return BUILTIN_ICONS.includes(key) ? key : null;
}

/**
 * Normalizes a stored icon value to one this build can draw.
 *
 * @param raw - Value from the settings JSON
 * @returns The icon value, or "" when it is missing or unsupported
 */
export function validIcon(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const icon = raw.trim();
  if (builtinKeyOf(icon) !== null) return icon;
  return assetPathOf(icon) ? icon : "";
}

/**
 * The presets the list starts as, and that "add a built-in shop" copies back.
 *
 * A preset with an edited name or domains no longer matches its built-in — that is
 * the point: identity is the content, so renaming DLsite to something else frees
 * the DLsite preset to be added again, and a rename that keeps the domain does not
 * (the domain is still taken).
 */
export const BUILTIN_SHOPS: Shop[] = [
  {
    name: "DLsite",
    icon: "builtin:dlsite",
    domains: ["dlsite.com"],
    // /books/work/=/product_id/BJ03044888.html, and the older product_id=RJ…
    regexes: ["product_id[=/]([A-Za-z]{2}\\d+)"],
  },
  {
    name: "FANZA",
    icon: "builtin:fanza",
    // The doujin pages live on dmm.co.jp, not on a fanza host.
    domains: ["dmm.co.jp"],
    // /dc/doujin/-/detail/=/cid=d_790745/ — the book shape,
    // /product/6300672/b915awnmg04612/ — and the software and game pages,
    // dlsoft.dmm.co.jp/detail/hobe_0407/. The third pattern is written to
    // skip the `=/` spelling: after `/detail/` a `=` is not part of an id,
    // so the older `cid=` shapes still go through the first.
    regexes: [
      "[?&/]cid=([A-Za-z0-9_]+)",
      "/product/\\d+/([A-Za-z0-9]+)",
      "/detail/([A-Za-z0-9_]+)",
    ],
  },
  {
    name: "Toranoana",
    icon: "builtin:toranoana",
    domains: ["toranoana.jp"],
    // /tora_r/ec/item/040030474993/
    regexes: ["/ec/item/(\\d+)"],
  },
  {
    name: "Melonbooks",
    icon: "builtin:melonbooks",
    domains: ["melonbooks.co.jp"],
    // /detail/detail.php?product_id=2500562
    regexes: ["[?&]product_id=(\\d+)"],
  },
];

/**
 * A fresh copy of the presets — the list may be edited, the presets may not.
 *
 * @returns Deep copies of the built-in shops
 */
export function builtinShops(): Shop[] {
  return BUILTIN_SHOPS.map((shop) => ({
    name: shop.name,
    icon: shop.icon,
    domains: shop.domains.slice(),
    regexes: shop.regexes.slice(),
  }));
}

/**
 * A domain as this module compares them: lower case, no scheme, no path, no
 * port, no user, no `www.`, no trailing dot.
 *
 * Every spelling of the same host has to collapse to one string, or the editor's
 * duplicate check would let `DLsite.com` and `dlsite.com` both in and the matcher
 * would then have to pick one. `www.` goes because `www.dlsite.com` and
 * `dlsite.com` are the same shop to anyone typing them — the matcher would accept
 * both spellings anyway (`*.<domain>`), and only the duplicate check would be
 * fooled.
 *
 * @param raw - Domain string in any spelling from the settings or editor
 * @returns The normalized host
 */
export function normalizeDomain(raw: string): string {
  const typed = String(raw || "")
    .trim()
    .toLowerCase();
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(typed)) {
    return typed.startsWith("www.") ? typed.slice(4) : typed;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(typed)
    ? typed
    : "http://" + typed;
  let host = typed;
  // URL() reads the host the way a browser does, so `@` and `://` in a path
  // or query cannot change which host is meant. A host it refuses — a wildcard,
  // say — is kept as typed so the editor can say why rather than dropping it.
  try {
    host = new URL(withScheme).hostname;
  } catch {
    /* keep what was typed */
  }
  host = host.replace(/\.+$/, "");
  if (host.startsWith("www.")) host = host.slice(4);
  return host;
}

/**
 * Whether a domain is one the matcher can ever meet.
 *
 * A domain needs at least two labels and no wildcards: `*.dlsite.com` reads like
 * a pattern but every comparison here is a suffix test on a real hostname, so a
 * `*` can only ever fail. The name is normalised first, so `www.` and a trailing
 * dot are not objections.
 *
 * @param host - Normalized host to check
 * @returns True when the host has at least two labels and no wildcards
 */
export function isValidHost(host: string): boolean {
  if (!host || host.indexOf(".") === -1) return false;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
    host
  );
}

/**
 * Whether a raw domain normalizes to a valid host.
 *
 * @param raw - Domain string as typed by the reader
 * @returns True when the normalized form is a valid host
 */
export function isValidDomain(raw: string): boolean {
  return isValidHost(normalizeDomain(raw));
}

/**
 * Normalizes a shop's domain list to distinct usable hosts.
 *
 * @param domains - Raw domain strings from the editor
 * @returns Normalized valid hosts, in order
 */
export function canonicalDomains(domains: string[]): string[] {
  const out: string[] = [];
  for (const raw of domains) {
    const host = normalizeDomain(raw);
    if (host && isValidHost(host) && !out.includes(host)) out.push(host);
  }
  return out;
}

/**
 * A pattern as a regular expression, or null when it does not compile.
 *
 * Both spellings are accepted: a bare source (`product_id[=/](…)`, which is what
 * the built-ins are written as) and the JavaScript literal a reader may copy from
 * a console (`/product_id[=/](…)/`). The literal form is taken only when it is
 * unambiguous — valid flags with one retained flag, and regex syntax in its body —
 * so path patterns ending in flag-like letters stay bare sources. The `g` and `y`
 * flags are dropped — `exec` on a pattern that carries either remembers where it
 * stopped, so the same pattern would find one code and then miss the next link.
 *
 * @param source - Pattern text, as a bare source or a JavaScript literal
 * @returns The compiled expression, or null when it does not compile
 */
export function compilePattern(source: string): RegExp | null {
  const text = String(source || "").trim();
  if (!text) return null;

  const literal = /^\/([\s\S]+)\/([a-z]+)$/.exec(text);
  if (
    literal &&
    /^[dgimsuvy]+$/.test(literal[2]) &&
    /[^gy]/.test(literal[2]) &&
    /[\\[({*+?|^$]/.test(literal[1])
  ) {
    try {
      return new RegExp(literal[1], literal[2].replace(/[gy]/g, ""));
    } catch {
      /* fall through to a bare source */
    }
  }
  try {
    return new RegExp(text);
  } catch {
    return null;
  }
}

/**
 * Every pattern of one shop that compiles, in the order entered.
 *
 * @param shop - The shop whose patterns are compiled
 * @returns The compiled patterns
 */
export function patternsOf(shop: Shop): RegExp[] {
  const out: RegExp[] = [];
  for (const source of shop.regexes) {
    const pattern = compilePattern(source);
    if (pattern) out.push(pattern);
  }
  return out;
}

/**
 * The product code in a link, or "" when no pattern captures one.
 *
 * @param patterns - The shop's compiled patterns, tried in order
 * @param raw - The link to search for a code
 * @returns The first captured code, or ""
 */
export function codeOf(patterns: RegExp[], raw: string): string {
  for (const pattern of patterns) {
    const match = pattern.exec(raw);
    if (match?.[1]) return match[1];
  }
  return "";
}

/**
 * The unit of the settings value: one JSON string, parsed leniently.
 *
 * Absent, unreadable or the wrong shape reads as the four built-ins — the same
 * reading every other setting gives a value this build does not know. An **empty
 * list** is a value, not an absence: a user who removed every shop gets none back.
 * Entries that cannot be used (no name, no usable domain) are dropped rather than
 * carried, because the rest of the module assumes every entry can be matched.
 *
 * @param raw - The stored settings value
 * @returns The shops read from it, or the built-ins when it is unusable
 */
export function shopsFromJson(raw: unknown): Shop[] {
  if (typeof raw !== "string" || raw.trim() === "") return builtinShops();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return builtinShops();
  }
  if (!Array.isArray(parsed)) return builtinShops();

  const shops: Shop[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as { [key: string]: unknown };
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (!name || nameTaken(shops, name, -1)) continue;
    const domains = [
      ...new Set(
        (Array.isArray(record.domains) ? record.domains : []).map((domain) =>
          normalizeDomain(String(domain || ""))
        )
      ),
    ].filter(
      (domain) => isValidHost(domain) && !domainOwner(shops, domain, -1)
    );
    if (domains.length === 0) continue;

    shops.push({
      name,
      icon: validIcon(record.icon),
      domains,
      regexes: (Array.isArray(record.regexes) ? record.regexes : [])
        .map((source) => String(source || "").trim())
        .filter((source) => source !== ""),
    });
  }
  return shops;
}

/**
 * The settings value, from the list in force.
 *
 * @param shops - The shops to store
 * @returns The JSON string for the settings
 */
export function shopsToJson(shops: Shop[]): string {
  return JSON.stringify(
    shops.map((shop) => ({
      name: shop.name,
      icon: shop.icon,
      domains: shop.domains,
      regexes: shop.regexes,
    }))
  );
}

/**
 * The list with one item moved, dropped just before or after another.
 *
 * `from` and `target` are **the indices the drag event reports**, taken before
 * anything moves. Removing the item first shifts everything after it down by one,
 * so an insertion point past `from` has to come down with it — without that
 * correction, dropping at the bottom of a row and at the top of the row after it
 * (the same gap, drawn as the same line) landed in two different places.
 *
 * @param items - The list to reorder
 * @param from - Index of the item being moved
 * @param target - Index of the item it is dropped beside
 * @param after - True to drop it after the target, false before
 * @returns A reordered copy of the list
 * @typeParam T - Type of the items in the list
 */
export function moveItem<T>(
  items: T[],
  from: number,
  target: number,
  after: boolean
): T[] {
  if (
    from < 0 ||
    from >= items.length ||
    target < 0 ||
    target >= items.length
  ) {
    return items.slice();
  }

  let at = target + (after ? 1 : 0);
  if (from < at) at -= 1;

  const next = items.slice();
  next.splice(at, 0, next.splice(from, 1)[0]);
  return next;
}

/**
 * Whether a name is already used, ignoring case and surrounding space.
 *
 * `except` is the index doing the asking — the row being edited is not a duplicate
 * of itself. Pass -1 when asking about a shop that is not in the list yet.
 *
 * @param shops - The shops to check against
 * @param name - The name being asked about
 * @param except - Index of the row doing the asking, or -1 for a new shop
 * @returns True when another shop already uses the name
 */
export function nameTaken(
  shops: Shop[],
  name: string,
  except: number
): boolean {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return false;
  return shops.some(
    (shop, index) =>
      index !== except && shop.name.trim().toLowerCase() === wanted
  );
}

/**
 * Whether two normalised domains are equal or one is a subdomain of the other.
 *
 * @param one - First normalized domain
 * @param two - Second normalized domain
 * @returns True when the domains overlap
 */
export function domainsOverlap(one: string, two: string): boolean {
  return one === two || one.endsWith("." + two) || two.endsWith("." + one);
}

/**
 * The shop already using a domain, ignoring case and `www.`, or null.
 *
 * **Overlapping is using.** `dmm.co.jp` and `book.dmm.co.jp` are one site to the
 * matcher — a link on either matches the broader entry, and the narrower one can
 * never be reached. Left as exact equality, the editor would happily accept the
 * narrower domain and the shop would silently never match anything.
 *
 * @param shops - The shops to check against
 * @param domain - The domain being asked about
 * @param except - Index of the row doing the asking, or -1 for a new shop
 * @returns The shop already using the domain, or null
 */
export function domainOwner(
  shops: Shop[],
  domain: string,
  except: number
): Shop | null {
  const wanted = normalizeDomain(domain);
  if (!wanted) return null;

  for (let index = 0; index < shops.length; index++) {
    if (index === except) continue;

    for (const raw of shops[index].domains) {
      const owned = normalizeDomain(raw);
      if (owned && domainsOverlap(wanted, owned)) {
        return shops[index];
      }
    }
  }
  return null;
}
