/**
 * The interface language, as a value React re-renders on.
 *
 * Stash re-renders its tree when its own language changes, but the plugin's
 * `t()` reads the module-level locale, not a context value. A surface that
 * draws the plugin's text calls this hook so the announcement reaches it;
 * `core/i18n-bridge.ts` announces both kinds of change.
 *
 * @packageDocumentation
 */
import { getLocale, subscribeLocale } from "@/i18n";
import { React } from "./react";

/**
 * Returns the current interface locale and re-renders when it changes.
 *
 * @returns The current interface locale
 */
export function useLocale(): string {
  return React.useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}
