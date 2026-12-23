/**
 * Stash's own toast, reached through `PluginApi.hooks.useToast`.
 *
 * The hook is a React context consumer, so it can only run inside Stash's
 * component tree. A bridge component is patched into `App` (inside its
 * `ToastProvider`) and hands the hook's object here; the rest of the plugin
 * calls the imperative `toast()` below.
 *
 * @packageDocumentation
 */
import { prependAppChild } from "@/core/patches";
import { requirePluginApi, type MangaToolsToast } from "@/core/plugin-api";
import { React } from "@/ui/react";

type ToastVariant = "success" | "danger";

let currentToast: MangaToolsToast | null = null;

/** Patches the hook into the tree once */
export function installToastBridge(): void {
  const useToast = requirePluginApi().hooks.useToast;

  function ToastBridge(): null {
    const toastApi = useToast();
    React.useEffect(() => {
      currentToast = toastApi;
      return () => {
        if (currentToast === toastApi) currentToast = null;
      };
    }, [toastApi]);
    return null;
  }

  prependAppChild(() => React.createElement(ToastBridge, null));
}

/**
 * Shows a toast, or drops it while the bridge has not mounted yet.
 *
 * @param text - The message to show
 * @param variant - The toast style, defaulting to success
 */
export function toast(text: string, variant: ToastVariant = "success"): void {
  const delay = variant === "danger" ? 5000 : 3000;
  currentToast?.toast({ content: text, variant, delay });
}
