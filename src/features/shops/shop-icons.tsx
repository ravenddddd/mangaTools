/** Shop icon uploads: reading an image into a 32px PNG data URI. */

/** Upper bound on a source image before it is decoded into an icon */
const MAX_ICON_BYTES = 2 * 1024 * 1024;

export interface IconRead {
  /** Resolves with the data URI, or null when cancelled or unreadable */
  promise: Promise<string | null>;
  cancel: () => void;
}

/**
 * Reads an image into a 32×32 PNG data URI.
 *
 * The settings are one JSON value in Stash's configuration, so an icon has to
 * *be* the bytes: there is no file of the plugin's own it could point at. 32px is
 * enough for every place it is drawn at 16px and keeps the value to a few
 * kilobytes rather than whatever the user happened to pick.
 */
export function iconFromFile(file: File): IconRead {
  let reader: FileReader | null = null;
  let image: HTMLImageElement | null = null;
  let settled = false;
  let resolve: (icon: string | null) => void = () => undefined;
  const promise = new Promise<string | null>((done) => {
    resolve = done;
  });

  const finish = (icon: string | null) => {
    if (settled) return;
    settled = true;
    resolve(icon);
  };

  if (file.size > MAX_ICON_BYTES) {
    finish(null);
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
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const context = canvas.getContext("2d");
      if (!context) {
        finish(null);
        return;
      }
      // **Cropped, not squashed.** A 16:9 picture drawn into 32×32 comes out
      // stretched; taking the largest centred square out of it keeps the part
      // that reads as an icon and leaves the aspect ratio alone.
      const source = Math.min(image.naturalWidth, image.naturalHeight);
      if (source <= 0) {
        finish(null);
        return;
      }
      const x = (image.naturalWidth - source) / 2;
      const y = (image.naturalHeight - source) / 2;
      context.drawImage(image, x, y, source, source, 0, 0, 32, 32);
      finish(canvas.toDataURL("image/png"));
    };
    image.onerror = () => finish(null);
    image.src = String(reader?.result || "");
  };
  reader.onerror = () => finish(null);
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
