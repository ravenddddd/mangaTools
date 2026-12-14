/**
 * The lightbox's own furniture, for a gallery this plugin is reading: the header, its
 * two menus, and nothing else of Stash's.
 *
 * **Why the reader draws its own.** Borrowing Stash's lightbox meant borrowing its
 * opinions with it — a chapter number that counts in path order, a counter that counts
 * the page Stash happens to have loaded, a header that names the last chapter that
 * began before this image rather than saying that this image is in none. None of those
 * are wrong; they are Stash's, and this plugin's chapters are not. So the mode draws
 * its own, and Stash's are hidden by the class on the lightbox rather than removed:
 * whatever the reader closes or reopens, React can put its own header back unchanged.
 *
 * What is left of Stash's lightbox while the mode is on is the shell: the overlay, the
 * entry points that open it, and the display the pages sit in. Everything the reader
 * reads from it is a *position* — which image is showing — and everything it shows is
 * its own.
 *
 * The menus are the same two the reader has always had, moved: the switches it used to
 * inject into Stash's options popover (they cannot stay there — that popover is inside
 * the header this hides), and a chapter menu of its own, which is where the numbering
 * and the "in no chapter" answer finally say what this plugin means by them.
 */
import { getLocale, t } from "@/i18n";
import { HIDDEN, setIcon, showWhen, text } from "./dom";
import { CLASS_SETTINGS, drawSettings } from "./settings-panel";
import type { ChromeState } from "./types";

export { drawIcon, setIcon } from "./dom";
export { CLASS_SETTINGS } from "./settings-panel";

/** This plugin's own header, and the menus inside it */
export const CLASS_CHROME = "manga-reader-chrome";
/** The chapter the reader is in, in the indicator's first span */
export const CLASS_CHAPTER = "manga-reader-chapter";
export const CLASS_COUNTER = "manga-reader-counter";
/** Stash's own class for the box the gear sits in, which is where its options sit */
export const CLASS_OPTIONS_ICON = "Lightbox-header-options-icon";
/** This plugin's own name for that same box, which it also anchors its popover to */
export const CLASS_OPTIONS_ANCHOR = "manga-reader-options-anchor";
/** The cross at the end of the header */
export const CLASS_CLOSE = "manga-reader-close";
/** The fullscreen toggle, which Stash draws between the gear and the cross */
export const CLASS_FULLSCREEN = "manga-reader-fullscreen";
/** The zoom reset, which Stash draws only while its image is zoomed */
export const CLASS_ZOOM = "manga-reader-zoom";
/** The chapter menu's wrapper, which is what goes when there are no chapters */
export const CLASS_CHAPTER_MENU = "manga-reader-chapter-menu";
export const CLASS_MENU_BUTTON = "manga-reader-menu-button";
export const CLASS_MENU_PANEL = "manga-reader-menu-panel";
export const CLASS_MENU_ITEM = "manga-reader-menu-item";
/** Each menu's panel, by class: a selector the tests' DOM stub understands too */
const CLASS_MENU_CHAPTERS = "manga-reader-menu-chapters";
const CLASS_MENU_SETTINGS = "manga-reader-menu-settings";
/** The chapter menu's heading, and the list under it — the list is what scrolls */
const CLASS_MENU_HEAD = "manga-reader-menu-head";
const CLASS_MENU_HEADING = "manga-reader-menu-heading";
const CLASS_MENU_COUNT = "manga-reader-menu-count";
const CLASS_MENU_LIST = "manga-reader-chapter-list";
/** A row in that list: the name, and the range of pages it covers */
const CLASS_CHAPTER_NAME = "manga-reader-chapter-name";
const CLASS_CHAPTER_RANGE = "manga-reader-chapter-range";
/**
 * What Stash's own header puts on each of the three buttons it has, copied from it
 * rather than approximated: the look is in these. Its chapter button is a
 * `Dropdown.Toggle`, which react-bootstrap renders as a `minimal` `dropdown-toggle
 * btn btn-primary`; its gear and its cross are the `btn btn-link`s it draws its
 * other buttons with. A class of this plugin's own would be a look of its own.
 */
const CLASS_CHAPTER_TOGGLE =
  "minimal Lightbox-header-chapter-button dropdown-toggle btn btn-primary";
const CLASS_ICON_BUTTON = "btn btn-link";

/** The two menus this header has */
type Menu = "chapters" | "settings";

/**
 * The header, once per lightbox, and then kept up to date.
 *
 * Built on demand and updated in place, because this runs inside a MutationObserver:
 * everything it writes is conditional on the value differing, or a write would be a
 * change that causes a change.
 */
export function ensureChrome(
  lightbox: Element,
  state: ChromeState
): HTMLElement {
  latest = state;

  let chrome = lightbox.querySelector("." + CLASS_CHROME) as HTMLElement | null;

  if (!chrome) {
    chrome = document.createElement("div");
    // Stash's own classes, so its own stylesheet is what this looks like: the header
    // is `Lightbox-header`, the menus are its dropdown and its popover, and the
    // buttons are its `minimal` ones. Nothing here invents a look.
    chrome.className = "Lightbox-header " + CLASS_CHROME;

    // Where Stash's own header is, so the row is in the same place on the screen: the
    // carousel above it, the footer below it. Appending would have put ours under the
    // footer, which is a header at the bottom of the lightbox.
    const stash = lightbox.querySelector(
      ".Lightbox-header:not(." + CLASS_CHROME + ")"
    );
    if (stash?.parentNode) stash.parentNode.insertBefore(chrome, stash);
    else lightbox.appendChild(chrome);

    const left = document.createElement("div");
    left.className = "Lightbox-header-left-spacer";
    // Stash's chapter menu is a `Dropdown`, which renders a `div.dropdown` holding the
    // toggle and the menu — and a `dropdown-menu` is positioned against that wrapper.
    // Without one the menu is positioned against the header, which is where it landed.
    const chapters = document.createElement("div");
    chapters.className = "dropdown " + CLASS_CHAPTER_MENU;
    chapters.appendChild(
      menuButton("chapters", CLASS_CHAPTER_TOGGLE, "faBars")
    );
    chapters.appendChild(
      panel("chapters", "dropdown-menu Lightbox-header-chapters")
    );
    left.appendChild(chapters);
    chrome.appendChild(left);

    const indicator = document.createElement("div");
    indicator.className = "Lightbox-header-indicator";
    indicator.appendChild(text(CLASS_CHAPTER));
    indicator.appendChild(text(CLASS_COUNTER, "b"));
    chrome.appendChild(indicator);

    const right = document.createElement("div");
    right.className = "Lightbox-header-right";
    const options = document.createElement("div");
    options.className = "Lightbox-header-options";
    // Stash's own box for the gear, and the one thing this header adds to it: a
    // position. Stash renders its options popover into the lightbox and places it
    // with a library, which is a library this header has not got — so the popover
    // is measured from this box instead, and the box has to be what it is measured
    // from. Without that it is measured from the page, and lands off the bottom of
    // it. See the popover rule in mangaReader.css.
    const anchor = document.createElement("div");
    anchor.className = CLASS_OPTIONS_ICON + " " + CLASS_OPTIONS_ANCHOR;
    anchor.appendChild(menuButton("settings", CLASS_ICON_BUTTON, "faCog"));
    anchor.appendChild(panel("settings", "popover"));
    options.appendChild(anchor);
    right.appendChild(options);
    // The zoom reset, drawn only while there is a zoom to reset — Stash's own
    // condition, and its own button, in the place it puts it.
    right.appendChild(zoomButton());
    // Fullscreen, if this browser has it at all — which is the condition Stash draws
    // its own under. It is asked for of the lightbox, so the pages are what fills the
    // screen, exactly as its button does.
    if (document.fullscreenEnabled) {
      right.appendChild(fullscreenButton(lightbox));
    }
    // Inside the right-hand group rather than after it, which is where Stash puts
    // its own: that group is what holds the end of the row.
    right.appendChild(closeButton());
    chrome.appendChild(right);

    // A menu is closed by anything that is not it. Stash's own options popover closes
    // this way — `rootClose` — and a menu that only closes by pressing its own button
    // again is a menu a reader ends up reading past.
    //
    // On the lightbox rather than on the document: one listener per header, taken away
    // with the lightbox it belongs to, and no chance of it outliving one.
    lightbox.addEventListener("click", onLightboxClick);
  }

  chromeNode = chrome;
  update(chrome, state);
  return chrome;
}

/** Takes the header away, with the lightbox it belonged to */
export function removeChrome(lightbox: Element): void {
  const chrome = lightbox.querySelector("." + CLASS_CHROME);
  if (chrome) chrome.remove();
  lightbox.removeEventListener("click", onLightboxClick);
  if (chrome === chromeNode) chromeNode = null;
}

/**
 * A click anywhere in the lightbox, which puts away whichever menu is open — unless
 * the click was inside the header, where the menus and their buttons are.
 */
function onLightboxClick(event: Event): void {
  if (openMenu === null) return;
  if (chromeNode?.contains(event.target as Node)) return;

  openMenu = null;
  redraw();
}

/** The state the buttons read when they are pressed, which is the last one drawn */
let latest: ChromeState | null = null;

/**
 * The header itself, so a button can redraw it.
 *
 * A menu opening is a change to what is drawn and to nothing else — no setting, no
 * page, nothing the rest of the plugin has an opinion about — so the button that
 * opens it has to say so itself. Without this the state changed and nothing redrew:
 * the buttons looked dead, because to the reader they were.
 */
let chromeNode: HTMLElement | null = null;

/** Draws the header again from the last state it was given */
function redraw(): void {
  if (chromeNode && latest) update(chromeNode, latest);
}

/** Whether the header's menus are open, and which */
let openMenu: "chapters" | "settings" | null = null;

/**
 * A pass over the whole thing: the words, the numbers, the two lists.
 *
 * Every write is guarded by a comparison — see ensureChrome. The lists are rebuilt
 * only when the chapters themselves differ, since a gallery's chapters do not change
 * while it is open.
 */
function update(chrome: HTMLElement, state: ChromeState): void {
  const chapter = chrome.querySelector("." + CLASS_CHAPTER) as HTMLElement;
  const counter = chrome.querySelector("." + CLASS_COUNTER) as HTMLElement;

  // What Stash's indicator holds: the chapter this image is in, and where the reader
  // is — in the order it is being read, which is this plugin's own numbering.
  const name = state.chapter?.title || "";
  if (chapter.textContent !== name) chapter.textContent = name;

  const count = state.number + " / " + state.total;
  if (counter.textContent !== count) counter.textContent = count;

  const chapterPanel = chrome.querySelector(
    "." + CLASS_MENU_CHAPTERS
  ) as HTMLElement;
  const settingsPanel = chrome.querySelector(
    "." + CLASS_MENU_SETTINGS
  ) as HTMLElement;
  if (!chapterPanel || !settingsPanel) return;

  for (const node of chrome.querySelectorAll("." + CLASS_MENU_BUTTON)) {
    const button = node as HTMLElement;
    const which = button.dataset.opens as Menu;
    const open = which === openMenu;
    button.setAttribute("aria-expanded", open ? "true" : "false");
    // Stash's own chapter button turns into a cross while its menu is open, and
    // the gear does not turn into anything.
    setIcon(button, iconFor(which, open));
  }

  chapterPanel.classList.toggle("show", openMenu === "chapters");
  settingsPanel.classList.toggle("show", openMenu === "settings");

  // Two things this header draws only sometimes: the zoom reset, while there is a
  // zoom to reset, and the chapter menu, while there are chapters to put in it. A
  // gallery in no chapters has nothing for that menu to be, so it has no menu and no
  // button — which is Stash's own rule, and the reason its own header is empty of
  // them on such a gallery.
  showWhen(chrome.querySelector("." + CLASS_ZOOM), state.zoomed);
  showWhen(
    chrome.querySelector("." + CLASS_CHAPTER_MENU),
    state.placed.length > 0
  );

  drawChapters(chapterPanel, state);
  drawSettings(settingsPanel, state, () => latest);

  // Then, if one of them is open, out of the edges of the window. After the drawing
  // rather than before it: what is measured is what the stylesheet did with the panel,
  // and that is only true once the panel is drawn and shown.
  if (openMenu === "chapters") fitMenu(chapterPanel);
  else if (openMenu === "settings") fitMenu(settingsPanel);
}

/** How close to the edge of the window a menu is allowed to land, in pixels */
const MENU_MARGIN = 8;

/**
 * The least room a menu is given when the window has almost none to give.
 *
 * Not a height the panel is trimmed to — it is as tall as its own content — but a floor under
 * the answer, so that a window too short for anything at all still leaves a menu with a few
 * rows and a scrollbar rather than one row.
 */
const MENU_MIN_HEIGHT = 180;

/**
 * Whether a menu would hang off the right of the lightbox, and by how much.
 *
 * The style sheet places both menus with an anchor and an edge — the chapter menu
 * under the chapter button's left, the options panel under the gear's right — and an
 * anchor is a position, not a promise: the gear is three buttons from the edge of the
 * window, and the window is as narrow as the reader made it. So what the stylesheet
 * lands outside is nudged back in, by this much.
 *
 * A pure number in, a pure number out, because the tests' DOM has no layout at all:
 * there is nothing to measure in it, so the arithmetic has to be callable on its own.
 * A shift is negative when the menu has to go left, positive when it has to go right.
 */
export function fitShift(
  left: number,
  width: number,
  viewport: number,
  margin: number
): number {
  const over = left + width + margin - viewport;
  if (over > 0) {
    // Leftwards, but never past the left margin. A menu narrower than the window can
    // always be made to fit on one side or the other, so the interesting case is the
    // one that cannot: sliding it further would only choose which end is cut off, and
    // the left end is the one with the words in it.
    return Math.max(-over, margin - left);
  }

  if (left < margin) return margin - left;
  return 0;
}

/**
 * The open menu, moved back inside the window when it hangs off an edge.
 *
 * Stash's own popover gets this from a library — react-overlays measures it and flips
 * it, slides it, or pins it to the window until it fits. That library is on the page
 * (react-bootstrap is, and the tools half renders Stash's own controls with it), but
 * this header is DOM work with no React of its own, and the pass that keeps it up to
 * date is a MutationObserver that rewrites it in place: a React tree rendered into it
 * would be fighting that pass rather than living in it. So the placement stays in the
 * stylesheet and the shifting is this — the same answer, arrived at in the half's own
 * terms.
 *
 * Measured, and only while a menu is open: the panel is one box on one screen, and
 * `getBoundingClientRect` is the only thing that knows where the stylesheet actually
 * put it. Written only when it differs, because a write here is a change the observer
 * would hear.
 */
function fitMenu(panel: HTMLElement): void {
  if (typeof panel.getBoundingClientRect !== "function") return;
  const viewport = window.innerWidth;
  if (!viewport) return;

  const rect = panel.getBoundingClientRect();
  if (!rect.width) return;

  // Where it would be with no shift of its own: the rect is where the panel *is*, and
  // the question is what the stylesheet alone would have done with it.
  const had = Number(panel.dataset.shift || 0);
  const shift = fitShift(rect.left - had, rect.width, viewport, MENU_MARGIN);
  if (shift !== had) {
    panel.dataset.shift = String(shift);
    panel.style.transform = shift === 0 ? "" : "translateX(" + shift + "px)";
  }

  // **And the same question downwards, which is a height rather than a shift.** A menu taller
  // than the room beneath it has nowhere to be moved to — turning it upwards only trades one
  // cut-off edge for the other — so it is given the room that is left and a scrollbar of its
  // own, which is what Stash's own menu does (a flat `max-height: 300px` on its dropdown).
  //
  // Measured from the panel's *own top* rather than written down, because how far down it
  // starts is Stash's header's business and not this stylesheet's. The settings panel is the
  // one this is for: it is the one that grows with what it holds — the pairing's rows appear
  // with the pairing, and the wheel's and the bar's are below them — where the chapter menu is
  // a list that scrolls inside itself and needs no help.
  if (!panel.classList.contains(CLASS_SETTINGS)) return;

  const height = window.innerHeight;
  if (typeof rect.top !== "number" || !height) return;

  const room = Math.max(MENU_MIN_HEIGHT, height - rect.top - MENU_MARGIN);
  const wanted = Math.round(room) + "px";
  if (panel.style.maxHeight !== wanted) panel.style.maxHeight = wanted;
}

/**
 * The chapter menu: what is in the book, and which of them the reader is in.
 *
 * A heading, then one row per chapter — its name on the left, the pages it covers
 * on the right, and a bar down the side of the one being read. The heading is what
 * the list is scrolled past: the list is the part that scrolls, so the heading stays
 * where it is without any of the sticky positioning that would have been needed if
 * the two had shared one scrolling box.
 */
function drawChapters(panel: HTMLElement, state: ChromeState): void {
  const rows = state.placed.map((chapter, index) => ({
    chapter,
    // A chapter with no name is named by its place, which is what the reader sees in
    // the list — the same number the jump goes to.
    name: chapter.title || t("mangaReader.chapterNumber", { n: index + 1 }),
    range: chapter.at + 1 + "–" + (chapter.to + 1),
  }));

  // The heading and the count are this plugin's own strings, so the language is part
  // of what the panel was drawn from: a reader who changes Stash's language gets a
  // header in it rather than the one the first pass happened to be drawn in.
  const key = [
    getLocale(),
    String(rows.length),
    ...rows.map((row) => row.chapter.at + ":" + row.name + ":" + row.range),
  ].join("|");

  if (panel.getAttribute("data-drawn") !== key) {
    panel.setAttribute("data-drawn", key);
    panel.textContent = "";

    const head = text(CLASS_MENU_HEAD);
    const heading = text(CLASS_MENU_HEADING);
    heading.textContent = t("mangaReader.chapters");
    const count = text(CLASS_MENU_COUNT);
    count.textContent = t("mangaReader.chapterCount", { n: rows.length });
    head.appendChild(heading);
    head.appendChild(count);
    panel.appendChild(head);

    const list = text(CLASS_MENU_LIST, "div");
    for (const row of rows) {
      const item = document.createElement("button");
      item.type = "button";
      // Stash's own class for an entry in its chapter menu, plus this plugin's so the
      // tests can find them.
      item.className = "dropdown-item " + CLASS_MENU_ITEM;
      item.dataset.at = String(row.chapter.at);

      const name = text(CLASS_CHAPTER_NAME);
      name.textContent = row.name;
      const range = text(CLASS_CHAPTER_RANGE);
      range.textContent = row.range;
      item.appendChild(name);
      item.appendChild(range);

      item.addEventListener("click", () => {
        openMenu = null;
        // The jump lays a screen out, and the pass after it draws the header again —
        // so this one only has to say what it wants.
        state.handlers.onChapter(row.chapter.at);
      });
      list.appendChild(item);
    }
    panel.appendChild(list);
  }

  for (const item of panel.querySelectorAll("." + CLASS_MENU_ITEM)) {
    // Read back the way it was written: `dataset` is the same attribute as
    // `data-at`, and a read that spells it differently is a read that only the
    // browser's own leniency makes work — the tests' DOM is not lenient.
    const mine =
      (item as HTMLElement).dataset.at === String(state.chapter?.at ?? -1);
    // Not Stash's `active`: Bootstrap paints that one a solid blue, which in a
    // lightbox full of white icons is the loudest thing on the screen — for a mark
    // that only says "you are here". The stylesheet draws a bar instead.
    item.classList.toggle("is-current", mine);
  }
}

/**
 * One of the header's menu buttons.
 *
 * The classes come from the caller, which passes the ones Stash's own header uses
 * for that button — see CLASS_CHAPTER_TOGGLE and CLASS_ICON_BUTTON. The icon is
 * Stash's own too, drawn by Stash's own React component: the same three bars and the
 * same cog its header uses, so the header reads as itself.
 */
function menuButton(opens: Menu, classes: string, icon: string): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = classes + " " + CLASS_MENU_BUTTON;
  button.dataset.opens = opens;
  button.setAttribute("aria-haspopup", "true");
  button.setAttribute("aria-expanded", "false");
  setIcon(button, icon);
  button.addEventListener("click", () => {
    openMenu = openMenu === opens ? null : opens;
    redraw();
  });
  return button;
}

/** The icon a menu shows: the bars open into a cross, and the cog stays a cog */
function iconFor(opens: Menu, open: boolean): string {
  if (opens !== "chapters") return "faCog";
  return open ? "faTimes" : "faBars";
}

function panel(opens: Menu, extra: string): HTMLElement {
  const node = document.createElement("div");
  node.className = [
    extra,
    CLASS_MENU_PANEL,
    opens === "chapters" ? CLASS_MENU_CHAPTERS : CLASS_MENU_SETTINGS,
  ].join(" ");
  node.dataset.menu = opens;
  return node;
}

/**
 * Puts the pages back to the size they were drawn at.
 *
 * Drawn always and hidden by an attribute rather than added and removed: this header
 * is built once and updated in place, and a button that comes and goes would mean
 * two ways of building it. Stash's own appears and disappears with the zoom, which is
 * the same thing seen from the outside — see the hidden rule in mangaReader.css.
 */
function zoomButton(): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = CLASS_ICON_BUTTON + " " + CLASS_ZOOM;
  button.title = "Reset zoom";
  button.setAttribute(HIDDEN, "");
  setIcon(button, "faSearchMinus");
  button.addEventListener("click", () => {
    openMenu = null;
    latest?.handlers.onResetZoom();
  });
  return button;
}

/**
 * The fullscreen toggle, drawn only where the browser has fullscreen to offer.
 *
 * From the lightbox itself rather than the document, because that is what Stash asks
 * — and because asking it of the document would put the browser's chrome back over a
 * header that is trying to be the whole screen.
 */
function fullscreenButton(lightbox: Element): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = CLASS_ICON_BUTTON + " " + CLASS_FULLSCREEN;
  button.title = "Toggle Fullscreen";
  setIcon(button, "faExpand");
  button.addEventListener("click", () => {
    openMenu = null;
    // Read at the click rather than remembered: the reader can leave fullscreen with
    // Esc, and a button that thought it was still in it would only ever exit.
    if (document.fullscreenElement) document.exitFullscreen();
    else lightbox.requestFullscreen();
  });
  return button;
}

/**
 * The cross that closes the lightbox.
 *
 * Stash's own button, down to the icon and the tooltip: a `btn btn-link` with a
 * `faTimes` in it, which is what its header ends with. A typed "✕" was a different
 * glyph in a different font at a different size, and it sat a few pixels off the end
 * of the row.
 */
function closeButton(): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = CLASS_ICON_BUTTON + " " + CLASS_CLOSE;
  // Stash's own words for it, which are not translated there either.
  button.title = "Close Lightbox";
  setIcon(button, "faTimes");
  button.addEventListener("click", () => {
    openMenu = null;
    latest?.handlers.onClose();
  });
  return button;
}

/** Forgets an open menu, for when the lightbox goes away */
export function forgetOpenMenu(): void {
  openMenu = null;
}

// Exported for the tests, which reach the reader's own logic directly.
// The icon painter, so the test can show that Stash 0.32's React 18 root is used
// where the API offers one and the old renderer where it does not.
