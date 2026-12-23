/**
 * Shop icon uploads: cropping an image to a 64px PNG and storing it as an asset.
 *
 * @packageDocumentation
 */
import { fetchShopIcon, uploadShopIcon } from "@/api/shop-assets";

/** Upper bound on a source image before it is decoded into an icon */
const MAX_ICON_BYTES = 10 * 1024 * 1024;

/** Upper bound on the decoded size, so a tiny file cannot exhaust the canvas */
const MAX_ICON_PIXELS = 16 * 1024 * 1024;

/** The edge of the PNG the backend stores, four times the drawn size */
const ICON_SIZE = 64;

/** Why an icon upload did not produce a stored asset. */
export type IconFailure = "read" | "upload" | "fetch";

/** Result of one icon read: a token, a failure, or null when cancelled. */
type IconOutcome = { icon: string } | { failure: IconFailure } | null;

/** Handle for an asynchronous shop icon read and upload. */
export interface IconRead {
  /** Resolves with the asset token, a failure, or null when abandoned */
  promise: Promise<IconOutcome>;
  /**
   * Abandons the read: the promise settles with null and late results are
   * ignored. A backend fetch already started is not aborted.
   */
  cancel: () => void;
}

interface IconState {
  settled: boolean;
  image: HTMLImageElement | null;
  promise: Promise<IconOutcome>;
  resolve: (result: IconOutcome) => void;
}

function makeState(): IconState {
  let settle: (result: IconOutcome) => void = () => undefined;
  const promise = new Promise<IconOutcome>((done) => {
    settle = done;
  });
  return { settled: false, image: null, promise, resolve: settle };
}

function finishRead(state: IconState, result: IconOutcome): void {
  if (state.settled) return;
  state.settled = true;
  state.resolve(result);
}

function clearImage(state: IconState): void {
  if (!state.image) return;
  state.image.onload = null;
  state.image.onerror = null;
}

function readHandle(state: IconState, extraCancel?: () => void): IconRead {
  return {
    promise: state.promise,
    cancel() {
      finishRead(state, null);
      extraCancel?.();
      clearImage(state);
    },
  };
}

function decodeAndUpload(state: IconState, dataUrl: string): void {
  if (state.settled) return;
  const image = new Image();
  state.image = image;
  image.onload = () => {
    if (state.settled) return;
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (width <= 0 || height <= 0 || width * height > MAX_ICON_PIXELS) {
      finishRead(state, { failure: "read" });
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    const context = canvas.getContext("2d");
    if (!context) {
      finishRead(state, { failure: "read" });
      return;
    }
    // **Cropped, not squashed.** A 16:9 picture drawn into a square comes out
    // stretched; taking the largest centred square out of it keeps the part
    // that reads as an icon and leaves the aspect ratio alone.
    const source = Math.min(width, height);
    const x = (width - source) / 2;
    const y = (height - source) / 2;
    context.drawImage(image, x, y, source, source, 0, 0, ICON_SIZE, ICON_SIZE);
    let png = "";
    try {
      png = canvas.toDataURL("image/png");
    } catch {
      finishRead(state, { failure: "read" });
      return;
    }
    void uploadShopIcon(png).then(
      (icon) => finishRead(state, { icon }),
      () => finishRead(state, { failure: "upload" })
    );
  };
  image.onerror = () => finishRead(state, { failure: "read" });
  image.src = dataUrl;
}

/**
 * Reads an image into a 64×64 PNG and uploads it as a shop icon.
 *
 * The image is cropped, not squashed, and re-encoded through a canvas: the
 * backend stores the PNG bytes, so only a decoded raster image ever reaches the
 * `assets` directory. A readable image that fails to upload answers `upload`
 * rather than `read`, so the editor can report the backend separately.
 *
 * @param file - Source image chosen by the user
 * @returns A handle whose promise settles with the outcome
 */
export function iconFromFile(file: File): IconRead {
  let reader: FileReader | null = null;
  const state = makeState();

  if (file.size > MAX_ICON_BYTES) {
    finishRead(state, { failure: "read" });
    return {
      promise: state.promise,
      cancel() {},
    };
  }

  reader = new FileReader();
  reader.onload = () => {
    decodeAndUpload(state, String(reader?.result || ""));
  };
  reader.onerror = () => finishRead(state, { failure: "read" });
  reader.readAsDataURL(file);

  return readHandle(state, () => {
    try {
      reader?.abort();
    } catch {
      // Already finished before the abort.
    }
  });
}

/**
 * Fetches a shop's site icon and uploads it as a shop icon.
 *
 * @param domains - Normalized shop hostnames, tried in order
 * @returns A handle whose promise settles with the outcome
 */
export function iconFromSite(domains: string[]): IconRead {
  const state = makeState();
  void fetchShopIcon(domains).then(
    (dataUrl) => decodeAndUpload(state, dataUrl),
    () => finishRead(state, { failure: "fetch" })
  );
  return readHandle(state);
}
