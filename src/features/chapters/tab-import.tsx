/** The Chapters tab's import control. */
import { t } from "@/i18n";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { flushSyncWork, mountRoot } from "@/ui/react";
import type { ReactRoot } from "@/ui/react";
import { writeChapters } from "./chapters-edit";
import { redraw } from "./chapters-tab";
import { IMPORT_ID, tab, type ChaptersInHand } from "./tab-state";

let active: {
  panel: HTMLElement;
  host: HTMLElement;
  root: ReactRoot;
} | null = null;
let forGallery: string | null = null;

function ImportControl(props: {
  own: boolean;
  state: "offer" | "confirm" | "busy";
  onAsk: () => void;
  onReplace: () => void;
  onCancel: () => void;
}) {
  if (props.state === "confirm") {
    return (
      <>
        <div className="manga-reader-chapters-import-warning">
          {t("mangaReader.reimportWarning")}
        </div>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={props.onReplace}
        >
          {t("mangaReader.reimportReplace")}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={props.onCancel}
        >
          {t("mangaReader.reimportCancel")}
        </button>
      </>
    );
  }

  const wording =
    props.state === "busy"
      ? "mangaReader.importingChapters"
      : props.own
        ? "mangaReader.reimportChapters"
        : "mangaReader.importChapters";

  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={props.state === "busy"}
      onClick={props.onAsk}
    >
      {t(wording)}
    </button>
  );
}

function cleanup(): void {
  if (!active) return;
  active.root.unmount();
  active.host.remove();
  active = null;
}

/**
 * The import control: a box of this plugin's own under the list, and the button in
 * it.
 *
 * It sits **after** Stash's container rather than inside it: `findPanel` knows the
 * panel by the button immediately before it, and leaving the control outside keeps
 * the panel's own children to this plugin's panel root.
 */
export function renderImport(
  panel: HTMLElement,
  gallery: ChaptersInHand
): void {
  // Nothing to bring over: a gallery Stash has no chapters for, or one whose rows
  // all point past the end of its images. Either way an import would write nothing,
  // and a write to no purpose is worse than no button.
  if (gallery.importable.length === 0) {
    cleanup();
    tab.confirming = false;
    forGallery = null;
    return;
  }

  // Another gallery: whatever was being confirmed was about a different list, and
  // confirming it here would be a write nobody asked for.
  if (forGallery !== gallery.id) tab.confirming = false;
  forGallery = gallery.id;

  const place = panel.parentNode;
  if (!place) {
    cleanup();
    return;
  }

  if (
    !active ||
    active.panel !== panel ||
    !active.host.isConnected ||
    active.host.parentNode !== place
  ) {
    cleanup();
    const host = document.createElement("div");
    host.id = IMPORT_ID;
    host.className = "manga-reader-chapters-import";
    place.insertBefore(host, panel.nextElementSibling);
    const root = mountRoot(host);
    if (!root) {
      host.remove();
      console.error(
        "[mangaReader] ReactDOMClient is unavailable, so the chapters import control cannot render"
      );
      return;
    }
    active = { panel, host, root };
  }

  const state = tab.busy ? "busy" : tab.confirming ? "confirm" : "offer";
  flushSyncWork(() => {
    active?.root.render(
      <ImportControl
        own={gallery.own}
        state={state}
        onAsk={() => askToImport(gallery)}
        onReplace={() => {
          tab.confirming = false;
          importChapters(gallery);
        }}
        onCancel={() => {
          tab.confirming = false;
          redraw();
        }}
      />
    );
  });
}

/**
 * The import that was asked for: the write, or a second question first.
 *
 * A gallery with no list of this plugin's own has nothing to lose, so the import
 * goes. One that already has a list is about to have it written over, and — since
 * the field is hidden from Stash's own custom-field editor — that list is not
 * visible anywhere but here. So it is asked for twice.
 */
function askToImport(target: ChaptersInHand): void {
  if (tab.busy) return;

  if (target.own) {
    tab.confirming = true;
    redraw();
    return;
  }

  importChapters(target);
}

/**
 * Writes Stash's chapters into this plugin's own field.
 *
 * **Through `writeChapters`, the one that also announces (see chapters-edit.ts).**
 * The announcement is what tells every surface drawing this gallery — the reader's
 * own cached list included, which otherwise keeps the chapters it read when the
 * lightbox was opened. A write that bypasses it is a write only the tab knows about.
 */
function importChapters(target: ChaptersInHand): void {
  if (tab.busy) return;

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
  cleanup();
}
