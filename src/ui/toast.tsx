/**
 * Stash's own toast, reached through `PluginApi.hooks.useToast`.
 *
 * The hook is a React context consumer, so it can only run inside Stash's
 * component tree. A bridge component is patched into `App` (inside its
 * `ToastProvider`) and hands the hook's object here; the rest of the plugin
 * calls the imperative `toast()` below.
 */
import { prependAppChild } from "@/core/patches";
import { requirePluginApi, type MangaToolsToast } from "@/core/plugin-api";
import { React } from "@/ui/react";

type ToastVariant = "success" | "danger";

let api: MangaToolsToast | null = null;

/**
 * Patches the hook into the tree once. A Stash without `useToast` simply gets
 * no toasts; nothing else depends on the bridge.
 */
export function installToastBridge(): void {
  try {
    const useToast = requirePluginApi().hooks?.useToast;
    if (typeof useToast !== "function") return;
    const readToast = useToast;

    function ToastBridge(): null {
      const toastApi = readToast();
      React.useEffect(() => {
        api = toastApi;
        return () => {
          if (api === toastApi) api = null;
        };
      }, [toastApi]);
      return null;
    }

    prependAppChild(() => React.createElement(ToastBridge, null));
  } catch (e) {
    console.warn("[mangaTools] toast bridge unavailable:", e);
  }
}

export function toast(text: string, variant: ToastVariant = "success"): void {
  const delay = variant === "danger" ? 5000 : 3000;
  api?.toast({ content: text, variant, delay });
}
