/**
 * The gallery page's Chapters tab, rendered from this plugin's chapters.
 *
 * The panel is taken over through the DOM: this file watches the document, finds
 * Stash's panel, takes its Create button over and mounts a React root inside it for
 * the rows, the single-chapter form and the bulk editor. The import control is a
 * second root beside the panel.
 */
import { t } from "@/i18n";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { flushSyncWork, mountRoot } from "@/ui/react";
import type { ReactRoot } from "@/ui/react";
import {
  BULK_ID,
  CLASS_EDITING,
  TAKEN,
  tab,
  type ChaptersInHand,
} from "./tab-state";
import {
  BULK_HOST,
  chaptersOf,
  findPanel,
  isStashButton,
  placeBulkHost,
  stashButtonBefore,
} from "./tab-dom";
import { openForm } from "./tab-form";
import { hideImport, renderImport } from "./tab-import";
import { ChaptersPanel } from "./tab-panel";
import { bridged } from "@/features/lightbox/stash/bridge";
import { chaptersFromStash, placeChapters, toFileChapters } from "./chapters";
import { watchChapters } from "./chapters-edit";
import { settings } from "@/core/settings";
import { markedInStore } from "@/core/store-bridge";
import { physicalPageMode } from "@/core/fields";
import {
  fetchGallery,
  galleryIdFromPath,
} from "@/features/lightbox/stash/stash-lightbox";

interface Mounted {
  panel: HTMLElement;
  host: HTMLElement;
  root: ReactRoot;
}

let mounted: Mounted | null = null;
let bulkHost: HTMLElement | null = null;
let bulkRoot: ReactRoot | null = null;

function BulkButton(props: {
  className: string;
  hidden: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      id={BULK_ID}
      className={props.className}
      hidden={props.hidden}
      onClick={(event) => {
        event.preventDefault();
        openBulk();
      }}
    >
      {props.label}
    </button>
  );
}

function cleanupBulk(): void {
  bulkRoot?.unmount();
  bulkRoot = null;
  bulkHost?.remove();
  bulkHost = null;
}

/**
 * One pass over the document: is a Chapters tab on screen, and does it say what
 * this plugin's chapters are?
 *
 * Called from the same observer as the reader, which sees every change in the page.
 * Everything expensive is behind a query for the panel and an object identity check,
 * and the fetch happens once per gallery.
 */
export function syncChaptersTab(): void {
  const id = galleryIdFromPath(window.location.pathname);
  // Management turned off puts Stash's own tab back: whatever this half drew there is
  // forgotten, which is the same errand as leaving a page with no gallery on it.
  if (!id || !settings.manageChapters) {
    forgetChaptersTab();
    return;
  }

  // Manga only, and told by the store rather than by a query: a tab on any other
  // gallery is Stash's, untouched and unasked about.
  if (markedInStore(id) !== true) return;

  const panel = findPanel();
  if (!panel) {
    cleanupRoot();
    cleanupBulk();
    hideImport();
    tab.panelInHand = null;
    return;
  }

  // Nothing to say without a way to open the lightbox: a takeover that listed
  // chapters nobody could click would be worse than Stash's own rows, which at
  // least go somewhere.
  if (!bridged()) return;

  if (tab.inHand?.id === id) {
    render(panel, tab.inHand);
    return;
  }

  tab.inHand = null;
  tab.renderedGallery = null;
  // **An editor belongs to the gallery it was opened on.** The form names a
  // chapter by a start page, and carried across a switch that page belongs to a
  // different list (see deleteChapter); the bulk table would likewise bring the
  // previous gallery's page numbers with it.
  tab.form = null;
  tab.formError = "";
  tab.formFailure = "";
  tab.bulk = false;
  fetchGallery(id, { sort: "path", direction: "ASC" })
    .then((answer) => {
      // Another gallery, or another page, while that was in flight.
      if (galleryIdFromPath(window.location.pathname) !== id) return;

      const own = chaptersOf(answer);
      // Stash's rows count in the deduped path order; the pages on screen may be
      // file occurrences. `pathIds` is that deduped order when it was fetched,
      // and the pages' image ids are it when it was not.
      const inherited = chaptersFromStash(
        answer.stashChapters,
        answer.pathIds || answer.pages.map((page) => page.imageId || page.id)
      );

      tab.inHand = {
        id,
        images: answer.images,
        pages: answer.pages,
        stored: own.chapters,
        chapters: placeChapters(own.chapters, answer.pages),
        // The list an import would write, which is the same translation the tab
        // is showing for a gallery that has no list of this plugin's own.
        // Computed from the rows rather than from what is on screen: it is what
        // would be *written*, so it cannot depend on how the screen is ordered.
        importable: physicalPageMode()
          ? toFileChapters(inherited, answer.pages)
          : inherited,
        own: own.own,
      };
      syncChaptersTab();
    })
    .catch((e) => {
      console.error(
        "[mangaReader] could not read this gallery's chapters, so its tab is " +
          "left as Stash drew it:",
        e
      );
    });
}

/** Whether the panel still holds our root and nothing else */
function hostIn(panel: HTMLElement): boolean {
  return (
    !!mounted &&
    mounted.panel === panel &&
    mounted.host.isConnected &&
    mounted.host.parentNode === panel &&
    panel.childNodes.length === 1 &&
    panel.firstChild === mounted.host
  );
}

function cleanupRoot(): void {
  if (!mounted) return;
  mounted.root.unmount();
  mounted.host.remove();
  mounted = null;
}

function ensureRoot(panel: HTMLElement): ReactRoot | null {
  if (hostIn(panel) && mounted) return mounted.root;

  cleanupRoot();
  if (panel.children.length > 0) panel.textContent = "";
  const host = document.createElement("div");
  host.className = "manga-reader-chapters-root";
  panel.appendChild(host);
  const root = mountRoot(host);
  if (!root) {
    host.remove();
    console.error(
      "[mangaReader] ReactDOMClient is unavailable, so the Chapters tab cannot render"
    );
    return null;
  }
  mounted = { panel, host, root };
  return root;
}

/**
 * Draws the panel from the gallery in hand.
 *
 * Observer passes call this with `force` false: an unchanged gallery on the same
 * mounted root does nothing, which keeps a pass over the document from making a
 * change that causes another pass. The controller's own redraws pass `force` true
 * after a state change.
 */
function render(
  panel: HTMLElement,
  gallery: ChaptersInHand,
  force = false
): void {
  if (!force && tab.renderedGallery === gallery && hostIn(panel)) return;
  tab.panelInHand = panel;

  takeOverCreate(panel);
  ensureBulkButton(panel);
  toggleCreate(panel, !tab.form && !tab.bulk);

  const root = ensureRoot(panel);
  tab.renderedGallery = gallery;
  if (root) {
    flushSyncWork(() => {
      root.render(
        <ChaptersPanel
          gallery={gallery}
          form={tab.form}
          formError={tab.formError}
          formFailure={tab.formFailure}
          bulk={tab.bulk}
        />
      );
    });
  }

  // The import is about the list, and both editors are on top of it.
  if (tab.form || tab.bulk) hideImport();
  else renderImport(panel, gallery);
}

/**
 * Takes over Stash's own Create button, which is what opens the form.
 *
 * **Stopped in the capture phase**, because Stash's handler is React's: React listens
 * at the root and in the bubbling phase, so a listener on the button that stops the
 * event on its way *down* never reaches it. The button then does exactly what this
 * plugin says and nothing else.
 *
 * The button is *not* hidden: leaving it visible is also what keeps `findPanel` able
 * to find this panel on every pass — it recognises the panel by the button before
 * it, and a hidden button is one it refuses.
 */
function takeOverCreate(panel: HTMLElement): void {
  const button = stashButtonBefore(panel);
  if (!isStashButton(button)) return;
  if (button.getAttribute(TAKEN) !== null) return;

  button.setAttribute(TAKEN, "");
  button.addEventListener(
    "click",
    (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      openForm(null);
    },
    true
  );
}

/**
 * The way into the bulk editor: a button of this plugin's own beside Stash's Create.
 *
 * Inserted **between** Stash's button and the panel, so the two buttons sit together.
 * `stashButtonBefore` steps over this button by its id, which is what keeps `findPanel`
 * and `takeOverCreate` able to find Stash's button on every pass.
 *
 * It is put away while either editor is up, for the same reason the import is: an
 * editor on top of the rows is not a place to offer another way to write them.
 */
function ensureBulkButton(panel: HTMLElement): void {
  const owner = stashButtonBefore(panel);
  if (!isStashButton(owner)) return;

  if (
    !bulkHost ||
    !bulkRoot ||
    !bulkHost.isConnected ||
    bulkHost.parentNode !== owner.parentNode
  ) {
    cleanupBulk();
    const host = document.createElement("div");
    host.style.display = "contents";
    host.setAttribute(BULK_HOST, "");
    const root = mountRoot(host);
    if (!root) {
      console.error(
        "[mangaReader] ReactDOMClient is unavailable, so the bulk chapter button cannot render"
      );
      return;
    }
    bulkHost = host;
    bulkRoot = root;
  }
  placeBulkHost(owner, bulkHost);

  // **Copied off Stash's own button** rather than written out: it has to look like the
  // Create beside it, and a class list taken from the thing itself cannot drift from
  // it. The editing class is the one exception: it hides Stash's button while an
  // editor is open, and the bulk button has `hidden` of its own for that.
  const wanted =
    owner.className
      .split(/\s+/)
      .filter((name) => name && name !== CLASS_EDITING)
      .join(" ") + " ml-2";

  flushSyncWork(() => {
    bulkRoot?.render(
      <BulkButton
        className={wanted}
        hidden={tab.bulk || tab.form !== null}
        label={t("mangaReader.chaptersFromList")}
      />
    );
  });
}

/** Opens the bulk editor on an empty paste box */
function openBulk(): void {
  if (!tab.inHand) return;
  tab.bulk = true;
  redraw();
}

/** Closes it without writing anything */
export function closeBulk(): void {
  tab.bulk = false;
  redraw();
}

/**
 * Stash's own Create button, out of the way while the form it opens is open.
 *
 * Stash replaces its whole panel with the form — button, rows and all — so while the
 * form is up there is no button to press. This half cannot take Stash's markup away:
 * it is React's, and the next render puts it back. So it is put out of *sight*, by a
 * class of this plugin's own, and not with the `data-manga-reader-hidden` attribute:
 * that one means "this is Stash's and has been dealt with", and it is exactly what
 * `findPanel` refuses a panel for.
 */
function toggleCreate(panel: HTMLElement, shown: boolean): void {
  const button = stashButtonBefore(panel);
  if (!isStashButton(button)) return;
  if (button.classList.contains(CLASS_EDITING) === !shown) return;

  button.classList.toggle(CLASS_EDITING, !shown);
}

/**
 * Draws the tab again from the gallery in hand.
 *
 * Into the panel this module already drew into, rather than one it looks up: the
 * pass that finds panels belongs to the observer, and a click handler runs between
 * two of its passes. The panel is rememberable — Stash's button stays visible now,
 * so `findPanel` would find it again — but a redraw is not a reason to go looking.
 */
export function redraw(): void {
  if (!tab.inHand || !tab.panelInHand) return;
  render(tab.panelInHand, tab.inHand, true);
}

/**
 * A change to a gallery's chapters was written — by this tab, or by the reading half.
 *
 * The copy in hand came from the server, and a surface that keeps a copy of
 * something two surfaces can change has to ask again rather than patch it: what was
 * written may not be what this half would have written.
 */
watchChapters((galleryId, chapters) => {
  if (tab.inHand?.id !== galleryId) return;

  // Drawn from what was written rather than fetched back: the news carries the list,
  // and a copy that is *known* is a copy nothing can go stale waiting for.
  tab.inHand.stored = chapters;
  tab.inHand.chapters = placeChapters(chapters, tab.inHand.pages);
  tab.inHand.own = true;
  redraw();
});

/** Forgets the gallery in hand, for when the page it belonged to is gone */
export function forgetChaptersTab(): void {
  cleanupRoot();
  cleanupBulk();
  hideImport();
  tab.inHand = null;
  tab.renderedGallery = null;
  tab.panelInHand = null;
  tab.confirming = false;
  tab.form = null;
  tab.formError = "";
  tab.formFailure = "";
  tab.bulk = false;
}
