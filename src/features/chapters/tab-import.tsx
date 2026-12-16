/** The Chapters tab's import control. */
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { Button } from "@/native/stash";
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
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={() => {
            const gallery = useChaptersTab.getState().inHand;
            if (gallery) importChapters(gallery);
          }}
        >
          {t("mangaReader.reimportReplace")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => useChaptersTab.getState().setConfirming(false)}
        >
          {t("mangaReader.reimportCancel")}
        </Button>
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
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={mode === "busy"}
      onClick={() => {
        const gallery = useChaptersTab.getState().inHand;
        if (gallery) askToImport(gallery);
      }}
    >
      {t(wording)}
    </Button>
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

/** Mounts the import control after Stash's container, keeping that panel's children ours. */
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
 * Imports directly when there is no own list; otherwise asks first. The own list is
 * hidden from Stash's custom-field editor, so overwriting it here is irreversible.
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

/** Writes Stash's chapters through the announcing write path (see chapters-write.ts). */
function importChapters(target: ChaptersInHand): void {
  const store = useChaptersTab.getState();
  if (store.busy) return;

  store.beginImport();
  writeChapters(target.id, target.importable, target.pages).then(
    () => {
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

/** Puts the import control away while either editor is open. */
export function hideImport(): void {
  cleanup();
}
