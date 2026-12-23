/**
 * The gallery page's Chapters tab takeover.
 *
 * Watches the document, takes over Stash's panel and Create button, and mounts a
 * React root for the rows and editors.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import { Button } from "@/native/stash";
import { React } from "@/ui/react";
import { keysBelongTo } from "@/ui/keyboard";
import { flushSyncWork, mountRoot } from "@/ui/react";
import type { ReactRoot } from "@/ui/react";
import { guardedBlock } from "@/ui/guarded-block";
import {
  BULK_EDIT_ID,
  BULK_HOST,
  BULK_ID,
  findPanel,
  isStashButton,
  PANE_ATTRIBUTES,
  panelShown,
  paneOf,
  placeBulkHost,
  stashButtonBefore,
} from "./tab/dom";
import { openForm } from "./tab/form";
import { ChaptersPanel } from "./tab/panel";
import { type ChaptersInHand, editorsOpen, useChaptersTab } from "./tab/store";
import { bridged } from "@/features/lightbox/stash/bridge";
import { chaptersOf } from "./chapters-source";
import { watchChapters } from "./chapters-write";
import { chapterManagementActive } from "@/core/fields";
import { changesGalleryImages } from "@/core/client";
import { watchImageLists } from "@/core/store";
import { markedInStore } from "@/core/store/store-bridge";
import {
  fetchGallery,
  galleryIdFromPath,
  pathOrder,
} from "@/features/lightbox/stash/stash-lightbox";

/** Attribute that marks Stash's Create button as intercepted */
const INTERCEPTED_ATTR = "data-manga-reader-taken";
/** Class that hides Stash's Create button while an editor is open */
const CLASS_EDITING = "manga-reader-chapters-editing";
/** Class that hides Stash's own panel children while this plugin draws the rows */
const CLASS_TAKEOVER = "manga-reader-chapters-takeover";

interface Mounted {
  panel: HTMLElement;
  /** Gallery rendered into the root, or null while the next gallery loads */
  galleryId: string | null;
  host: HTMLElement;
  root: ReactRoot;
}

let mounted: Mounted | null = null;
let bulkHost: HTMLElement | null = null;
let bulkRoot: ReactRoot | null = null;
let bulkClassName: string | null = null;
let bulkOwnerClass: string | null = null;
let pendingLoad: { id: string; refresh: boolean } | null = null;
/** A gallery whose chapters failed to load; not retried on every DOM change */
let failedGalleryId: string | null = null;
let createButton: {
  button: HTMLElement;
  listener: (event: Event) => void;
} | null = null;
let observedPane: Element | null = null;
let paneObserver: MutationObserver | null = null;

/** Watches the hidden tab pane so opening the Chapters tab starts the sync. */
function watchPaneActivation(panel: HTMLElement | null): void {
  const pane = panel ? paneOf(panel) : null;
  if (pane === observedPane) return;

  paneObserver?.disconnect();
  paneObserver = null;
  observedPane = pane;
  if (!pane || typeof MutationObserver !== "function") return;

  paneObserver = new MutationObserver(() => {
    try {
      syncChaptersTab();
    } catch (e) {
      console.error(
        "[mangaReader] the Chapters tab failed to sync when opened:",
        e
      );
    }
  });
  paneObserver.observe(pane, {
    attributes: true,
    attributeFilter: [...PANE_ATTRIBUTES],
  });
}

function BulkButtons(props: { className: string }) {
  useLocale();
  const hidden = useChaptersTab(editorsOpen);
  const hasChapters = useChaptersTab(
    (state) => (state.inHand?.chapters.length ?? 0) > 0
  );
  const buttons = [
    {
      id: BULK_ID,
      label: t("mangaTools.chapters.fromList"),
      mode: "create" as const,
      show: true,
    },
    {
      id: BULK_EDIT_ID,
      label: t("mangaTools.chapters.editAll"),
      mode: "edit" as const,
      show: hasChapters,
    },
  ];
  return (
    <>
      {buttons
        .filter((button) => button.show)
        .map((button) => (
          <Button
            key={button.id}
            type="button"
            id={button.id}
            className={props.className}
            hidden={hidden}
            onClick={(event: React.MouseEvent) => {
              event.preventDefault();
              openBulk(button.mode);
            }}
          >
            {button.label}
          </Button>
        ))}
    </>
  );
}

function cleanupBulk(): void {
  bulkRoot?.unmount();
  bulkRoot = null;
  bulkHost?.remove();
  bulkHost = null;
  bulkClassName = null;
  bulkOwnerClass = null;
}

/**
 * One pass over the document: finds the Chapters panel, renders it from the
 * gallery in hand, and fetches once per gallery. Called from the reader observer.
 */
export function syncChaptersTab(): void {
  const id = galleryIdFromPath(window.location.pathname);
  // Either reader takeover or chapter management off puts Stash's own tab back:
  // whatever this half drew there is forgotten, the same errand as leaving a page
  // with no gallery on it.
  if (!id || !chapterManagementActive()) {
    forgetChaptersTab();
    return;
  }

  // Manga only, and told by the store rather than by a query: a tab on any other
  // gallery is Stash's, untouched and unasked about.
  if (markedInStore(id) !== true) {
    forgetChaptersTab();
    return;
  }

  const panel =
    mounted && mounted.galleryId === id && hostIn(mounted.panel)
      ? mounted.panel
      : findPanel();
  if (!panel) {
    releaseDom();
    return;
  }
  // Stash keeps every tab pane mounted. A hidden Chapters tab does not need its
  // gallery read or its rows taken over until the tab is opened.
  if (!panelShown(panel)) {
    watchPaneActivation(panel);
    return;
  }
  watchPaneActivation(null);

  // Nothing to say without a way to open the lightbox: a takeover that listed
  // chapters nobody could click would be worse than Stash's own rows, which at
  // least go somewhere.
  if (!bridged()) {
    forgetChaptersTab();
    return;
  }

  const inHand = useChaptersTab.getState().inHand;
  if (inHand?.id === id) {
    render(panel, inHand);
    return;
  }
  if (pendingLoad?.id === id) return;
  if (failedGalleryId !== null && failedGalleryId !== id)
    failedGalleryId = null;
  if (failedGalleryId === id) return;

  useChaptersTab.getState().reset();
  if (mounted) mounted.galleryId = null;
  loadChapters(id, false);
}

function loadChapters(id: string, refresh: boolean): void {
  if (pendingLoad?.id === id) return;
  failedGalleryId = null;
  const load = { id, refresh };
  pendingLoad = load;
  fetchGallery(id, pathOrder(), true)
    .then((answer) => {
      if (pendingLoad !== load) return;
      pendingLoad = null;
      // Another gallery, or another page, while that was in flight.
      if (galleryIdFromPath(window.location.pathname) !== id) return;

      const state = useChaptersTab.getState();
      if (refresh && state.inHand?.id !== id) return;

      state.setGallery({
        id,
        images: answer.images,
        pages: answer.pages,
        baseChapters: chaptersOf(answer),
      });
      if (!refresh) syncChaptersTab();
    })
    .catch((e) => {
      if (pendingLoad !== load) return;
      pendingLoad = null;
      if (galleryIdFromPath(window.location.pathname) === id) {
        failedGalleryId = id;
      }
      console.error(
        "[mangaReader] could not read this gallery's chapters, so its tab is " +
          "left as Stash drew it:",
        e
      );
    });
}

/** Whether the panel still holds our root */
function hostIn(panel: HTMLElement): boolean {
  return (
    !!mounted &&
    mounted.panel === panel &&
    mounted.host.isConnected &&
    mounted.host.parentNode === panel
  );
}

/** Blocks Stash's native "n" chapter-editor shortcut while this tab is taken over. */
function blockStashChapterHotkey(event: KeyboardEvent): void {
  if (event.key.toLowerCase() !== "n") return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (keysBelongTo(event.target as HTMLElement | null)) return;
  // Canceling keydown also suppresses Mousetrap's keypress binding.
  event.preventDefault();
  event.stopPropagation();
}

function cleanupRoot(): void {
  if (!mounted) return;
  window.removeEventListener("keydown", blockStashChapterHotkey, true);
  mounted.root.unmount();
  mounted.host.remove();
  mounted.panel.classList.remove(CLASS_TAKEOVER);
  mounted = null;
}

function ensureRoot(panel: HTMLElement, galleryId: string): ReactRoot {
  if (hostIn(panel) && mounted) {
    mounted.galleryId = galleryId;
    return mounted.root;
  }

  cleanupRoot();
  // Stash's own children stay in the DOM (React still owns them); the class
  // hides them while our root draws in their place.
  panel.classList.add(CLASS_TAKEOVER);
  const host = document.createElement("div");
  host.className = "manga-reader-chapters-root";
  panel.appendChild(host);
  const root = mountRoot(host);
  mounted = { panel, galleryId, host, root };
  window.addEventListener("keydown", blockStashChapterHotkey, true);
  return root;
}

/**
 * Syncs the tab controls and mounts or redraws the panel for the gallery in hand;
 * React redraws from the store.
 */
function render(panel: HTMLElement, gallery: ChaptersInHand): void {
  const owner = stashButtonBefore(panel);
  interceptCreateButton(owner);
  ensureBulkButton(owner);
  toggleCreate(owner, !editorsOpen(useChaptersTab.getState()));

  if (mounted?.galleryId === gallery.id && hostIn(panel)) return;

  const root = ensureRoot(panel, gallery.id);
  const Guard = guardedBlock();
  flushSyncWork(() =>
    root.render(
      <Guard key={gallery.id} name="chapters tab">
        <ChaptersPanel />
      </Guard>
    )
  );
}

/**
 * Intercepts Stash's Create button so it opens this plugin's form. The listener
 * runs in the capture phase to stop React's bubbling handler; the button stays in
 * the DOM (only class-hidden while an editor is open) so `findPanel` can find it.
 */
function interceptCreateButton(button: Element | null): void {
  if (!isStashButton(button)) return;
  if (createButton?.button === button) return;

  releaseCreate();
  const listener = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    openForm(null);
  };
  button.setAttribute(INTERCEPTED_ATTR, "");
  button.addEventListener("click", listener, true);
  createButton = { button, listener };
}

function releaseCreate(): void {
  if (!createButton) return;
  createButton.button.removeAttribute(INTERCEPTED_ATTR);
  createButton.button.classList.remove(CLASS_EDITING);
  createButton.button.removeEventListener("click", createButton.listener, true);
  createButton = null;
}

/** Drops everything this half put into the page, keeping the cached gallery */
function releaseDom(): void {
  watchPaneActivation(null);
  cleanupRoot();
  cleanupBulk();
  releaseCreate();
}

/**
 * Inserts the bulk-editor button between Stash's Create and the panel, hidden while
 * an editor is open. `stashButtonBefore` steps over it when finding Stash's button.
 */
function ensureBulkButton(owner: Element | null): void {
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
    bulkHost = host;
    bulkRoot = root;
  }
  placeBulkHost(owner, bulkHost);

  const existing = bulkHost.querySelector("#" + BULK_ID);
  if (
    bulkClassName !== null &&
    bulkOwnerClass === owner.className &&
    existing
  ) {
    return;
  }
  bulkOwnerClass = owner.className;

  // Copy Stash's class list so the two buttons stay in step; Bootstrap adds `btn`,
  // and the bulk button's own `hidden` handles the editing class.
  const wanted =
    owner.className
      .split(/\s+/)
      .filter((name) => name && name !== "btn" && name !== CLASS_EDITING)
      .join(" ") + " ml-2";

  if (bulkClassName === wanted && existing) return;
  flushSyncWork(() => {
    bulkRoot?.render(<BulkButtons className={wanted} />);
  });
  bulkClassName = wanted;
}

/** Opens either bulk editor when the gallery has chapters in hand */
function openBulk(mode: "create" | "edit"): void {
  const store = useChaptersTab.getState();
  if (!store.inHand) return;
  if (mode === "edit" && store.inHand.chapters.length === 0) return;
  store.setBulk(mode);
}

/** Hides Stash's Create button while either editor is open. */
function toggleCreate(button: Element | null, shown: boolean): void {
  if (!isStashButton(button)) return;
  if (button.classList.contains(CLASS_EDITING) === !shown) return;

  button.classList.toggle(CLASS_EDITING, !shown);
}

useChaptersTab.subscribe((state) => {
  const panel = mounted?.panel;
  if (!panel) return;
  toggleCreate(stashButtonBefore(panel), !editorsOpen(state));
});

watchImageLists(({ name, variables }) => {
  if (!changesGalleryImages(name, variables?.input)) return;
  const inHand = useChaptersTab.getState().inHand;
  if (!inHand) return;
  if (galleryIdFromPath(window.location.pathname) !== inHand.id) return;
  loadChapters(inHand.id, true);
});

/** Updates the copy in hand from the list that was just written. */
watchChapters((galleryId, chapters) => {
  useChaptersTab.getState().chaptersWritten(galleryId, chapters);
});

/** Forgets the gallery in hand, for when the page it belonged to is gone */
export function forgetChaptersTab(): void {
  pendingLoad = null;
  failedGalleryId = null;
  releaseDom();
  useChaptersTab.getState().reset();
}
