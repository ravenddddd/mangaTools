/**
 * The five icons the settings page lets a reader choose, drawn.
 *
 * **One renderer for two kinds of picture.** A slot holds either a Font Awesome
 * name or a sanitized SVG uploaded as an asset, and every surface draws a single
 * `svg.fa-icon` in the surrounding colour, 1em square by default. A glyph puts
 * Font Awesome's path in it; an upload masks the file's shape onto the svg
 * itself. The mask is how the uploaded file is coloured — the file supplies the
 * shape and `background-color` supplies the colour.
 *
 * The current values live in `settings.icons`, refreshed with the rest of the settings,
 * so a change made in the dialog reaches every surface on the next redraw.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { assetBase } from "@/core/store";
import { settings } from "@/core/settings";
import { Icon, cx, regularGlyph, solidGlyph } from "@/native/stash";
import {
  DEFAULT_ICONS,
  iconMaskUrl,
  isUpload,
  parseChoice,
  type IconSlot,
} from "./icon-model";

/** Names already reported, so a page of galleries does not print a page of logs. */
const missingNames = new Set<string>();

function noteMissingName(name: string): void {
  if (missingNames.has(name)) return;
  missingNames.add(name);
  console.error(
    "[mangaTools] this Stash's FontAwesome has no " +
      name +
      ", so that icon is drawn as nothing. Check the name on the settings page's " +
      "icons dialog."
  );
}

/**
 * The Font Awesome definition for a stored value, or null when there is none.
 *
 * @param value - The stored slot value
 * @returns The Font Awesome definition, or null when the value names none.
 */
export function iconDefinition(value: string): unknown {
  const choice = parseChoice(value);
  if (!choice) return null;

  return choice.style === "regular"
    ? regularGlyph(choice.name)
    : solidGlyph(choice.name);
}

function slotClassName(className?: string): string {
  return cx("manga-tools-slot-icon", className);
}

/**
 * One value drawn, in a 1em box — or nothing at all when the value is empty.
 *
 * Takes the value rather than a slot, so the editor's preview can draw the draft
 * it is showing without touching what is in force.
 *
 * @param props - The component props
 * @returns The rendered icon, or null when the value is empty or unknown.
 */
export function IconView(props: { value: string; className?: string }) {
  const value = props.value;
  if (!value) return null;

  const className = slotClassName(props.className);
  const src = iconMaskUrl(value, assetBase);
  if (src) {
    return (
      <svg
        className={cx("svg-inline--fa fa-icon is-mask", className)}
        aria-hidden="true"
        focusable="false"
        role="img"
        xmlns="http://www.w3.org/2000/svg"
        style={{ "--manga-tools-icon": `url("${src}")` } as React.CSSProperties}
      />
    );
  }

  const definition = iconDefinition(value);
  if (!definition) return null;

  return <Icon icon={definition} className={className} />;
}

/**
 * One slot's icon as it is in force — or nothing at all when the slot is empty.
 *
 * Nothing rather than a placeholder: an empty slot is a choice the reader made,
 * and the call sites are laid out so that a missing icon costs a gap, not a
 * layout.
 *
 * @param props - The component props
 * @returns The rendered icon, or null when the slot is empty.
 */
export function SlotIcon(props: { slot: IconSlot; className?: string }) {
  const value = settings.icons[props.slot];
  const upload = isUpload(value);
  const definition = upload ? null : iconDefinition(value);
  // A name this Stash does not have falls back to the slot's default rather than
  // disappearing: the editor refuses such a name, so a stored one came from a
  // hand-edited config, and the default is what that slot is supposed to look
  // like. `""` is not that case — it is the reader's own choice to draw nothing.
  const broken = !!value && !upload && !definition;
  if (broken) {
    noteMissingName(parseChoice(value)?.name || value);
  }
  const shown = broken ? DEFAULT_ICONS[props.slot] : value;
  if (!shown) return null;
  return <IconView value={shown} className={props.className} />;
}

/**
 * The mark — the one that makes a gallery manga.
 *
 * The class is kept for the stylesheet and the tests: it says which slot this is
 * on the surfaces that draw more than one icon.
 *
 * @param props - The component props
 * @returns The manga mark icon element.
 */
export function MangaIcon(props: { className?: string } = {}) {
  return (
    <SlotIcon
      slot="mark"
      className={cx("manga-tools-manga-icon", props.className)}
    />
  );
}

/**
 * The two states of the original text: as written, and translated.
 *
 * @param props - The component props
 * @returns The raw or translated mark icon element.
 */
export function SteakIcon(props: { raw: boolean }) {
  return (
    <SlotIcon
      slot={props.raw ? "raw" : "cooked"}
      className={props.raw ? "manga-tools-raw-icon" : "manga-tools-cooked-icon"}
    />
  );
}
