/** Panel lookup and the page preview both chapter editors share. */
import { t } from "@/i18n";
import { drawIcon } from "@/features/lightbox/chrome/chrome";
import { takeOver } from "@/features/lightbox/stash/bridge";
import { pageUrl } from "@/features/lightbox/layout/spreads";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import * as mtFields from "@/core/fields";
import {
  type MangaReaderChapter,
  chaptersFromStash,
  readChapters,
  toFileChapters,
} from "./chapters";
import { BULK_ID, HIDDEN, SEL_PANEL, type ChaptersInHand } from "./tab-state";

/**
 * The gallery's chapters, from this plugin's list or from Stash's own rows.
 *
 * The same rule the reader uses, and the same reason: a gallery with no list of its
 * own is read from Stash's numbers, translated against path order. Which here is
 * the order that was fetched, so the translation costs nothing extra.
 */
export function chaptersOf(answer: {
  customFields: unknown;
  stashChapters: { title?: string; image_index?: number }[];
  pages: MangaReaderPage[];
  pathIds?: string[] | null;
}): { chapters: MangaReaderChapter[]; own: boolean } {
  // readChapters is the one place that converts a v1 field to file ids when
  // physical pages are on; a v2 field already holds the right identity.
  const own = readChapters(
    mtFields.pickField(answer.customFields, mtFields.CHAPTER_FIELD_NAME) ||
      null,
    answer.pages,
    mtFields.physicalPageMode()
  );

  // A list this plugin wrote may be empty on purpose — an empty array is a gallery
  // whose chapters were cleared — and it wins over Stash's rows exactly as a full
  // one does. Only *null* (no field, or a value this build cannot read) falls
  // through to Stash's numbers.
  if (own) return { chapters: own, own: true };

  // Stash's numbers count the deduplicated images in path order. In physical mode
  // the caller fetched that list (`pathIds`); without it the pages themselves are
  // that list, and their image ids are what to translate against.
  const translated = chaptersFromStash(
    answer.stashChapters,
    answer.pathIds || answer.pages.map((page) => page.imageId || page.id)
  );

  return {
    chapters: mtFields.physicalPageMode()
      ? toFileChapters(translated, answer.pages)
      : translated,
    own: false,
  };
}

/**
 * Stash's panel, or null when it is not on screen.
 *
 * Found by the shape rather than by a class of its own: Stash's chapters panel is a
 * button and a `div.container` beside it, which is a shape nothing else in a
 * gallery page has. A tab this plugin cannot find is a tab it leaves alone.
 */
export function findPanel(): HTMLElement | null {
  const panels = document.querySelectorAll(SEL_PANEL);
  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i] as HTMLElement;
    if (isStashButton(stashButtonBefore(panel))) return panel;
  }

  return null;
}

/**
 * Stash's Create button above a panel, stepping over this plugin's own button.
 *
 * The bulk editor's entry sits **to the right of** Stash's, which puts it between that
 * button and the panel — and the panel is found by the button above it, so a walk that
 * stopped at the first node would find ours, refuse it, and lose the tab on every
 * later pass. Ours carries an id, and that is what this steps over.
 */
export function stashButtonBefore(panel: HTMLElement): Element | null {
  let at = panel.previousElementSibling;
  while (at && at.id === BULK_ID) at = at.previousElementSibling;
  return at;
}

/**
 * Whether a node is the button Stash renders above its list.
 *
 * Read by tag and class rather than by `matches`, and by attribute rather than by
 * `hasAttribute`, so that the same code runs against the test world's elements —
 * which have the shapes this plugin uses and not a selector engine.
 */
export function isStashButton(node: Element | null): node is HTMLElement {
  return (
    !!node &&
    node.tagName === "BUTTON" &&
    node.classList.contains("btn") &&
    node.getAttribute(HIDDEN) === null
  );
}

/**
 * Where a page number points, or -1 when it points at nothing.
 *
 * One-based, and a *position in the pages as this tab fetched them* — which is path
 * order, the order Stash's own chapter numbers count in and the order the number means
 * when the form is saved (see submitForm). Both editors ask this, so a preview and a
 * write can never disagree about which page a number names.
 */
export function pageAt(
  input: HTMLInputElement,
  gallery: ChaptersInHand
): number {
  const n = Number(input.value);
  // Whole numbers only: `2.5` is in range and finite, and would index
  // `pages[1.5]` — undefined — in every caller that trusts this answer.
  return Number.isInteger(n) && n >= 1 && n <= gallery.pages.length
    ? n - 1
    : -1;
}

/**
 * The button that shows the page a number points at, and the box it shows it in.
 *
 * Hovering draws the picture above the place the button is; clicking opens the
 * lightbox at that page — the same call a chapter row makes, and the same page the
 * number means when the form is saved. Both editors have one of these beside their
 * page field, and this is the only place either is built.
 *
 * The box and its picture are built on the way in and then kept, rather than drawn by
 * the render: one of the two callers is every row of a table that can hold sixty, and
 * none of those should load a picture to be looked at.
 *
 * `host` is what the box is put in, and **it has to be a positioning context** — the
 * box is absolutely positioned and hangs off the nearest one, so without it the picture
 * is measured from whatever ancestor Stash's own layout happens to have positioned.
 * See .manga-reader-page-peek-box in mangaReader.css.
 */
export function pagePreview(
  gallery: ChaptersInHand,
  input: HTMLInputElement,
  host: HTMLElement
): HTMLButtonElement {
  const peek = document.createElement("button");
  peek.type = "button";
  peek.className = "btn btn-secondary btn-sm manga-reader-page-peek";
  peek.setAttribute("aria-label", t("mangaReader.pagePeek"));
  peek.setAttribute("title", t("mangaReader.pagePeek"));
  drawIcon(peek, "faImage");

  let box: HTMLElement | null = null;
  let picture: HTMLImageElement | null = null;
  let shown = "";

  peek.addEventListener("mouseenter", () => {
    const at = pageAt(input, gallery);
    // **The reader's own URL for the page**, not the one the API handed over whole:
    // the same picture, the same version stamp, the same cache entry as the lightbox —
    // see pageUrl. A number pointing nowhere shows nothing rather than an empty
    // frame, and the page itself is checked rather than assumed to exist: `pageAt`
    // is the only thing standing between a number and this lookup, and a preview
    // must not be able to throw on the way in.
    const page = at < 0 ? undefined : gallery.pages[at];
    const src = page ? pageUrl(page) : "";
    if (!src) return;

    if (!box) {
      box = document.createElement("div");
      box.className = "manga-reader-page-peek-box";
      picture = document.createElement("img");
      box.appendChild(picture);
      host.appendChild(box);
    }
    // The `src` is written only when it is a different page: it is a whole scanned
    // page, and starting the same fetch twice is worth not doing.
    if (picture && shown !== src) {
      shown = src;
      picture.src = src;
    }
    if (box.hidden) box.hidden = false;
  });
  peek.addEventListener("mouseleave", () => {
    if (box) box.hidden = true;
  });
  peek.addEventListener("click", () => {
    const at = pageAt(input, gallery);
    if (at < 0) return;
    takeOver({
      images: gallery.images,
      totalCount: gallery.images.length,
      at,
    });
  });

  return peek;
}
