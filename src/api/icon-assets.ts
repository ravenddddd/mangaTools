/**
 * Field icon files: uploading sanitized SVGs through the Python backend and
 * pruning files the saved icon choices no longer reference.
 *
 * @packageDocumentation
 */
import { runPluginOp } from "@/api/plugin-op";
import { ASSET_PREFIX } from "@/core/assets";
import {
  ICON_SLOTS,
  iconAssetPathOf,
  isIconAssetPath,
  type IconChoices,
} from "@/features/icons/icon-model";

/**
 * Uploads one SVG data URI as a field icon.
 *
 * @param dataUrl - SVG data URI to upload
 * @returns The `asset:` token to store in the icon setting
 */
export async function uploadFieldIcon(dataUrl: string): Promise<string> {
  const result = await runPluginOp<{ path?: unknown } | null>({
    mode: "asset.upload",
    kind: "icon",
    data: dataUrl,
  });
  const path = result?.path;
  if (typeof path !== "string" || !isIconAssetPath(path)) {
    throw new Error("the backend did not answer with an icon asset path");
  }
  return ASSET_PREFIX + path;
}

/**
 * Lists the asset paths the icon choices still reference.
 *
 * @param icons - Icon choices in force
 * @returns Deduplicated asset paths under `icons/`
 */
export function iconAssetPaths(icons: IconChoices): Set<string> {
  const paths = new Set<string>();
  for (const slot of ICON_SLOTS) {
    const path = iconAssetPathOf(icons[slot] || "");
    if (path) paths.add(path);
  }
  return paths;
}

/**
 * Asks the backend to remove unreferenced uploaded field icons.
 *
 * @param icons - Icon choices in force; their asset paths are kept
 * @returns A promise that settles when the backend operation finishes
 */
export async function pruneFieldIcons(icons: IconChoices): Promise<void> {
  await runPluginOp({
    mode: "asset.prune",
    kind: "icon",
    keep: [...iconAssetPaths(icons)],
  });
}
