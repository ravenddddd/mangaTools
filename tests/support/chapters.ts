/** Shared page fixture for the chapter identity tests. */
import type { MangaReaderPage } from "../../src/features/lightbox/layout/spreads";

/** Files, with f3 a second occurrence of image 901. */
export const PAGES: MangaReaderPage[] = [
  { id: "f1", imageId: "901", width: 1000, height: 1500 },
  { id: "f2", imageId: "902", width: 1000, height: 1500 },
  { id: "f3", imageId: "901", width: 1000, height: 1500 },
  { id: "f4", imageId: "903", width: 1000, height: 1500 },
];
