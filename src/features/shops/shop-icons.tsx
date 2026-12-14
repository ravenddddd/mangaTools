/** Shop icons: uploaded images, presets, and the file picker. */
import { requirePluginApi } from "@/core/plugin-api";
import { shopIconUrl, shopLetter } from "./shops";
import type { Shop } from "./shop-model";

const PluginApi = requirePluginApi();

// biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
const React = PluginApi.React;

/**
 * Reads an image and answers a 32×32 PNG as a data URI.
 *
 * The settings are one JSON value in Stash's configuration, so an icon has to
 * *be* the bytes: there is no file of the plugin's own it could point at. 32px is
 * enough for both places it is drawn (a 16px head and a 15px badge) and keeps the
 * value to a few kilobytes rather than whatever the user happened to pick.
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

/** Opens the file picker; answers nothing when the picker is cancelled. */
export function pickIcon(done: (icon: string) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    iconFromFile(file, done);
  };
  input.click();
}

/**
 * A shop's icon, or the first letter of its name on the colour that name gives
 * it — the same block the badges and the link-row heads draw.
 */
export function ShopIcon(props: { shop: Shop }) {
  const src = shopIconUrl(props.shop);
  if (src) {
    return (
      <img
        className="manga-tools-shop-icon"
        src={src}
        alt=""
        draggable={false}
      />
    );
  }

  const letter = shopLetter(props.shop);
  if (!letter) return null;

  return (
    <span
      className="manga-tools-shop-letter"
      aria-hidden="true"
      style={{ backgroundColor: letter.color }}
    >
      {letter.letter}
    </span>
  );
}
