/**
 * The five icons the settings page lets a reader choose, drawn.
 *
 * **One renderer for two kinds of picture.** A slot holds either a Font Awesome
 * name or an uploaded SVG, and every surface draws it the same way: a 1em box
 * that takes the surrounding colour, with a font glyph or a mask inside it. The
 * mask is how the uploaded file is coloured — the file supplies the shape and
 * `background-color` supplies the colour, which is also what makes an SVG safe to
 * accept: a mask is an image, and an image cannot run script.
 *
 * The current values live in `settings.icons`, refreshed with the rest of the settings,
 * so a change made in the dialog reaches every surface on the next redraw.
 */
import { React } from "@/ui/react";
import { settings } from "@/core/settings";
import { Icon, hasIcon, regularGlyph, solidGlyph } from "@/native/stash";
import {
  DEFAULT_ICONS,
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

/** The Font Awesome definition for a stored value, or null when there is none. */
export function iconDefinition(value: string): unknown {
  const choice = parseChoice(value);
  if (!choice) return null;

  return choice.style === "regular"
    ? regularGlyph(choice.name)
    : solidGlyph(choice.name);
}

function slotClassName(className?: string): string {
  return "manga-tools-slot-icon" + (className ? " " + className : "");
}

function SlotBox(props: { className: string; children: React.ReactNode }) {
  return (
    <span className={props.className} aria-hidden="true">
      {props.children}
    </span>
  );
}

function IconGlyph(props: { icon: unknown; className: string }) {
  if (!hasIcon() || !props.icon) return null;

  return (
    <SlotBox className={props.className}>
      <Icon icon={props.icon} />
    </SlotBox>
  );
}

/**
 * One value drawn, in a 1em box — or nothing at all when the value is empty.
 *
 * Takes the value rather than a slot, so the editor's preview can draw the draft
 * it is showing without touching what is in force.
 */
export function IconView(props: { value: string; className?: string }) {
  const value = props.value;
  if (!value) return null;

  const className = slotClassName(props.className);
  if (isUpload(value)) {
    return (
      <SlotBox className={className}>
        <svg
          className="svg-inline--fa fa-icon is-mask"
          aria-hidden="true"
          focusable="false"
          role="img"
          xmlns="http://www.w3.org/2000/svg"
          style={
            { "--manga-tools-icon": `url("${value}")` } as React.CSSProperties
          }
        />
      </SlotBox>
    );
  }

  return <IconGlyph icon={iconDefinition(value)} className={className} />;
}

/**
 * One slot's icon as it is in force — or nothing at all when the slot is empty.
 *
 * Nothing rather than a placeholder: an empty slot is a choice the reader made,
 * and the call sites are laid out so that a missing icon costs a gap, not a
 * layout.
 */
export function SlotIcon(props: { slot: IconSlot; className?: string }) {
  const value = settings.icons[props.slot];
  const upload = isUpload(value);
  const definition = iconDefinition(value);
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
  if (isUpload(shown)) {
    return <IconView value={shown} className={props.className} />;
  }

  return (
    <IconGlyph
      icon={broken ? iconDefinition(shown) : definition}
      className={slotClassName(props.className)}
    />
  );
}

/**
 * The mark — the one that makes a gallery manga.
 *
 * The class is kept for the stylesheet and the tests: it says which slot this is
 * on the surfaces that draw more than one icon.
 */
export function MangaIcon() {
  return <SlotIcon slot="mark" className="manga-tools-manga-icon" />;
}

/** The two states of the original text: as written, and translated. */
export function SteakIcon(props: { raw: boolean }) {
  return (
    <SlotIcon
      slot={props.raw ? "raw" : "cooked"}
      className={props.raw ? "manga-tools-raw-icon" : "manga-tools-cooked-icon"}
    />
  );
}
