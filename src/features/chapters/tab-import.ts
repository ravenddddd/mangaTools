/** The Chapters tab's import control. */
import { t } from "@/i18n";
import type { MangaReaderChapter } from "./chapters";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import { writeChapters } from "./chapters-edit";
import { redraw } from "./chapters-tab";
import { IMPORT_ID, tab } from "./tab-state";

/**
 * The import control: a box of this plugin's own under the list, and the button in
 * it.
 *
 * It sits **after** Stash's container rather than inside it or between it and
 * Stash's own button, and both of those other places are spoken for: `findPanel`
 * knows the panel by the button immediately before it, so a control there would be
 * taken for Stash's own and hidden by the next pass; and the panel's children are
 * its rows, so a control in there would be drawn as one and read as one. After it,
 * neither lookup has anything to say about it.
 *
 * The button is built once and updated after, and what it would import lives in
 * `controlFor` rather than in the click handler's closure: the control outlives the
 * pass that made it, and a handler closed over that pass's gallery would offer to
 * import the previous gallery's chapters.
 */
export function drawImport(
  panel: HTMLElement,
  gallery: {
    id: string;
    importable: MangaReaderChapter[];
    pages: MangaReaderPage[];
    own: boolean;
  }
): void {
  // Nothing to bring over: a gallery Stash has no chapters for, or one whose rows
  // all point past the end of its images. Either way an import would write nothing,
  // and a write to no purpose is worse than no button.
  if (gallery.importable.length === 0) {
    tab.control?.remove();
    tab.control = null;
    tab.controlState = null;
    tab.controlFor = null;
    tab.confirming = false;
    return;
  }

  // Another gallery: whatever was being confirmed was about a different list, and
  // confirming it here would be a write nobody asked for.
  if (tab.controlFor?.id !== gallery.id) tab.confirming = false;

  tab.controlFor = {
    id: gallery.id,
    importable: gallery.importable,
    pages: gallery.pages,
    own: gallery.own,
  };

  if (!tab.control) {
    tab.control = document.createElement("div");
    tab.control.id = IMPORT_ID;
    tab.control.className = "manga-reader-chapters-import";
  }

  const place = panel.parentNode;
  if (place && tab.control.parentNode !== place) {
    place.insertBefore(tab.control, panel.nextElementSibling);
  }

  const state = tab.busy ? "busy" : tab.confirming ? "confirm" : "offer";
  if (state !== tab.controlState) {
    tab.controlState = state;
    tab.control.textContent = "";
    buildControl(tab.control, state);
  }
}

/**
 * Puts the control's own contents up, for the state it is in.
 *
 * Rebuilt on a change of state rather than updated in place, because the states
 * differ in *shape* — one button, or a warning and two — and an update that had to
 * reconcile those would be the thing that goes wrong. What the buttons do is read
 * from module state rather than closed over, for the reason `controlFor` is: the
 * control outlives the pass that built it.
 */
export function buildControl(
  box: HTMLElement,
  state: "offer" | "confirm" | "busy"
): void {
  if (state === "confirm") {
    const warning = document.createElement("div");
    warning.className = "manga-reader-chapters-import-warning";
    warning.textContent = t("mangaReader.reimportWarning");
    box.appendChild(warning);

    box.appendChild(
      button("btn btn-danger btn-sm", "mangaReader.reimportReplace", () => {
        tab.confirming = false;
        importChapters();
      })
    );
    box.appendChild(
      button("btn btn-secondary btn-sm", "mangaReader.reimportCancel", () => {
        tab.confirming = false;
        redraw();
      })
    );
    return;
  }

  const wording =
    state === "busy"
      ? "mangaReader.importingChapters"
      : tab.controlFor?.own
        ? "mangaReader.reimportChapters"
        : "mangaReader.importChapters";

  const offer = button("btn btn-secondary btn-sm", wording, askToImport);
  offer.disabled = state === "busy";
  box.appendChild(offer);
}

/** One of the control's buttons, worded and wired the same way */
export function button(
  className: string,
  wording: string,
  onClick: () => void
): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = t(wording);
  node.addEventListener("click", onClick);
  return node;
}

/**
 * The import that was asked for: the write, or a second question first.
 *
 * A gallery with no list of this plugin's own has nothing to lose, so the import
 * goes. One that already has a list is about to have it written over, and — since
 * the field is hidden from Stash's own custom-field editor — that list is not
 * visible anywhere but here. So it is asked for twice.
 */
export function askToImport(): void {
  if (!tab.controlFor || tab.busy) return;

  if (tab.controlFor.own) {
    tab.confirming = true;
    redraw();
    return;
  }

  importChapters();
}

/**
 * Writes Stash's chapters into this plugin's own field.
 *
 * **Through `writeChapters`, not `mtMark.writeChapters`.** The former is the one that
 * writes *and announces* (see chapters-edit.ts), and the announcement is what
 * tells every surface drawing this gallery — the reader's own cached list
 * included, which otherwise keeps the chapters it read when the lightbox was
 * opened. A write that bypasses it is a write only the tab knows about.
 */
export function importChapters(): void {
  const target = tab.controlFor;
  if (!target || tab.busy) return;

  tab.busy = true;
  redraw();

  writeChapters(target.id, target.importable, target.pages).then(
    () => {
      tab.busy = false;
      // The announce listener updates the copy in hand (stored/chapters/own);
      // this is only the control's own state.
      tab.confirming = false;
      redraw();
    },
    (e: unknown) => {
      tab.busy = false;
      tab.confirming = false;
      console.error(
        "[mangaReader] could not import this gallery's chapters:",
        e
      );
      redraw();
    }
  );
}

/** Puts the import control away while the form is on top of the list */
export function hideImport(): void {
  tab.control?.remove();
}
