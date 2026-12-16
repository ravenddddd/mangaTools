/** Shop icon uploads: reading an image into a 32px PNG data URI. */

/**
 * Reads an image and answers a 32×32 PNG as a data URI.
 *
 * The settings are one JSON value in Stash's configuration, so an icon has to
 * *be* the bytes: there is no file of the plugin's own it could point at. 32px is
 * enough for every place it is drawn at 16px and keeps the value to a few
 * kilobytes rather than whatever the user happened to pick.
 */
export function iconFromFile(file: File, done: (icon: string) => void): void {
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const context = canvas.getContext("2d");
      if (!context) {
        done("");
        return;
      }
      // **Cropped, not squashed.** A 16:9 picture drawn into 32×32 comes out
      // stretched; taking the largest centred square out of it keeps the part
      // that reads as an icon and leaves the aspect ratio alone.
      const source = Math.min(image.naturalWidth, image.naturalHeight);
      if (source <= 0) {
        done("");
        return;
      }
      const x = (image.naturalWidth - source) / 2;
      const y = (image.naturalHeight - source) / 2;
      context.drawImage(image, x, y, source, source, 0, 0, 32, 32);
      done(canvas.toDataURL("image/png"));
    };
    image.onerror = () => done("");
    image.src = String(reader.result || "");
  };
  reader.onerror = () => done("");
  reader.readAsDataURL(file);
}
