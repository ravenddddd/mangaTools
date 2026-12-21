/** The message catalogs and where their files live. */
import { readdirSync } from "node:fs";

export const CATALOG_DIR = "src/i18n/locales";
export const NATIVE_DIR = `${CATALOG_DIR}/native`;

/** Every catalog file name in the directory, sorted by locale tag. */
export function catalogFiles() {
  return readdirSync(CATALOG_DIR)
    .filter((file) => file.endsWith(".jsonc"))
    .sort();
}

/** The locale tag a catalog file name carries. */
export function localeOf(file) {
  return file.replace(/\.jsonc$/, "");
}
