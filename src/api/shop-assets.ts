/**
 * Shop icon files: fetching a site icon, uploading it through the Python backend
 * and asking it to prune files the saved shop list no longer references.
 *
 * The backend serves the plugin's `assets` directory and writes each upload under
 * `assets/shops/`, so the settings carry only an `asset:` path rather than the
 * encoded image.
 *
 * @packageDocumentation
 */
import { runPluginOp } from "@/api/plugin-op";
import { ASSET_PREFIX } from "@/core/assets";
import {
  isShopAssetPath,
  shopAssetPathOf,
  type Shop,
} from "@/features/shops/shop-model";

/**
 * Fetches a shop's site icon through the backend.
 *
 * @param domains - Normalized shop hostnames, tried in order
 * @returns The fetched icon as a data URI
 */
export async function fetchShopIcon(domains: string[]): Promise<string> {
  const result = await runPluginOp<{ dataUrl?: unknown } | null>({
    mode: "icon.fetch",
    domains,
  });
  const dataUrl = result?.dataUrl;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    throw new Error("the backend did not answer with an icon data URI");
  }
  return dataUrl;
}

/**
 * Uploads a data URI as a shop icon.
 *
 * @param dataUrl - Validated 64px PNG as a data URI
 * @returns The `asset:` token to store in the shop list
 */
export async function uploadShopIcon(dataUrl: string): Promise<string> {
  const result = await runPluginOp<{ path?: unknown } | null>({
    mode: "asset.upload",
    kind: "shop",
    data: dataUrl,
  });
  const path = result?.path;
  if (typeof path !== "string" || !isShopAssetPath(path)) {
    throw new Error("the backend did not answer with a shop icon path");
  }
  return ASSET_PREFIX + path;
}

/**
 * Lists the asset paths the given shops still reference.
 *
 * @param shops - Shop list in force
 * @returns Deduplicated asset paths under `shops/`
 */
export function shopIconPaths(shops: Shop[]): Set<string> {
  const paths = new Set<string>();
  for (const shop of shops) {
    const path = shopAssetPathOf(shop.icon);
    if (path) paths.add(path);
  }
  return paths;
}

/**
 * Asks the backend to remove unreferenced uploaded shop icons.
 *
 * @param shops - Shop list in force; its asset paths are kept
 * @returns Resolves when the backend has finished pruning.
 */
export async function pruneShopIcons(shops: Shop[]): Promise<void> {
  await runPluginOp({
    mode: "asset.prune",
    kind: "shop",
    keep: [...shopIconPaths(shops)],
  });
}
