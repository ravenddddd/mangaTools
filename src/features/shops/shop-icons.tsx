/** Shop icon uploads: cropping an image to a 64px PNG and storing it as an asset. */
import { uploadShopIcon } from "@/api/shop-assets";

/** Upper bound on a source image before it is decoded into an icon */
const MAX_ICON_BYTES = 10 * 1024 * 1024;

/** Upper bound on the decoded size, so a tiny file cannot exhaust the canvas */
const MAX_ICON_PIXELS = 16 * 1024 * 1024;

/** The edge of the PNG the backend stores, four times the drawn size */
const ICON_SIZE = 64;

/** Why an icon upload did not produce a stored asset. */
export type IconFailure = "read" | "upload";

/** Result of one icon read: a token, a failure, or null when cancelled. */
type IconOutcome = { icon: string } | { failure: IconFailure } | null;

export interface IconRead {
  /** Resolves with the asset token, a failure, or null when cancelled */
  promise: Promise<IconOutcome>;
  cancel: () => void;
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
  let image: HTMLImageElement | null = null;
  let settled = false;
  let resolve: (result: IconOutcome) => void = () => undefined;
  const promise = new Promise<IconOutcome>((done) => {
    resolve = done;
  });

  const finish = (result: IconOutcome) => {
    if (settled) return;
    settled = true;
    resolve(result);
  };

  if (file.size > MAX_ICON_BYTES) {
    finish({ failure: "read" });
    return {
      promise,
      cancel() {},
    };
  }

  reader = new FileReader();
  reader.onload = () => {
    if (settled) return;
    image = new Image();
    image.onload = () => {
      if (settled || !image) return;
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (width <= 0 || height <= 0 || width * height > MAX_ICON_PIXELS) {
        finish({ failure: "read" });
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = ICON_SIZE;
      canvas.height = ICON_SIZE;
      const context = canvas.getContext("2d");
      if (!context) {
        finish({ failure: "read" });
        return;
      }
      // **Cropped, not squashed.** A 16:9 picture drawn into a square comes out
      // stretched; taking the largest centred square out of it keeps the part
      // that reads as an icon and leaves the aspect ratio alone.
      const source = Math.min(width, height);
      const x = (width - source) / 2;
      const y = (height - source) / 2;
      context.drawImage(
        image,
        x,
        y,
        source,
        source,
        0,
        0,
        ICON_SIZE,
        ICON_SIZE
      );
      let dataUrl = "";
      try {
        dataUrl = canvas.toDataURL("image/png");
      } catch {
        finish({ failure: "read" });
        return;
      }
      void uploadShopIcon(dataUrl).then(
        (icon) => finish({ icon }),
        () => finish({ failure: "upload" })
      );
    };
    image.onerror = () => finish({ failure: "read" });
    image.src = String(reader?.result || "");
  };
  reader.onerror = () => finish({ failure: "read" });
  reader.readAsDataURL(file);

  return {
    promise,
    cancel() {
      if (settled) return;
      settled = true;
      try {
        reader?.abort();
      } catch {
        // Already finished before the abort.
      }
      if (image) {
        image.onload = null;
        image.onerror = null;
      }
      resolve(null);
    },
  };
}
