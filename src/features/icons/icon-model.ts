/**
 * The plugin's icons as data: five slots for the mark, the two original-text
 * states and the two censorship states. Every other icon is a control whose
 * button fixes its meaning and stays in the code.
 *
 * A value is `""` (draw nothing, and the mark may not be empty), an uploaded SVG
 * stored under `assets/icons/` as `asset:icons/...` (drawn as a mask in the
 * surrounding colour), or a Font Awesome name Stash ships, in any spelling
 * parseChoice accepts. Absent reads as the default, so a library that never
 * opened the settings draws what it always drew. `""` is a deliberate choice and
 * survives a restart.
 *
 * @packageDocumentation
 */
import {
  ASSET_PREFIX,
  assetPathUnder,
  assetUrl,
  isAssetPath,
} from "@/core/assets";
import { settingDefault } from "@/core/settings/registry";

/** Folder under `assets/` holding uploaded field icons. */
const ICON_ASSET_FOLDER = "icons";

/** The five slots, in the order the dialog lists them. */
export const ICON_SLOTS = [
  "mark",
  "raw",
  "cooked",
  "censored",
  "uncensored",
] as const;

/** One of the five configurable icon slots. */
export type IconSlot = (typeof ICON_SLOTS)[number];

/** One value per slot; `""` means "draw nothing". */
export type IconChoices = { [slot in IconSlot]: string };

/**
 * What a library that never touched the setting gets.
 *
 * The mark is the letter `M` — the plugin's own name, and a shape that survives
 * any size. The original-text pair is `A` and `A` with a character from another
 * script: the text as written, and the text with a translation. Censorship is the
 * mosaic and the same tile without it: a checkered square, and an empty one.
 *
 * Written the way the Font Awesome site lists them — `chess-board`, not
 * `faChessBoard` — because that is the spelling a reader copies; the lookup
 * accepts either.
 */
export const DEFAULT_ICONS: IconChoices = {
  ...(settingDefault("icons") as IconChoices),
};

/** The recommended names the editor offers per slot, the default first. */
export const ICON_SUGGESTIONS: { [slot in IconSlot]: string[] } = {
  mark: ["m", "torii-gate", "book-open"],
  raw: ["font", "house", "crow"],
  cooked: ["language", "earth-asia", "drumstick-bite"],
  censored: ["chess-board", "mask", "chess-knight"],
  uncensored: ["regular:square", "face-smile", "chess-pawn"],
};

/**
 * Reads the icons path of an `asset:` icon.
 *
 * @param value - Stored icon slot value
 * @returns The path under `icons/`, or null for any other value
 */
export function iconAssetPathOf(value: string): string | null {
  return assetPathUnder(value, ICON_ASSET_FOLDER);
}

/**
 * Whether an assets path names an uploaded field icon.
 *
 * @param path - Relative path under `assets/`
 * @returns True when the path is safe and under `icons/`
 */
export function isIconAssetPath(path: string): boolean {
  return path.startsWith(ICON_ASSET_FOLDER + "/") && isAssetPath(path);
}

/**
 * Whether a slot's value is an uploaded SVG rather than a Font Awesome name.
 *
 * @param value - Stored icon slot value
 * @returns Whether the value is an uploaded asset icon.
 */
export function isUpload(value: string): boolean {
  return iconAssetPathOf(value) !== null;
}

/**
 * Resolves the CSS mask URL for an uploaded icon.
 *
 * @param value - Stored icon slot value
 * @param base - Plugin asset root, or "" when it is not known yet
 * @returns The URL for the mask, or "" when the value is not an upload
 */
export function iconMaskUrl(value: string, base: string): string {
  const path = iconAssetPathOf(value);
  return path ? assetUrl(path, base) : "";
}

/**
 * The name Font Awesome exports an icon under, from either spelling.
 *
 * The site lists `chess-board`; the library exports `faChessBoard`. Both are
 * accepted, and so is either with the `fa` prefix — what is stored is whatever the
 * reader typed, and the lookup normalises it here. Dashes become capitals, a
 * leading `fa` is dropped and put back, and the first letter is capitalised, which
 * is the whole of the difference between the two spellings.
 *
 * @param raw - Font Awesome name in either spelling
 * @returns The Font Awesome export name, or "" when the input names no icon.
 */
export function exportName(raw: string): string {
  let text = String(raw || "").trim();
  if (!text) return "";

  text = text.replace(/-([a-z0-9])/gi, (_whole, letter: string) =>
    letter.toUpperCase()
  );
  text = text.replace(/^fa(?=[A-Z])/, "");
  text = text.replace(/^fa$/i, "");
  if (!text) return "";

  return "fa" + text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A Font Awesome name and its style (`solid` by default; a `solid:` or `regular:`
 * prefix picks the style explicitly), or null for anything else. Brands are not
 * accepted: the plugin draws marks, not logos.
 *
 * @param value - Stored icon slot value
 * @returns The parsed style and name, or null for an upload, a brand or an empty name.
 */
export function parseChoice(value: string): {
  /** Font Awesome style the name is drawn from */
  style: "solid" | "regular";
  /** Font Awesome export name of the icon */
  name: string;
} | null {
  if (!value || value.startsWith("data:") || value.startsWith(ASSET_PREFIX)) {
    return null;
  }

  if (value.startsWith("regular:")) {
    const name = exportName(value.slice("regular:".length));
    return name ? { style: "regular", name } : null;
  }
  if (value.startsWith("solid:")) {
    const name = exportName(value.slice("solid:".length));
    return name ? { style: "solid", name } : null;
  }
  const name = exportName(value);
  return name ? { style: "solid", name } : null;
}

/**
 * The list, out of the one JSON string the settings store it as.
 *
 * Absent or unreadable reads as the defaults — the same reading every other
 * setting gives a value this build does not know. A slot the string does not
 * mention keeps its default too; only a written `""` means "nothing".
 *
 * @param raw - Stored settings value, expected to be a JSON string
 * @returns The icon choices, with defaults for absent or unreadable slots.
 */
export function iconsFromJson(raw: unknown): IconChoices {
  const icons: IconChoices = { ...DEFAULT_ICONS };
  if (typeof raw !== "string" || raw.trim() === "") return icons;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return icons;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return icons;
  }

  const record = parsed as { [key: string]: unknown };
  for (const slot of ICON_SLOTS) {
    const value = record[slot];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    icons[slot] = trimmed.startsWith("data:") ? DEFAULT_ICONS[slot] : trimmed;
  }
  return icons;
}

/**
 * The settings value: every slot written, so `""` survives the round trip.
 *
 * @param icons - Icon value per slot
 * @returns The JSON string storing every slot.
 */
export function iconsToJson(icons: IconChoices): string {
  const out: { [key: string]: string } = {};
  for (const slot of ICON_SLOTS) out[slot] = icons[slot] || "";
  return JSON.stringify(out);
}
