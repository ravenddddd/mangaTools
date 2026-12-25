/**
 * Keeps the page's scrollbar gutter reserved while Stash's lightbox hides it.
 *
 * Stash sets the body's overflow to hidden while its lightbox is open. On
 * platforms with classic scrollbars that removes the scrollbar and widens the
 * page behind the lightbox, so closing the lightbox makes the page shift when
 * the scrollbar returns. Measuring the gutter before the lightbox opens and
 * applying it as page padding keeps the width steady through the whole open
 * and close.
 *
 * @packageDocumentation
 */

const CLASS = "manga-reader-scrollbar";
const VARIABLE = "--manga-reader-scrollbar-width";
const RELEASE_FALLBACK_MS = 1000;

let lastWidth = 0;
let open = false;
let releaseObserver: MutationObserver | null = null;
let releaseTimer: number | null = null;

function isLocked(): boolean {
  return (
    document.body.style.overflow === "hidden" ||
    document.body.classList.contains("modal-open")
  );
}

function measure(): number {
  return Math.max(0, window.innerWidth - document.documentElement.clientWidth);
}

function cancelRelease(): void {
  if (releaseObserver) {
    releaseObserver.disconnect();
    releaseObserver = null;
  }
  if (releaseTimer !== null) {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
  }
}

function drop(): void {
  document.body.classList.remove(CLASS);
  document.documentElement.style.removeProperty(VARIABLE);
}

/**
 * Records the page's scrollbar width while the page is still visible.
 *
 * Called before Stash hides the page scrollbar, because once the body is
 * locked the viewport width no longer includes the gutter.
 */
export function rememberScrollbarWidth(): void {
  if (isLocked()) return;
  lastWidth = measure();
}

function hold(): void {
  rememberScrollbarWidth();
  document.documentElement.style.setProperty(VARIABLE, `${lastWidth}px`);
  document.body.classList.add(CLASS);
}

function releaseWhenRestored(): void {
  if (releaseObserver || releaseTimer !== null) return;
  const finish = (): void => {
    cancelRelease();
    drop();
  };
  if (!isLocked()) {
    finish();
    return;
  }
  releaseObserver = new MutationObserver(() => {
    if (!isLocked()) finish();
  });
  releaseObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["style", "class"],
  });
  // A lightbox torn down without Stash restoring the overflow must not keep
  // the gutter forever.
  releaseTimer = window.setTimeout(finish, RELEASE_FALLBACK_MS);
}

/**
 * Holds or releases the scrollbar gutter as Stash's lightbox appears or goes.
 *
 * @param lightbox - The mounted Stash lightbox, or null when none is present
 */
export function syncLightboxScrollbar(lightbox: Element | null): void {
  if (lightbox) {
    open = true;
    cancelRelease();
    if (!document.body.classList.contains(CLASS)) hold();
    return;
  }
  if (!open) return;
  open = false;
  if (document.body.classList.contains(CLASS)) releaseWhenRestored();
}
