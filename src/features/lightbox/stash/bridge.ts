/**
 * The bridge to Stash's lightbox: a component inside its tree, and a handle for
 * the reader half.
 *
 * **Why this has to be a React component.** The lightbox's images, its index and
 * its chapter list are React state in a context at the top of the app, and context
 * does not cross React roots — a component mounted in a root of this plugin's own
 * would see the context's *default* value and set nothing. So the way in is to be
 * rendered inside Stash's tree, which is what a patch gives us: `patch.after` on a
 * component wraps its output, and this component rides along beside it, rendering
 * nothing of its own.
 *
 * **What the handle is for.** Handing the reader's image list to the lightbox;
 * `open` below lists what is sent. See handOverChapters in reader-gallery.ts for
 * when it is done.
 *
 * Everything here is inert until the reader asks for something: the component
 * renders null, so a Stash with a thousand galleries looks exactly as it did.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import { registerPatch, resultFrom } from "@/core/patches";
import { reader } from "../reader-state";
import type { LightboxImage } from "./stash-lightbox";
import { publishImageListProps, wrapImageListFilterHook } from "./image-list";

/**
 * What the reader asks the lightbox to show: its images, and where to start.
 */
export interface OpenReaderRequest {
  /** The images to show, in the reader's order. */
  images: LightboxImage[];
  /** The total number of images in the gallery. */
  totalCount: number;
  /**
   * Where to start, for opening a lightbox that is closed. Left out when handing a
   * list to one that is already up, where the reader is looking at something and must
   * go on looking at it.
   */
  at?: number;
  /** Set when the list is the gallery's canonical path order (Chapters tab) */
  canonicalGalleryId?: string;
}

/**
 * The handles the mounted components publish, newest first.
 *
 * More than one bridge is mounted at a time — a gallery's page has a header and an
 * images tab, and either can be on screen when the lightbox is wanted — and each
 * one is a different component in Stash's tree with the same context behind it. A
 * single variable would be cleared by whichever unmounted first, so the last one
 * mounted is the one asked, and every one of them cleans up only itself.
 */
const handles: { open(request: OpenReaderRequest): void }[] = [];

/**
 * Whether a bridge is mounted. The reader asks before handing over a list.
 *
 * @returns Whether a bridge is mounted
 */
export function bridged(): boolean {
  return handles.length > 0;
}

/**
 * Asks the lightbox to show this plugin's list instead; does nothing without a bridge.
 *
 * @param request - The images to show and where to start
 */
export function openReader(request: OpenReaderRequest): void {
  handles[handles.length - 1]?.open(request);
}

/**
 * The component, which renders nothing and exists for its hook.
 */
function LightboxBridge(): null {
  const api = requirePluginApi();

  const show = api.hooks.useLightbox();
  const showRef = React.useRef(show);
  showRef.current = show;

  React.useEffect(() => {
    const mine = {
      open(request: OpenReaderRequest) {
        reader.openingCanonical = request.canonicalGalleryId
          ? {
              galleryId: request.canonicalGalleryId,
              imageId: String(request.images[request.at ?? 0]?.id ?? ""),
            }
          : null;
        showRef.current({
          images: request.images,
          // A previous paged opener may have left Stash's loading flag set
          isLoading: false,
          // One page of everything, so the lightbox never asks for another: this list
          // is the whole gallery, and a page callback would be a second way of saying
          // which images it holds. Clear whatever a paged opener (GalleryList) left.
          pages: 1,
          page: 1,
          pageCallback: undefined,
          pageSize: request.images.length,
          totalCount: request.totalCount,
          // **Only written when a place was asked for, never written out.**
          // `initialIndex` is what a lightbox that has just mounted reads to decide
          // which image to show; a handover to one that is already up — which is
          // every opening of a gallery already read once this session — must leave
          // it alone. Sending `undefined` here cleared it before Stash's own mount
          // effect could consume it, and the lightbox then opened on the first
          // image: the reader saw page one however far down the grid they clicked.
          ...(request.at === undefined ? {} : { initialIndex: request.at }),
          // **A still carousel.** Stash can open the lightbox with its slideshow
          // already running (a gallery card's preview, #7035), and that timer moves
          // Stash's own carousel — which the reader has replaced — underneath the
          // reader's screens. Sent false on every handover.
          slideshowEnabled: false,
          slideshowAutostart: false,
        });
      },
    };

    handles.push(mine);
    return () => {
      const at = handles.indexOf(mine);
      if (at !== -1) handles.splice(at, 1);
    };
  }, [api]);

  return null;
}

/**
 * The component that hands the current `ImageList` props to the list capture.
 *
 * It runs in a layout effect with the props of the render that produced them.
 * Publishing a snapshot has no React state to update, so it never causes a
 * render.
 */
function ImageListBridge({ listProps }: { listProps: unknown }): null {
  React.useLayoutEffect(() => {
    publishImageListProps(listProps);
  }, [listProps]);

  return null;
}

/**
 * Registers the bridge against a component Stash renders wherever a gallery's
 * images are.
 *
 * `ImageList` because it is the list a gallery lightbox is opened from: the one
 * place a reader can be looking at a gallery's images when the lightbox appears
 * over them. It is also a component the gallery page's Images tab, the Images
 * page and a gallery's own lightbox all pass through, so one patch covers them.
 * `HeaderImage` covers detail pages without an image list. `GalleryList` covers
 * card previews on the galleries list, which open Stash's own paged lightbox
 * (and can autostart the slideshow) without either of the other two mounted.
 *
 * `FilteredImageList` is patched `before` only to wrap its `filterHook`, where the
 * effective filter including the gallery scope exists. The wrapper keeps Stash's
 * hook identity stable and records what its query used.
 *
 * `after`, so the original output is untouched: this adds a sibling that renders
 * nothing, and a component with hooks inside it cannot be broken by a patch that
 * never calls it.
 */
export function installBridge(): void {
  const after = (...args: unknown[]) =>
    React.createElement(
      React.Fragment,
      null,
      resultFrom(args),
      React.createElement(LightboxBridge)
    );
  registerPatch("after", "ImageList", (...args: unknown[]) =>
    React.createElement(
      React.Fragment,
      null,
      resultFrom(args),
      React.createElement(LightboxBridge),
      React.createElement(ImageListBridge, { listProps: args[0] })
    )
  );
  for (const target of [
    "HeaderImage",
    "GalleryList",
    "MainNavBar.UtilityItems",
  ]) {
    registerPatch("after", target, after);
  }
  registerPatch("before", "FilteredImageList", (...args: unknown[]) => {
    const props = args[0] as { filterHook?: unknown } | undefined;
    if (!props || typeof props.filterHook !== "function") return args;

    const filterHook = wrapImageListFilterHook(
      props.filterHook as (filter: unknown) => unknown
    );
    return [{ ...props, filterHook }, ...args.slice(1)];
  });
}
