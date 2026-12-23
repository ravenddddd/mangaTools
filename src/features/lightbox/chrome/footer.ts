/**
 * Keeps Stash's footer image link on the image the reader is looking at.
 *
 * Stash's footer renders from the carousel's mounted index, which this half never
 * moves, so it would otherwise name the image the reader opened on. Only the image
 * link needs correcting: its text and href. The gallery link is already right,
 * because there is one gallery behind all of this.
 *
 * Corrections are made in place on Stash's own markup (a node inserted into
 * React's tree is free for React to remove), guarded by comparisons since this
 * runs on every pass. A router link navigates by the destination it was rendered
 * with, not the href in the DOM, so the click is stopped in the capture phase and
 * the browser follows the corrected href.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";

/** Marks Stash's own image link as one this plugin has claimed */
const CLAIMED = "data-manga-reader-link";

/**
 * Keeps the footer's image link on the image the reader is looking at.
 *
 * Called with the image at the front of the screen on show, which is the page the
 * lightbox's own counter would be counting if it were counting this half's position.
 * A screen with no image at all — a lightbox this plugin cannot read — leaves the
 * footer exactly as Stash drew it.
 *
 * @param lightbox - The lightbox element holding Stash's footer
 * @param image - The image at the front of the screen, or null
 */
export function syncFooter(
  lightbox: Element,
  image: LightboxImage | null
): void {
  const link = lightbox.querySelector(".Lightbox-footer-center .image-link");
  if (!link || !image) return;

  const name = titleOf(image);
  if (link.textContent !== name) link.textContent = name;

  const href = "/images/" + image.id;
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);

  if (link.getAttribute(CLAIMED) === null) {
    link.setAttribute(CLAIMED, "");
    // In the capture phase, so the router's own handler — which listens on the root
    // of Stash's React tree, on the way back up — never sees the click. Nothing is
    // prevented: the browser following the href is exactly what should happen.
    link.addEventListener("click", (event) => event.stopPropagation(), true);
  }
}

/**
 * What Stash's own footer would call this image: its title, or the file's name.
 *
 * Stash's `imageTitle` and its `fileNameFromPath`, which a plugin cannot call and does
 * not have to: the title if there is one, the last part of the *file's* path if there
 * is not, and those two words if the API never said either.
 *
 * The file's path, not `paths.image`: that one is a URL, and on this Stash it ends
 * `…/image?t=1789301578`, which is what the footer said for a while — the last part
 * of a URL read as if it were the name of a file. A name comes from the file, and
 * the file is `visual_files`.
 */
function titleOf(image: LightboxImage): string {
  if (image.title) return image.title;

  const path = image.visual_files?.[0]?.path || "";
  // Everything up to the last separator, either kind: Stash's own regex, so a path
  // from a Windows library names the file the same way a Linux one does.
  return path
    ? path.replace(/^.*[\\/]/, "")
    : t("mangaTools.reader.footer.noFileName");
}
