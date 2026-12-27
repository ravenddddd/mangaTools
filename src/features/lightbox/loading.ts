/**
 * The reader's loading indicators.
 *
 * Both levels use the copied Stash `LoadingIndicator`: page-level ones are
 * rendered by the stage inside each page box, and the data-level one covers the
 * display while a chunk or the first screen is pending. While Stash is still loading
 * it has no display yet, so the overlay sits on the lightbox itself. Stash's
 * indicator fades in after 200ms, so a cached or local image never flashes a spinner.
 *
 * @packageDocumentation
 */
import { LoadingIndicator } from "@/native/components/Shared/LoadingIndicator";
import { mountRoot, React, type ReactRoot } from "@/ui/react";
import { SELECTOR_DISPLAY } from "./stash/stash-lightbox";

/** Class on the data-level loading overlay inside Stash's display area or the lightbox. */
export const CLASS_LOADING = "manga-reader-loading";

/** Class on the spinner wrapper laid over one page box while its image loads. */
export const CLASS_PAGE_SPINNER = "manga-reader-page-spinner";

/** Class on the placeholder a page box shows when its image fails. */
export const CLASS_PAGE_ERROR = "manga-reader-page-error";

interface ActiveLoading {
  lightbox: Element;
  host: HTMLElement;
  root: ReactRoot;
}

let active: ActiveLoading | null = null;

function cleanup(): void {
  if (!active) return;
  active.root.unmount();
  active.host.remove();
  active = null;
}

/**
 * Shows the data-level spinner in one lightbox, unless it is already there.
 *
 * @param lightbox - The lightbox being read
 */
export function showLoading(lightbox: Element): void {
  // Stash renders its own busy indicator in place of the display while its lightbox
  // is loading. The overlay goes on the lightbox then, so the takeover that hides
  // Stash's indicator still leaves a spinner on screen.
  const parent = lightbox.querySelector(SELECTOR_DISPLAY) || lightbox;

  if (active && active.lightbox === lightbox && active.host.isConnected) {
    if (active.host.parentElement !== parent) parent.appendChild(active.host);
    return;
  }

  cleanup();
  const host = document.createElement("div");
  host.className = CLASS_LOADING;
  parent.appendChild(host);
  const root = mountRoot(host);
  root.render(React.createElement(LoadingIndicator, { message: "" }));
  active = { lightbox, host, root };
}

/**
 * Removes the data-level spinner from one lightbox, if present.
 *
 * @param lightbox - The lightbox being read, or null when it is gone
 */
export function hideLoading(lightbox: Element | null | undefined): void {
  if (!active) return;
  if (lightbox && active.lightbox !== lightbox) return;
  cleanup();
}
