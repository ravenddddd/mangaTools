/**
 * The reader's loading indicators.
 *
 * Both levels use the copied Stash `LoadingIndicator`: page-level ones are
 * rendered by the stage inside each page box, and the data-level one covers the
 * display while a chunk or the first screen is pending. Stash's indicator fades
 * in after 200ms, so a cached or local image never flashes a spinner.
 *
 * @packageDocumentation
 */
import { LoadingIndicator } from "@/native/components/Shared/LoadingIndicator";
import { mountRoot, React, type ReactRoot } from "@/ui/react";
import { SELECTOR_DISPLAY } from "./stash/stash-lightbox";

/** Class on the data-level loading overlay inside Stash's display area. */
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
  if (active && active.lightbox === lightbox && active.host.isConnected) return;

  const display = lightbox.querySelector(SELECTOR_DISPLAY);
  if (!display) return;

  cleanup();
  const host = document.createElement("div");
  host.className = CLASS_LOADING;
  display.appendChild(host);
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
