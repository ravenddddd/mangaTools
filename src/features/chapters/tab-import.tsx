/** The Chapters tab's import control. */
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { flushSyncWork, mountRoot } from "@/ui/react";
import type { ReactRoot } from "@/ui/react";
import { writeChapters } from "./chapters-write";
import { toast } from "@/ui/toast";
import { editorsOpen, useChaptersTab } from "./tab-store";
import type { ChaptersInHand } from "./tab-state";

let active: {
  panel: HTMLElement;
  host: HTMLElement;
  root: ReactRoot;
} | null = null;

function ImportControl() {
  useLocale();
  const hasOwn = useChaptersTab((state) => state.inHand?.hasOwn ?? false);
  const busy = useChaptersTab((state) => state.busy);
  const confirming = useChaptersTab((state) => state.confirming);

  const mode = busy ? "busy" : confirming ? "confirm" : "offer";
  if (mode === "confirm") {
    return (
      <>
        <div className="manga-reader-chapters-import-warning">
          {t("mangaReader.reimportWarning")}
        </div>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => {
            const gallery = useChaptersTab.getState().inHand;
            if (gallery) importChapters(gallery);
          }}
        >
          {t("mangaReader.reimportReplace")}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => useChaptersTab.getState().setConfirming(false)}
        >
          {t("mangaReader.reimportCancel")}
        </button>
      </>
    );
  }

  const wording =
    mode === "busy"
      ? "mangaReader.importingChapters"
      : hasOwn
        ? "mangaReader.reimportChapters"
        : "mangaReader.importChapters";

  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={mode === "busy"}
      onClick={() => {
        const gallery = useChaptersTab.getState().inHand;
        if (gallery) askToImport(gallery);
      }}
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

function shouldShow(state: {
  inHand: ChaptersInHand | null;
  form: unknown;
  bulk: boolean;
}): boolean {
  return (
    !!state.inHand && !editorsOpen(state) && state.inHand.importable.length > 0
  );
}

/**
 * The import control: a box of this plugin's own under the list, and the button in
 * it.
 *
 * It sits **after** Stash's container rather than inside it: `findPanel` knows the
 * panel by the button immediately before it, and leaving the control outside keeps
 * the panel's own children to this plugin's panel root.
 */
export function syncImport(panel: HTMLElement | null): void {
  const parent = panel?.parentNode;
  if (!panel || !parent || !shouldShow(useChaptersTab.getState())) {
    cleanup();
    return;
  }

  if (
    !active ||
    active.panel !== panel ||
    !active.host.isConnected ||
    active.host.parentNode !== parent
  ) {
    cleanup();
    const host = document.createElement("div");
    parent.insertBefore(host, panel.nextElementSibling);
    const root = mountRoot(host);
    if (!root) {
      host.remove();
      console.error(
        "[mangaReader] ReactDOMClient is unavailable, so the chapters import control cannot render"
      );
      return;
    }
    active = { panel, host, root };
    flushSyncWork(() => root.render(<ImportControl />));
  }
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
  const store = useChaptersTab.getState();
  if (store.busy) return;

  if (target.hasOwn) {
    store.setConfirming(true);
    return;
  }

  importChapters(target);
}

/**
 * Writes Stash's chapters into this plugin's own field.
 *
 * **Through `writeChapters`, the one that also announces (see chapters-write.ts).**
 * The announcement is what tells every surface drawing this gallery — the reader's
 * own cached list included, which otherwise keeps the chapters it read when the
 * lightbox was opened. A write that bypasses it is a write only the tab knows about.
 */
function importChapters(target: ChaptersInHand): void {
  const store = useChaptersTab.getState();
  if (store.busy) return;

  store.beginImport();
  writeChapters(target.id, target.importable, target.pages).then(
    () => {
      // The announce listener updates the copy in hand (stored/chapters/own);
      // this is only the control's own state.
      useChaptersTab.getState().finishImport(target.id);
    },
    (e: unknown) => {
      useChaptersTab.getState().finishImport(target.id);
      toast(t("mangaReader.importChaptersFailed"), "danger");
      console.error(
        "[mangaReader] could not import this gallery's chapters:",
        e
      );
    }
  );
}

/** Puts the import control away while the form is on top of the list */
export function hideImport(): void {
  cleanup();
}
