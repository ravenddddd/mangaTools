/**
 * The interface language, as a value React re-renders on.
 *
 * Stash re-renders its tree when its own language changes, but the plugin's
 * `t()` reads the module-level locale, not a context value. A surface that
 * draws the plugin's text calls this hook so the announcement reaches it;
 * `core/i18n-bridge.ts` announces both kinds of change.
 */
import { requirePluginApi } from "../core/plugin-api";
import { getLocale, subscribeLocale } from "./index";

/** Stable across renders, so `useSyncExternalStore` does not resubscribe. */
const subscribe = (listener: () => void) => subscribeLocale(() => listener());

export function useLocale(): string {
  const React = requirePluginApi().React;
  return React.useSyncExternalStore(subscribe, getLocale, getLocale);
}
