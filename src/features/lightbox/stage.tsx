/**
 * The reader's pages and column rows, rendered by React inside the spread container.
 *
 * @packageDocumentation
 */
import { React, flushSyncWork, mountRoot, type ReactRoot } from "@/ui/react";
import { useLocale } from "@/ui/use-locale";
import { t } from "@/i18n";
import { Icon, solidGlyph } from "@/native/stash";
import { LoadingIndicator } from "@/native/components/Shared/LoadingIndicator";
import { CLASS_PAGE_ERROR, CLASS_PAGE_SPINNER } from "./loading";

/** One screenful's flex layer, which the slide animation moves without moving the input surface */
export const CLASS_SCREEN = "manga-reader-screen";
/** One page box in the screen modes */
export const CLASS_PAGE = "manga-reader-page";
/** One page row of the scroll column */
export const CLASS_SCROLL_PAGE = "manga-reader-scroll-page";
/** A stand-in for the column rows outside the drawn window */
export const CLASS_SCROLL_PAD = "manga-reader-scroll-pad";
/** The single layer holding the scroll column's rows and pads */
export const CLASS_COLUMN = "manga-reader-column";

/** The untransformed extent of a screen's page boxes. */
export interface PageSpan {
  /** Span width in pixels */
  width: number;
  /** Span height in pixels when the vertical axis was measured, otherwise 0 */
  height: number;
  /** Whether every page box reported the layout sizes the measurement needed */
  complete: boolean;
}

/**
 * Measures the span of the page boxes in a screen container from layout offsets,
 * which ignore the container's transform.
 *
 * @param container - The screen container holding the page boxes
 * @param vertical - Whether to measure height as well as width
 * @returns The measured span and whether every page box was laid out
 */
export function pageSpan(container: Element, vertical = false): PageSpan {
  const pages = container.querySelectorAll<HTMLElement>("." + CLASS_PAGE);
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = 0;
  let bottom = 0;
  for (const page of pages) {
    const width = page.offsetWidth;
    const height = vertical ? page.offsetHeight : 0;
    if (!width || (vertical && !height)) {
      return { width: 0, height: 0, complete: false };
    }
    left = Math.min(left, page.offsetLeft);
    right = Math.max(right, page.offsetLeft + width);
    if (vertical) {
      top = Math.min(top, page.offsetTop);
      bottom = Math.max(bottom, page.offsetTop + height);
    }
  }
  return {
    width: right > left ? right - left : 0,
    height: vertical && bottom > top ? bottom - top : 0,
    complete: true,
  };
}

/** One page rendered in the screen (single/double) mode. */
export interface ScreenPage {
  /** URL of the page image. */
  url: string;
  /** Accessible label for the page, its one-based number in the gallery. */
  alt: string;
  /** The page's width in pixels as Stash reported it, when known. */
  width?: number;
  /** The page's height in pixels as Stash reported it, when known. */
  height?: number;
}

/** One page row rendered in continuous scroll mode. */
export interface ColumnRow {
  /** Zero-based index of the page in the gallery. */
  index: number;
  /** URL of the page image. */
  url: string;
  /** CSS aspect ratio for the row's box. */
  aspectRatio?: string;
  /** CSS width for the row's box. */
  width?: string;
  /** CSS maximum width for the row's box. */
  maxWidth?: string;
}

/** Stage view for the single and double page modes. */
export interface ScreenStage {
  /** Discriminator for this screen view. */
  kind: "screen";
  /** The pages drawn on the screen, in reading order. */
  pages: ScreenPage[];
}

/** Stage view for continuous scroll mode. */
export interface ColumnStage {
  /** Discriminator for this column view. */
  kind: "column";
  /** The page rows drawn inside the column window. */
  rows: ColumnRow[];
  /** Heights of the spacer boxes standing in for rows outside the window. */
  pads?: {
    /** Height above the drawn rows, in pixels. */
    top: number;
    /** Height below the drawn rows, in pixels. */
    bottom: number;
  };
}

/** Any stage view rendered inside the spread container. */
export type StageView = ScreenStage | ColumnStage;

/**
 * The CSS aspect ratio for page dimensions Stash reported.
 *
 * @param width - The page's width in pixels, when known
 * @param height - The page's height in pixels, when known
 * @returns The `aspect-ratio` value, or undefined when either is unknown
 */
export function pageAspectRatio(
  width?: number,
  height?: number
): string | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  return width + " / " + height;
}

/**
 * Resolves when the browser can paint this image without a second jolt.
 *
 * `decode()` rejects for an image that failed, which is a settle too — a screen
 * must never be held back by a page that is not coming. A DOM without `decode` has
 * no loading state to report, so there is nothing to wait for.
 *
 * @param image - The image element to decode
 * @returns A promise that resolves when the image has settled
 */
export function decodedImage(image: HTMLImageElement): Promise<unknown> {
  return typeof image.decode === "function"
    ? image.decode().catch(() => {})
    : Promise.resolve();
}

/** Runs `ready` once the image has finished decoding, so its first paint does
 *  not freeze the spinner that is still on screen. */
function whenDecoded(image: HTMLImageElement | null, ready: () => void): void {
  if (image) void decodedImage(image).then(ready);
  else ready();
}

type ImageStatus = "loading" | "loaded" | "failed";

function PageImage(props: { src: string; alt: string; lazy?: boolean }) {
  useLocale();
  const [settled, setSettled] = React.useState<{
    src: string;
    status: "loaded" | "failed";
  } | null>(null);
  const image = React.useRef<HTMLImageElement | null>(null);

  // A cached image is already complete before the first paint. Marking it loaded
  // in a layout effect keeps it from starting hidden for a frame; images that still
  // have to load keep the spinner until onLoad and decoding settle.
  React.useLayoutEffect(() => {
    const element = image.current;
    if (element?.complete && element.naturalWidth > 0) {
      setSettled({ src: props.src, status: "loaded" });
    }
  }, [props.src]);

  const status: ImageStatus =
    settled?.src === props.src ? settled.status : "loading";
  const imageClass =
    status === "loading"
      ? "is-loading"
      : status === "failed"
        ? "is-failed"
        : undefined;

  return (
    <>
      <img
        ref={image}
        src={props.src}
        alt={props.alt}
        decoding="async"
        loading={props.lazy ? "lazy" : undefined}
        draggable={false}
        className={imageClass}
        onLoad={() =>
          whenDecoded(image.current, () =>
            setSettled({ src: props.src, status: "loaded" })
          )
        }
        onError={() => setSettled({ src: props.src, status: "failed" })}
      />
      {status === "loading" ? (
        <span className={CLASS_PAGE_SPINNER}>
          <LoadingIndicator message="" />
        </span>
      ) : null}
      {status === "failed" ? (
        <span className={CLASS_PAGE_ERROR}>
          <Icon icon={solidGlyph("faWarning")} />
          <span>{t("mangaTools.reader.imageFailed")}</span>
        </span>
      ) : null}
    </>
  );
}

function ScreenPages(props: { pages: ScreenPage[] }) {
  return (
    <div className={CLASS_SCREEN}>
      {props.pages.map((page) => {
        const aspectRatio = pageAspectRatio(page.width, page.height);
        const style: React.CSSProperties & { "--page-width"?: string } = {};
        if (aspectRatio) style.aspectRatio = aspectRatio;
        if (page.width && page.width > 0) {
          style["--page-width"] = page.width + "px";
        }
        return (
          <div
            key={page.url + ":" + page.alt}
            className={CLASS_PAGE}
            style={Object.keys(style).length > 0 ? style : undefined}
          >
            <PageImage src={page.url} alt={page.alt} />
          </div>
        );
      })}
    </div>
  );
}

function ColumnRows(props: { rows: ColumnRow[] }) {
  return (
    <>
      {props.rows.map((row) => (
        <div
          key={row.index}
          className={CLASS_SCROLL_PAGE}
          style={{
            aspectRatio: row.aspectRatio,
            width: row.width,
            maxWidth: row.maxWidth,
          }}
        >
          <PageImage src={row.url} alt={String(row.index + 1)} lazy />
        </div>
      ))}
    </>
  );
}

function ReaderStage(props: { view: StageView }) {
  const view = props.view;
  if (view.kind === "screen") return <ScreenPages pages={view.pages} />;

  return (
    <div className={CLASS_COLUMN}>
      {view.pads ? (
        <div
          className={CLASS_SCROLL_PAD}
          style={{ height: view.pads.top + "px" }}
        />
      ) : null}
      <ColumnRows rows={view.rows} />
      {view.pads ? (
        <div
          className={CLASS_SCROLL_PAD}
          style={{ height: view.pads.bottom + "px" }}
        />
      ) : null}
    </div>
  );
}

let active: { container: HTMLElement; root: ReactRoot } | null = null;

/**
 * Mounts the root on the reader's container, or reuses the one already there.
 *
 * @param container - The reader's spread container element
 * @returns The mounted React root
 */
export function mountStage(container: HTMLElement): ReactRoot {
  if (active?.container === container) return active.root;
  unmountStage();
  const root = mountRoot(container);
  active = { container, root };
  return root;
}

/** Unmounts the active reader stage root. */
export function unmountStage(): void {
  if (!active) return;
  active.root.unmount();
  active = null;
}

/**
 * Replaces what the container shows.
 *
 * Synchronous, because callers read layout and set scroll positions immediately after
 * changing the screen or the column window.
 *
 * @param container - The reader's spread container element
 * @param view - Stage view to render
 */
export function renderStage(container: HTMLElement, view: StageView): void {
  const root = mountStage(container);
  flushSyncWork(() => root.render(<ReaderStage view={view} />));
}
