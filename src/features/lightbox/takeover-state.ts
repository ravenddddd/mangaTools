/** Mutable state of the reader takeover, shared by its modules. */
import type { MangaReaderTap } from "./input/touch";
import type { MangaReaderPage } from "./layout/spreads";
import { fitView } from "./layout/zoom";
import type { MangaReaderView } from "./layout/zoom";
import { readSettings } from "./settings";
import type { MangaReaderGallery, MangaReaderSettings } from "./types";

export interface MangaReaderPress {
  x: number;
  y: number;
  at: number;
}

export const reader = {
  settings: readSettings() as MangaReaderSettings,
  root: null as Element | null,
  container: null as HTMLElement | null,
  view: fitView() as MangaReaderView,
  loaded: new Map<string, MangaReaderGallery>(),
  galleryId: null as string | null,
  pageGalleryId: null as string | null,
  clickedGalleryId: null as string | null,
  gallerySource: null as "path" | "card" | "image" | null,
  askedAboutImage: {} as { [imageId: string]: boolean },
  galleriesOfImage: {} as { [imageId: string]: string | null },
  shownAt: -1,
  drawGeneration: 0,
  awaiting: -1,
  reinsers: 0,
  logged: false,
  clickRoot: null as Element | null,
  pending: null as { id: string; lightbox: Element } | null,
  counting: null as string | null,
  refreshing: 0,
  handedFor: null as { lightbox: Element; gallery: string } | null,
  place: -1,
  columnFor: null as string | null,
  columnIn: null as Element | null,
  columnPagesOf: null as MangaReaderPage[] | null,
  scrollTo: null as number | null,
  fittedWith: null as number | null,
  wheelRun: 0,
  wheelRest: null as number | null,
  dragFrom: null as {
    x: number;
    y: number;
    left: number;
    top: number;
    at: number;
  } | null,
  pressed: null as MangaReaderPress | null,
  held: false,
  touches: new Map<number, MangaReaderTap>(),
  touchDown: null as {
    x: number;
    y: number;
    at: number;
    multi: boolean;
  } | null,
  touchPan: null as { x: number; y: number } | null,
  pinch: null as {
    startZoom: number;
    startDistance: number;
    anchor: { x: number; y: number };
    view: MangaReaderView;
  } | null,
  lastTap: null as MangaReaderTap | null,
  touchAnsweredAt: 0,
  seenPath: null as string | null,
};
