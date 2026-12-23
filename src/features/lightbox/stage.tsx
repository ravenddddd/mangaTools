/**
 * The reader's pages and column rows, rendered by React inside the spread container.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React, flushSyncWork, mountRoot, type ReactRoot } from "@/ui/react";

/** One screenful's flex layer, which the slide animation moves without moving the input surface */
export const CLASS_SCREEN = "manga-reader-screen";
/** One page box in the screen modes */
export const CLASS_PAGE = "manga-reader-page";
/** One page row of the scroll column */
export const CLASS_SCROLL_PAGE = "manga-reader-scroll-page";
/** A stand-in for the column rows outside the drawn window */
export const CLASS_SCROLL_PAD = "manga-reader-scroll-pad";

/** One page rendered in the screen (single/double) mode. */
export interface ScreenPage {
  /** URL of the page image. */
  url: string;
  /** Accessible label for the page, its one-based number in the gallery. */
  alt: string;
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
  /** Discriminator for a screen view. */
  kind: "screen";
  /** The pages drawn on the screen, in reading order. */
  pages: ScreenPage[];
}

/** Stage view for continuous scroll mode. */
export interface ColumnStage {
  /** Discriminator for a column view. */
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

function PageImage(props: { src: string; alt: string; lazy?: boolean }) {
  return (
    <img
      src={props.src}
      alt={props.alt}
      decoding="async"
      loading={props.lazy ? "lazy" : undefined}
      draggable={false}
    />
  );
}

function ScreenPages(props: { pages: ScreenPage[] }) {
  return (
    <div className={CLASS_SCREEN}>
      {props.pages.map((page) => (
        <div key={page.url + ":" + page.alt} className={CLASS_PAGE}>
          <PageImage src={page.url} alt={page.alt} />
        </div>
      ))}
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
    <>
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
    </>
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
