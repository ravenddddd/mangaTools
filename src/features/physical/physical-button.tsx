/**
 * The physical-pages button in the Images tab's toolbar.
 *
 * **Why a button rather than a line of text.** The mode only does anything on an
 * unfiltered list sorted by path, ascending — three conditions the reader can
 * break without noticing, and each of which silently hands the grid back to
 * Stash's deduplicated list. A sentence saying so would be one more line to read
 * on a page that is already dense, and it would still not fix anything. A button
 * shows the state and is the fix: pressed means the mode is in force, unpressed
 * means one click puts the list in the state it needs.
 *
 * **The button only sets the filter.** physical-grid.ts rewrites the count line;
 * the tooltip reports how many pages repeat an image.
 *
 * **Fixed to path ascending.** Any other order would need an occurrence ordering
 * the pinned rules do not have: two occurrences of one image share every sort key
 * they could be given, so their order would have to be invented, and the reader's
 * chapters count in path order regardless. Ascending only is the version with no
 * invented rules in it.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { useHost } from "@/ui/use-host";
import { useLocale } from "@/ui/use-locale";
import { Tip } from "@/ui/tip";
import { requirePluginApi } from "@/core/plugin-api";
import { replaceSearch } from "@/core/location";
import { Button, Icon, solidGlyph } from "@/native/stash";

/** Stash's own end-of-toolbar control — see ListViewOptions.tsx */
const SLIDER_SELECTOR = ".filtered-list-toolbar > .zoom-slider-container";
/** This button's mount point, kept apart from the toolbar's own children */
const HOST_CLASS = "manga-tools-physical-host";

/** The handful of filter fields this module asks about */
export interface MangaToolsPhysicalFilter {
  /** Sort field Stash's list is using. */
  sortBy?: string;
  /** Sort direction; ascending is either absent or "asc". */
  sortDirection?: string;
  /** Free-text search term, absent when none is set. */
  searchTerm?: string;
  /** Active filter criteria. */
  criteria?: unknown[];
}

/**
 * Whether a list is in the state physical pages need: path order, ascending, no
 * search term, no criteria.
 *
 * The same rule `expandPhysicalPage` applies, in one place: a button that said
 * "on" while the grid showed Stash's deduplicated list would be worse than no
 * button at all.
 *
 * @param filter - The list filter to check
 * @returns True when the filter is path ascending with no search or criteria
 */
export function isPhysicalView(
  filter?: MangaToolsPhysicalFilter | null
): boolean {
  if (!filter) return false;
  if (String(filter.sortBy || "") !== "path") return false;
  if (String(filter.sortDirection || "").toUpperCase() !== "ASC") return false;
  if (filter.searchTerm) return false;
  return (filter.criteria?.length ?? 0) === 0;
}

/**
 * The query string that puts the list into physical-page view.
 *
 * **The filter is cleared and the sort is set; the UI options are kept.** Page
 * size, display mode and zoom are how the reader is looking at the list rather
 * than what is in it, and taking those away would make the button feel like a
 * reset. `sortdir` goes rather than being set to `asc`: absent means ascending for
 * everything but `date`, which is the rule Stash itself uses (see
 * `lightboxOrder`, which reproduces it for the reader).
 *
 * **Written to the URL rather than through the list's own state**, because the
 * button is not inside that component and cannot reach `setFilter`. Stash's
 * `useFilterURL` reads the query on every location change, which is the same route
 * the dialog's language card takes for Apply — and it is why `sortby` has to be
 * written explicitly: an empty query falls back to the *default* filter, which is
 * not necessarily a plain one.
 *
 * @param search - The current query string, with or without its leading "?"
 * @returns The query string that puts the list into physical-page view
 */
export function physicalQuery(search: string | undefined): string {
  const params = new URLSearchParams(search || "");
  params.delete("q");
  params.delete("c");
  params.delete("p");
  params.delete("sortdir");
  params.set("sortby", "path");
  return "?" + params.toString();
}

/**
 * How many of a gallery's pages are an image the gallery already showed.
 *
 * Occurrences minus distinct images: the number the count line cannot say, because
 * its total is the files' and its byline is Stash's.
 *
 * @param files - The gallery's files, one entry per occurrence
 * @returns How many occurrences repeat an already shown image
 */
export function repeatingPages(files?: { imageId: string }[] | null): number {
  if (!files || files.length === 0) return 0;
  const seen = new Set<string>();
  for (const file of files) seen.add(file.imageId);
  return files.length - seen.size;
}

/** The mount point, made if the toolbar is there — and null while it is not. */
function ensureHost(): HTMLElement | null {
  const slider = document.querySelector(SLIDER_SELECTOR);
  const parent = slider?.parentNode as HTMLElement | null;
  if (!slider || !parent) return null;

  let host = document.querySelector("." + HOST_CLASS) as HTMLElement | null;
  if (!host) {
    host = document.createElement("span");
    host.className = HOST_CLASS;
  }

  // A re-render may displace it; keep it directly after the slider, which is the
  // end of Stash's own list-level controls.
  if (slider.nextElementSibling !== host) {
    parent.insertBefore(host, slider.nextElementSibling);
  }

  return host;
}

/**
 * What the button says, in the reader's language.
 *
 * Two strings rather than one with two numbers in it: the repeating-page count is
 * only worth saying when it is not zero, and a catalog entry with an optional
 * clause would make every translator write two sentences to say one.
 */
function titleFor(pressed: boolean, repeats: number): string {
  if (!pressed) return t("mangaTools.gallery.physical.off");

  let text = t("mangaTools.gallery.physical.on");
  if (repeats > 0) {
    // One and many, because English needs both and this catalog has no plural
    // rules: "1 pages" in a tooltip is the kind of thing a reader notices and
    // cannot un-notice.
    text +=
      " · " +
      t(
        repeats === 1
          ? "mangaTools.gallery.physical.repeatsOne"
          : "mangaTools.gallery.physical.repeats",
        { n: repeats }
      );
  }
  return text;
}

/**
 * The button itself, mounted into the Images tab's toolbar.
 *
 * @param props - The current filter and files, whether to show, and retry hook
 * @returns The portalled button, or null while hidden or when the toolbar host is absent.
 */
export function PhysicalPagesButton(props: {
  filter?: MangaToolsPhysicalFilter | null;
  files?: { imageId: string }[] | null;
  /** Whether this list is the gallery's Images tab with the mode enabled */
  visible: boolean;
  /** Called on press to retry a failed physical list load */
  onRetry?: () => void;
}) {
  useLocale();
  const history = requirePluginApi().libraries.ReactRouterDOM.useHistory();

  // The host sits inside the toolbar rendered by the component this patch wraps.
  // Its lookup runs after the commit through useHost, so a fresh tab has the
  // toolbar in the document before the mount point is asked for.
  const host = useHost(ensureHost, props.visible);
  if (!props.visible || !host) return null;

  const pressed = isPhysicalView(props.filter) && !!props.files?.length;
  const repeats = pressed ? repeatingPages(props.files) : 0;
  const label = titleFor(pressed, repeats);

  return createPortal(
    <Tip label={label}>
      <Button
        variant="secondary"
        active={pressed}
        aria-label={label}
        aria-pressed={pressed}
        className="manga-tools-physical-button"
        onClick={() => {
          props.onRetry?.();
          replaceSearch(history, physicalQuery(history.location.search));
        }}
      >
        <Icon icon={solidGlyph("faLayerGroup")} />
      </Button>
    </Tip>,
    host
  );
}
