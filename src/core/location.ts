/**
 * Where the plugin is, as Stash's URL says.
 *
 * @packageDocumentation
 */
import type { MangaToolsHistory } from "./plugin-api";

/**
 * The path to act on: the browser's, which is always the current one.
 *
 * Everything path-gated in this half — the bulk dialog's rows, the edit page's
 * block, every write's gallery id — hangs off this answer. Reading the URL live
 * means it does not depend on one listener having been registered and every event
 * having arrived; the worst case is "the answer is right but nothing redrew",
 * which a route change fixes on its own because a navigation redraws the page
 * anyway.
 *
 * A Stash whose routes lived after a `#` would answer "/" and would be inert
 * rather than wrong.
 *
 * @returns The current URL's pathname, or "" when it cannot be read
 */
export function pathNow(): string {
  return window.location?.pathname || "";
}

/** Stash's "stash:location" payload, which is `Event.dispatch("location", ...)` */
export interface LocationEvent {
  /** The custom event's detail payload. */
  detail?: {
    /** Wrapper around the dispatched router data. */
    data?: {
      /** The router location being reported. */
      location?: {
        /** The path of the page the router navigated to. */
        pathname?: string;
      };
    };
  };
}

/**
 * The pathname a Stash location event names, when its payload carries one.
 *
 * @param event - The event handed to a `stash:location` listener
 * @returns The pathname, or null when the payload has none
 */
export function locationEventPathname(event: unknown): string | null {
  const pathname = (event as LocationEvent | null | undefined)?.detail?.data
    ?.location?.pathname;
  return typeof pathname === "string" ? pathname : null;
}

/**
 * Whether the page in front of the reader is about galleries.
 *
 * CustomFieldsInput is shared by the scene, performer, studio, tag and image edit
 * panels, so without a check the plugin's field would show up on every one of
 * them. The same question gates the bulk dialog's rows, which belong in the
 * *galleries* dialog — galleries, images, scenes and groups all draw the rating row
 * those rows are mounted from.
 *
 * Asked as a path **segment** rather than a prefix, because Stash scopes a gallery
 * list to whatever the reader came from: `/studios/422/galleries`,
 * `/performers/565/galleries` and `/tags/2140/galleries` are all gallery lists, and
 * a prefix test on "/galleries" answered no to every one of them — so those pages
 * got no rows and said nothing about it. `/scenes/5` and `/performers/3` have no
 * such segment, which is the case this exists to refuse.
 *
 * A gallery detail page is `/galleries/{id}` and the plain list is `/galleries`;
 * both still answer yes.
 *
 * @returns True when the current path has a "galleries" segment
 */
export function isGalleryContext(): boolean {
  return pathNow().split("/").indexOf("galleries") !== -1;
}

function galleryRoute(): { id: string; tab: string } | null {
  const m = /^\/galleries\/(\d+)(?:\/(.*))?$/.exec(pathNow());
  if (!m) return null;
  return { id: m[1], tab: (m[2] || "").replace(/\/$/, "") };
}

/**
 * The gallery id in the current URL, or "" when this is not one gallery's page.
 *
 * The detail page's toolbar belongs to a component that cannot be patched and is
 * handed no id, so the URL is the only place to read it from. isGalleryContext
 * is the same test, one segment coarser: this one needs the id, that one only
 * needs to know the plugin is on a gallery page at all.
 *
 * @returns The gallery id, or "" when the path is not a gallery detail page
 */
export function currentGalleryId(): string {
  return galleryRoute()?.id || "";
}

/**
 * The gallery id when the URL is the gallery's Images tab, or "" elsewhere.
 *
 * `/galleries/{id}/add` is the same gallery's Add panel, where currentGalleryId
 * also answers; physical pages belong only to the Images tab.
 *
 * @returns The gallery id when on the Images tab, or "" elsewhere
 */
export function currentGalleryImagesId(): string {
  const route = galleryRoute();
  return route && route.tab === "" ? route.id : "";
}

/**
 * Whether a path is a scene detail page.
 *
 * @param pathname - The page pathname to read
 * @returns True for a scene detail page
 */
export function isScenePath(pathname: string): boolean {
  return /^\/scenes\/\d+\/?$/.test(pathname);
}

/**
 * Replaces the filter's query string in the current history entry.
 *
 * Stash's list hook re-reads the URL on every location change, so this is the
 * one write path every filter surface takes.
 *
 * @param history - The history object whose current entry is replaced
 * @param search - The new query string, including its leading "?"
 */
export function replaceSearch(
  history: MangaToolsHistory,
  search: string
): void {
  history.replace(Object.assign({}, history.location, { search }));
}
