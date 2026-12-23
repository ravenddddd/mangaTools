/**
 * DOM helpers for the dialog's cards and tag row.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import {
  TAG_SELECTOR,
  isTagOf,
  tagPosition,
  taggedField,
  writeTagLabels,
} from "./filter-ui";
import { DIALOG_FIELDS, fieldType } from "./dialog-fields";

const PluginApi = requirePluginApi();

/** Marks the tags this plugin draws itself, so it never mistakes them for Stash's */
const OWN_TAG_MARK = "data-manga-tools-own-tag";

/** Class of the box the dialog's card is drawn in, inside Stash's editor area */
const DIALOG_HOST_CLASS = "manga-tools-dialog-host";

/** Class of the host for our mark beside each plugin card's title */
const DIALOG_MARK_HOST_CLASS = "manga-tools-dialog-mark-host";

/** The card types this component portals into */
const CARD_TYPES = new Set(DIALOG_FIELDS.map(fieldType));

/**
 * The tags in the dialog's row, other than the pills inside a card.
 *
 * The pills a card draws beside its own editor are skipped: they are inside
 * `.criterion-list`, hidden by CSS, and are Stash's record of what the criterion
 * holds rather than part of the row that reports the filter. So are the tags
 * this plugin draws: they must stay visible when Stash's step aside, and in an
 * English UI they look enough like Stash's to be mistaken for them.
 *
 * @param dialog - The edit-filter dialog element
 * @returns The row's tags, excluding card pills and this plugin's own tags
 */
export function dialogRowTags(dialog: Element): HTMLElement[] {
  const all = dialog.querySelectorAll(TAG_SELECTOR);
  const ours: HTMLElement[] = [];

  for (let i = 0; i < all.length; i++) {
    if (all[i].closest(".criterion-list")) continue;
    if (all[i].hasAttribute(OWN_TAG_MARK)) continue;
    ours.push(all[i] as HTMLElement);
  }

  return ours;
}

/** The tags in the dialog's row that belong to one field */
function dialogFieldTags(
  name: string,
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): HTMLElement[] {
  if (!dialog) return [];
  return dialogRowTags(dialog).filter((tag) => isTagOf(name, tag));
}

/** Cards this plugin draws, in DOM order. */
function dialogCards(dialog: Element): Array<{ card: Element; type: string }> {
  const cards = dialog.querySelectorAll(".criterion-list [data-type]");
  const out: Array<{ card: Element; type: string }> = [];
  for (let i = 0; i < cards.length; i++) {
    const type = cards[i].getAttribute("data-type");
    if (type && CARD_TYPES.has(type)) out.push({ card: cards[i], type });
  }
  return out;
}

/** Finds or creates a host node of one class, optionally as first child */
function hostIn(
  parent: Element,
  tag: "div" | "span",
  className: string,
  prepend: boolean
): Element {
  let host = parent.querySelector("." + className);
  if (!host) {
    host = document.createElement(tag);
    host.className = className;
    if (prepend) parent.insertBefore(host, parent.firstChild);
    else parent.appendChild(host);
  }
  return host;
}

/**
 * Mount points for open card bodies and card-title marks, by card type.
 *
 * @param dialog - The edit-filter dialog element
 * @returns The host and mark mount points keyed by card type
 */
export function dialogMounts(dialog: Element): {
  /**
   * Open card body mount points, by card type
   * @returns The mount point for the card type
   */
  hosts: { [type: string]: Element };
  /**
   * Card title mark mount points, by card type
   * @returns The mount point for the card type
   */
  marks: { [type: string]: Element };
} {
  const hosts: { [type: string]: Element } = {};
  const marks: { [type: string]: Element } = {};

  for (const { card, type } of dialogCards(dialog)) {
    const box = card.querySelector(".criterion-editor");
    if (box) hosts[type] = hostIn(box, "div", DIALOG_HOST_CLASS, true);
    const header = card.querySelector(".filter-item-header .mr-auto");
    if (header)
      marks[type] = hostIn(header, "span", DIALOG_MARK_HOST_CLASS, false);
  }

  return { hosts, marks };
}

/** Our own row, held so the same node is reused and can be taken away again */
let dialogTagsFallback: HTMLElement | null = null;

/**
 * The row Stash draws for the criteria it knows about, or null if there is none.
 *
 * Deliberately find-only: dialogTagsRow needs to know whether Stash's row is
 * there, and making one as a side effect of asking is how the plugin would end up
 * with a row it does not need.
 *
 * Our own row is skipped by reference — it carries the same classes, so nothing
 * else would tell the two apart, and taking it for Stash's is what would have
 * this module remove the very row it is about to draw into.
 */
function stashDialogTagsRow(
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): Element | null {
  if (!dialog) return null;
  const content = dialog.querySelector(".dialog-content");
  if (!content) return null;

  const rows = content.querySelectorAll(".filter-tags");
  for (let i = 0; i < rows.length; i++) {
    if (rows[i] === dialogTagsFallback) continue;
    if (!rows[i].closest(".criterion-list")) return rows[i];
  }

  return null;
}

/**
 * Where the dialog's tags go: Stash's row when it has one, and one of our own
 * when it does not.
 *
 * That row is inside `.dialog-content` and outside `.criterion-list`, which is
 * the point — it is not inside a card, so closing the card cannot take a tag away
 * with it.
 *
 * Stash renders its row only while the dialog holds at least one criterion, and
 * a dialog whose filter is empty has none: a value picked in that state would
 * then have nowhere to be shown, which is the case this exists for.
 *
 * @param dialog - The edit-filter dialog element
 * @returns Stash's tag row, the plugin's fallback row, or null without a dialog
 */
export function dialogTagsRow(
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): Element | null {
  const stash = stashDialogTagsRow(dialog);
  if (stash) {
    dropFallbackRow();
    return stash;
  }

  const content = dialog?.querySelector(".dialog-content");
  if (!content) {
    dropFallbackRow();
    return null;
  }

  if (!dialogTagsFallback) {
    dialogTagsFallback = document.createElement("div");
    // The classes Stash's own tag row carries — not the pill row's
    // (`d-flex justify-content-center mb-2`), which is a different element
    // inside a card and would space this one differently.
    dialogTagsFallback.className = "wrap-tags filter-tags";
  }

  if (dialogTagsFallback.parentNode !== content) {
    content.appendChild(dialogTagsFallback);
  }

  return dialogTagsFallback;
}

/** Takes our row away again once Stash is drawing one of its own */
export function dropFallbackRow(): void {
  if (dialogTagsFallback?.parentNode) {
    dialogTagsFallback.parentNode.removeChild(dialogTagsFallback);
  }
}

/**
 * Words one field's tags in the dialog's row from the card.
 *
 * This is the one place the plugin writes to the dialog's row rather than the
 * list's, and the reason is that the two rows mean different things. The list's
 * row reports the filter the list is *applied* to. The dialog's reports the
 * dialog's *working copy* — which is why Stash's own criteria update it the
 * moment they are edited, several clicks before Apply. Our fields' working
 * copies live in the cards rather than in Stash's copy, so this has to say for
 * them what Stash says for its own criteria.
 *
 * Stash's tags are the ones written into, one label per tag, because a tag is
 * already a working, clickable piece of Stash's own UI and re-wording it is all
 * that is wrong with it. A tag is hidden only when the card has nothing to say
 * in its place — an emptied card, or fewer conditions than the dialog's copy
 * holds — and never for any other reason, so nothing here alternates from one
 * render to the next.
 *
 * Hidden rather than removed: it is Stash's element, React is entitled to
 * re-render it, and one it still owns is one it will not miss.
 *
 * @param name - Name the surfaces know the field by
 * @param labels - One label per tag, or null to hide the tag
 * @param tags - The field's tags in the row, found from the dialog by default
 */
export function manageDialogFieldTags(
  name: string,
  labels: (string | null)[],
  tags: HTMLElement[] = dialogFieldTags(name)
): void {
  const visibleTags: HTMLElement[] = [];
  const visibleLabels: string[] = [];
  for (let i = 0; i < tags.length; i++) {
    const label = i < labels.length ? labels[i] : null;
    const display = label != null ? "" : "none";
    if (tags[i].style.display !== display) tags[i].style.display = display;
    if (label != null) {
      visibleTags.push(tags[i]);
      visibleLabels.push(label);
    }
  }
  writeTagLabels(visibleTags, visibleLabels, taggedField(name).mark);
}

/**
 * The field and condition a tag's ✗ belongs to, or null for anything else.
 *
 * Stash's ✗ takes that condition out of the dialog's working copy. Each card's
 * state is what Apply merges, and it would otherwise go on showing a value the
 * dialog has dropped, so a click on one of our tags has to update the card too.
 *
 * Only the ✗: the tag's label is Stash's way into the card, and clicking it
 * changes nothing.
 *
 * @param target - The clicked element to inspect
 * @returns The tag's field and position, or null when it is not a remove button
 */
export function tagRemoveTarget(target: Element | null): {
  /** Name the surfaces know the tag's field by */
  name: string;
  /** Place of the tag among that field's tags */
  index: number;
} | null {
  if (!target || typeof target.closest !== "function") return null;
  if (!target.closest(".edit-filter-dialog")) return null;

  const button = target.closest(TAG_SELECTOR + " button");
  if (!button) return null;
  const tag = button.closest(TAG_SELECTOR);
  if (!tag || tag.closest(".criterion-list")) return null;
  if (tag.hasAttribute(OWN_TAG_MARK)) return null;

  const position = tagPosition(tag, dialogFieldTags);
  return position ? { name: position.name, index: position.index } : null;
}

/**
 * Was the ✗ of one of our tags in the dialog's row what was clicked?
 *
 * @param target - The clicked element to inspect
 * @returns True when the click was on a tag's remove button
 */
export function clickedTagRemove(target: Element | null): boolean {
  return tagRemoveTarget(target) !== null;
}

/**
 * A tag this plugin draws itself, for a value Stash has no tag to show.
 *
 * The same markup as Stash's own down to the ✗ — a `tag-item` Bootstrap Badge
 * with a `btn-secondary` button — so one drawn here is indistinguishable from
 * one of Stash's. That is not only for looks: it is why the dialog's row does
 * not jump when a card edit turns Stash's tag into ours.
 *
 * It is not clickable, unlike Stash's. There is nowhere for it to go: it only
 * appears while the dialog is open, with the card right beside it.
 *
 * @param props - The tag's label and its remove callback
 * @returns The tag element
 */
export function EmptyTag(props: { label: string; onRemove: () => void }) {
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;
  const Bootstrap = PluginApi.libraries.Bootstrap;

  // Deliberately no row around this. It joins Stash's own row, and a wrapper
  // would nest a second flex row inside it, whose margin would inflate the height
  // of the row Stash drew — which stretches the native badges sitting in it and
  // makes them look bigger. Only the fallback row, made above, is a row.
  return (
    <Bootstrap.Badge
      variant="secondary"
      className="tag-item"
      // So that dialogFieldTags never mistakes this for one of Stash's
      data-manga-tools-own-tag=""
    >
      {props.label}
      {/* `variant` alone: adding the class names as well is how this came out
          as `btn btn-secondary btn btn-secondary`. */}
      <Bootstrap.Button variant="secondary" onClick={props.onRemove}>
        <Icon icon={Solid.faXmark || Solid.faTimes} />
      </Bootstrap.Button>
    </Bootstrap.Badge>
  );
}

/**
 * What of the dialog's DOM this component draws into, as one comparable value.
 *
 * Several things, each of which has to be noticed separately: the dialog
 * appearing or disappearing, which card editor boxes are open, whether each
 * plugin card header still holds our mark host, and the tag row coming and
 * going — the last of which changes on its own, since Stash renders that row
 * only while the dialog's copy holds a criterion. Any change means there is
 * something to draw or something to take away.
 *
 * The dialog is asked first because the others cannot exist without it, which
 * keeps the common case — no dialog open — to a single query on every mutation.
 *
 * @returns A string that changes whenever there is something to draw or take away
 */
export function dialogDomState(): string {
  const dialog = document.querySelector(".edit-filter-dialog");
  if (!dialog) return "";

  const open: string[] = [];
  const marks: string[] = [];
  for (const { card, type } of dialogCards(dialog)) {
    const box = card.querySelector(".criterion-editor");
    if (box) {
      open.push(
        type +
          (box.firstElementChild?.classList.contains(DIALOG_HOST_CLASS)
            ? "+"
            : "")
      );
    }
    const header = card.querySelector(".filter-item-header .mr-auto");
    if (header) {
      marks.push(
        type + (header.querySelector("." + DIALOG_MARK_HOST_CLASS) ? "+" : "")
      );
    }
  }
  return (
    "dialog|" +
    open.join(",") +
    "|marks:" +
    marks.join(",") +
    (stashDialogTagsRow(dialog) ? "|tags" : "") +
    (dialogTagsFallback?.parentNode ? "|fallback" : "")
  );
}
