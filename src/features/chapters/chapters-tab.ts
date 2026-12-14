/**
 * The gallery page's Chapters tab, rendered from this plugin's chapters.
 *
 * Stash's own tab lists its own rows — a title and an `image_index`, a position in
 * path order — and its Create and Edit buttons write them. This plugin lists *its*
 * chapters there instead, and its Create and Edit buttons **write this plugin's own
 * field**: the one that can say which images a chapter holds, and the one the reader
 * hands to the lightbox. The form is Stash's, down to the two fields and the three
 * buttons, because that is the shape somebody using this tab already knows — what
 * changed is only where the answer is kept.
 *
 * **Stash's rows are never written**, here or anywhere else: they are read for as
 * long as they are the only thing that knows where a chapter is, and after that they
 * are left exactly as they are. There is also an **import** button under the list,
 * which is the other direction: it copies Stash's rows into this plugin's field, for
 * a gallery whose chapters have never been edited here.
 *
 * A DOM takeover, because there is nothing else to patch: Stash's panel and its
 * chapter entries are plain exports with no `PatchComponent` wrapper, so the way in
 * is the markup — the tab's own container, found by the button that sits before it,
 * emptied and filled with this plugin's rows.
 *
 * The rows are Stash's shape too: the same `btn btn-link` in a `.row` after an
 * `<hr>`, and — the half that used to be missing — the same Edit link beside it,
 * which is what opens the form on that chapter. The number in a row is a *position
 * in path order* because that is what the form's second field asks for, and the two
 * have to agree: they are the same number the reader is looking at.
 *
 * Clicking a row opens the lightbox at that chapter, which is what Stash's own rows
 * do: the same errand, by a different road. Stash's way is a function this plugin
 * cannot call, so the lightbox is opened through the bridge — with this plugin's
 * images and chapters, at the index the chapter begins at. Which also means the
 * lightbox a chapter opens is the one the reader will be drawing in.
 */
import { t } from "@/i18n";
import {
  BULK_ID,
  CLASS_EDIT,
  CLASS_EDITING,
  CLASS_ROW,
  TAKEN,
  tab,
  type ChaptersInHand,
} from "./tab-state";
import {
  chaptersOf,
  findPanel,
  isStashButton,
  stashButtonBefore,
} from "./tab-dom";
import { drawBulk } from "./tab-bulk";
import { drawForm, openForm } from "./tab-form";
import { drawImport, hideImport } from "./tab-import";
import { bridged, takeOver } from "@/features/lightbox/stash/bridge";
import {
  type MangaReaderPlacedChapter,
  chaptersFromStash,
  placeChapters,
  toFileChapters,
} from "./chapters";
import { watchChapters } from "./chapters-edit";
import { settings } from "@/core/settings";
import { markedInStore } from "@/core/store-bridge";
import * as mtFields from "@/core/fields";
import {
  fetchGallery,
  galleryIdFromPath,
} from "@/features/lightbox/stash/stash-lightbox";

/**
 * One pass over the document: is a Chapters tab on screen, and does it say what
 * this plugin's chapters are?
 *
 * Called from the same observer as the reader, which sees every change in the page.
 * Everything expensive is behind the two cheap tests below — a query for the panel
 * and a string compare — and the fetch happens once per gallery.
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
  if (!panel) return;

  // Nothing to say without a way to open the lightbox: a takeover that listed
  // chapters nobody could click would be worse than Stash's own rows, which at
  // least go somewhere.
  if (!bridged()) return;

  if (tab.inHand?.id === id) {
    render(panel, tab.inHand);
    return;
  }

  if (tab.inHand?.id !== id) {
    tab.inHand = null;
    tab.renderedFor = "";
    // **An editor belongs to the gallery it was opened on.** The form names a
    // chapter by a start page, and carried across a switch that page belongs to a
    // different list (see deleteChapter); the bulk table would likewise bring the
    // previous gallery's page numbers with it. The box's text is already gone
    // with the DOM, so there is nothing here to preserve.
    tab.form = null;
    tab.formError = "";
    tab.formFailure = "";
    tab.bulk = false;
    tab.bulkPages = [];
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
          importable: mtFields.physicalPageMode()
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
}

/**
 * Draws the rows, once per gallery and per change of the list.
 *
 * Idempotent by construction: the key is the whole of what is rendered, and a pass
 * that finds it unchanged does nothing. This runs inside a MutationObserver, so an
 * unconditional write would be a change that causes a change.
 */
function render(panel: HTMLElement, gallery: ChaptersInHand): void {
  // Everything the render reads is in the key, the import's state included. The rows
  // alone would not be enough: an import writes the *translation* of Stash's own
  // rows, so the rows before it and after it are identical, and a key made of them
  // would match and return early with the button still offering the import that has
  // just happened. What forces that pass today is `busy`, which flips on the way
  // through a write; `own` is here so that the key says what this render actually
  // depends on rather than only what happens to change.
  const key = [
    gallery.id,
    gallery.own ? "own" : "none",
    String(gallery.importable.length),
    tab.busy ? "busy" : tab.confirming ? "confirm" : "idle",
    tab.bulk
      ? "bulk"
      : tab.form
        ? "form:" +
          (tab.form.startPageId ?? "new") +
          (tab.formError ? ":bad" : "") +
          (tab.formFailure ? ":failed" : "")
        : "list",
    ...gallery.chapters.map((c) => c.title + "@" + c.at),
  ].join("|");
  // **What must still be there for this pass to be a no-op — and it is not a child
  // count.** Stash's own panel wraps every chapter row in a single div, so after
  // React remounts it a 0- or 1-chapter gallery's container holds exactly the
  // count a `>= chapters.length` test accepted: the plugin's rows, Edit links,
  // bulk entry and taken Create button were never redrawn, and later passes kept
  // agreeing with themselves. The markers below are this plugin's own:
  //   - a form, for either editor;
  //   - a row we drew (`CLASS_ROW`), for a list;
  //   - for a list that is *empty*, nothing in the panel plus Stash's Create
  //     button already taken — an empty draw that must stay a no-op (the freeze
  //     was this being asked as `> 0`, which never held, so every pass redrew).
  const formUp = panel.querySelector("form") !== null;
  const rowsUp = panel.querySelector("." + CLASS_ROW) !== null;
  const button = stashButtonBefore(panel);
  const emptyAndOurs =
    panel.children.length === 0 &&
    isStashButton(button) &&
    button.getAttribute(TAKEN) !== null;
  const ours =
    tab.bulk || tab.form
      ? formUp
      : rowsUp || (gallery.chapters.length === 0 && emptyAndOurs);
  if (key === tab.renderedFor && ours) return;
  tab.renderedFor = key;
  tab.panelInHand = panel;

  takeOverCreate(panel);
  ensureBulkButton(panel);
  toggleCreate(panel, !tab.form && !tab.bulk);

  // **Cleared only when there is something to clear**, and that is what keeps a pass
  // from being a change the observer answers with another pass. `textContent = ""` is
  // not a no-op: it removes the children and appends an empty *text node*, which is a
  // mutation — and `childElementCount` counts elements, so a panel holding nothing but
  // that text node still reads as empty and the early return above never applies. The
  // result is a pass that draws nothing, changes something, and comes round again: a
  // frozen page. See the guarded writes in ensureBulkButton for the same rule.
  if (panel.children.length > 0) panel.textContent = "";
  if (tab.bulk) {
    drawBulk(panel, gallery);
  } else if (tab.form) {
    drawForm(panel, gallery);
  } else {
    for (const chapter of gallery.chapters) {
      panel.appendChild(row(gallery, chapter));
    }
  }

  // The import is about the list, and both editors are on top of it.
  if (tab.form || tab.bulk) hideImport();
  else drawImport(panel, gallery);
}

/**
 * Takes over Stash's own Create button, which is what opens the form.
 *
 * **Stopped in the capture phase**, because Stash's handler is React's: React listens
 * at the root and in the bubbling phase, so a listener on the button that stops the
 * event on its way *down* never reaches it. The button then does exactly what this
 * plugin says and nothing else — the same way the footer's image link is kept from
 * navigating to the page the plugin has moved on from.
 *
 * The button is *not* hidden, which is a change from what this tab used to do: the
 * button is now the way in rather than something in the way, and leaving it visible
 * is also what keeps `findPanel` able to find this panel on every pass — it
 * recognises the panel by the button before it, and a hidden button is one it
 * refuses.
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
 * Inserted **before** Stash's button rather than after the panel, which is where the
 * import control went. `findPanel` knows a panel by the button immediately above it,
 * so a node between the two would be taken for Stash's own and would hide the panel
 * from the next pass; before it, both lookups keep working and the two buttons sit
 * together, which is what the mock asked for.
 *
 * It is put away while either editor is up, for the same reason the import is: an
 * editor on top of the rows is not a place to offer another way to write them.
 */
function ensureBulkButton(panel: HTMLElement): void {
  const owner = panel.previousElementSibling;
  if (!isStashButton(owner)) return;

  if (!tab.bulkButton) {
    tab.bulkButton = document.createElement("button");
    tab.bulkButton.type = "button";
    tab.bulkButton.id = BULK_ID;
    tab.bulkButton.className = "btn btn-secondary btn-sm";
    tab.bulkButton.addEventListener("click", (event: Event) => {
      event.preventDefault();
      openBulk();
    });
  }

  // **Copied off Stash's own button** rather than written out: it has to look like the
  // Create beside it, and a class list taken from the thing itself cannot drift from
  // it. The same reasoning as readNativeFieldClasses in the tools half.
  // Stash's classes plus the gap Stash itself puts between its own buttons, so the
  // two do not touch. Written only when it changes, for the reason everything else
  // in this pass is: a class list rewritten on every pass is a pass that never ends.
  const wanted = owner.className + " ml-2";
  if (tab.bulkButton.className !== wanted) tab.bulkButton.className = wanted;

  if (owner.nextElementSibling !== tab.bulkButton) {
    owner.parentNode?.insertBefore(tab.bulkButton, owner.nextElementSibling);
  }

  // **Written only when it changes**, and that is not tidiness: this runs inside a
  // pass over the document, and every write here is a change the observer sees and
  // answers with another pass. Assigning the same string to `textContent` is not a
  // no-op — it replaces the text node — so an unconditional write, on a page whose
  // panel draws nothing (no chapters and no form: `render`'s early return needs a
  // non-empty panel, so those passes come round again) is an endless loop, and an
  // endless loop is a frozen page. See manageDialogTags in dialog-filter.ts, where
  // the same rule is written down for the same reason.
  const wording = t("mangaReader.chaptersFromList");
  if (tab.bulkButton.textContent !== wording)
    tab.bulkButton.textContent = wording;

  const away = tab.bulk || tab.form !== null;
  if (tab.bulkButton.hidden !== away) tab.bulkButton.hidden = away;
}

/** Opens the bulk editor on an empty paste box */
function openBulk(): void {
  if (!tab.inHand) return;
  tab.bulk = true;
  tab.bulkPages = [];
  redraw();
}

/** Closes it without writing anything */
export function closeBulk(): void {
  tab.bulk = false;
  tab.bulkPages = [];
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
  render(tab.panelInHand, tab.inHand);
}

/**
 * A change to a gallery's chapters was written — by this tab, or by the reading half.
 *
 * The copy in hand came from the server, and a surface that keeps a copy of
 * something two surfaces can change has to ask again rather than patch it: what was
 * written may not be what this half would have written. Forgetting it is enough —
 * `findPanel` finds the panel on the next pass, because Stash's own button stays
 * visible, and the fetch is what the tab does when it has nothing in hand.
 */
watchChapters((galleryId, chapters) => {
  if (tab.inHand?.id !== galleryId) return;

  // Drawn from what was written rather than fetched back: the news carries the list,
  // and a copy that is *known* is a copy nothing can go stale waiting for. What the
  // tab's import used to do — patch its own copy and hope — is now the same one line
  // for every write, whoever made it.
  tab.inHand.stored = chapters;
  tab.inHand.chapters = placeChapters(chapters, tab.inHand.pages);
  tab.inHand.own = true;
  tab.renderedFor = "";
  redraw();
});

/** One chapter, drawn the way Stash draws one — its jump link and its Edit link */
function row(
  gallery: ChaptersInHand,
  chapter: MangaReaderPlacedChapter
): HTMLElement {
  const wrap = document.createElement("div");
  // **A marker of ours, not of Stash's.** The idempotence guard below has to tell
  // "the panel holds what this plugin drew" from "React remounted Stash's own
  // panel", and Stash's panel puts every row inside one wrapper — a child count
  // cannot tell one of its wrappers from an empty list.
  wrap.className = CLASS_ROW;

  const rule = document.createElement("hr");
  wrap.appendChild(rule);

  const line = document.createElement("div");
  line.className = "row";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-link";

  const label = document.createElement("div");
  label.className = "row";
  // Stash's own wording for a row: the name, then where it starts, counted the way
  // it counts — one-based, in the order the list was fetched.
  label.textContent =
    (chapter.title.length > 0 ? chapter.title + " - #" : "#") +
    (chapter.at + 1);
  button.appendChild(label);

  button.addEventListener("click", () => {
    takeOver({
      images: gallery.images,
      totalCount: gallery.images.length,
      at: chapter.at,
    });
  });

  line.appendChild(button);

  // Stash's own row has this, pushed right by `ml-auto`, and it is what a reader
  // already reaches for. It is the second child of the line on purpose: the jump
  // link stays the first, which is what everything that reads a row expects.
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "btn btn-link ml-auto " + CLASS_EDIT;
  edit.textContent = t("mangaReader.editChapter");
  edit.addEventListener("click", () => openForm(chapter));
  line.appendChild(edit);

  wrap.appendChild(line);

  return wrap;
}

/** Forgets the gallery in hand, for when the page it belonged to is gone */
export function forgetChaptersTab(): void {
  tab.inHand = null;
  tab.renderedFor = "";
  tab.panelInHand = null;
  tab.control = null;
  tab.controlState = null;
  tab.controlFor = null;
  tab.confirming = false;
  tab.form = null;
  tab.formError = "";
  tab.formFailure = "";
  tab.bulk = false;
  tab.bulkPages = [];
}
