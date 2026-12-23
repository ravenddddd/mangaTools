/**
 * Shared asset token helpers for files stored under the plugin's `assets`
 * directory.
 *
 * @packageDocumentation
 */

/** Prefix of an icon stored under the plugin's `assets` directory. */
export const ASSET_PREFIX = "asset:";

const ASSET_PATH_RE =
  /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

/**
 * Whether a path is a safe relative path under `assets/`.
 *
 * Each segment starts with a letter or digit and holds only letters, digits,
 * dots, underscores and hyphens: the value comes from settings, and it is
 * joined onto the plugin's asset URL.
 *
 * @param path - Relative path to check
 * @returns True when every segment is safe
 */
export function isAssetPath(path: string): boolean {
  return ASSET_PATH_RE.test(path);
}

/**
 * Reads the assets path of an `asset:` value.
 *
 * @param value - Stored asset token
 * @returns The path, or null for any other value
 */
export function assetPathOf(value: string): string | null {
  if (!value.startsWith(ASSET_PREFIX)) return null;
  const path = value.slice(ASSET_PREFIX.length);
  return isAssetPath(path) ? path : null;
}

/**
 * Reads the assets path of an `asset:` value when it lives under one folder.
 *
 * @param value - Stored asset token
 * @param folder - Required first path segment
 * @returns The path, or null when it is missing, unsafe, or elsewhere
 */
export function assetPathUnder(value: string, folder: string): string | null {
  const path = assetPathOf(value) ?? "";
  return path.startsWith(folder + "/") ? path : null;
}

/**
 * Builds the served URL for one asset path.
 *
 * @param path - Relative path under the plugin's assets directory
 * @param base - Plugin asset root, or "" when it is not known yet
 * @returns The asset URL, or "" before the asset root is known
 */
export function assetUrl(path: string, base: string): string {
  return base ? base + "assets/" + path : "";
}
