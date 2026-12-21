/**
 * Teaches the i18n module what language Stash is in.
 *
 * Stash's `IntlProvider` lives inside its React tree, so the module cannot ask
 * it directly. This patch puts a zero-size component first in `App`: it reads
 * the provider's locale while rendering — before Stash's own children — and
 * writes it into the module. The first frame therefore already has the right
 * language, and a language changed later re-renders the bridge, which then
 * announces the locale to React subscribers and to the DOM surfaces the
 * reader draws by hand.
 *
 * Stash loads its message catalog asynchronously, so the provider's locale can
 * arrive before its messages do. The announcement waits for the effect, and
 * its dependency on `formatMessage` makes it fire again when the catalog lands.
 * A Stash that does not expose `Intl` leaves the module on English rather than
 * failing to load.
 */
import { React } from "@/ui/react";
import { announceLocale, setLocale, setNativeFormatter } from "@/i18n";
import { prependAppChild } from "./patches";
import { requirePluginApi } from "./plugin-api";

export function installIntlBridge(): void {
  try {
    const api = requirePluginApi();
    const collection = api.libraries.Intl;
    if (!collection?.useIntl) return;

    function IntlBridge(): null {
      const intl = collection.useIntl();
      if (typeof intl.formatMessage === "function") {
        setNativeFormatter(intl.formatMessage);
      }
      // Always record Stash's own locale: a plugin override hides it from
      // getLocale(), so comparing against that would skip updates.
      const next = intl.locale ?? "";
      if (next) setLocale(next);

      // Deferred: at mount the listeners attach after this effect, and
      // announcing synchronously would fire before any of them exists.
      const formatMessage = intl.formatMessage;
      React.useEffect(() => {
        const timer = setTimeout(announceLocale, 0);
        return () => clearTimeout(timer);
      }, [next, formatMessage]);
      return null;
    }

    prependAppChild(() => React.createElement(IntlBridge, null));
  } catch (e) {
    console.warn("[mangaTools] i18n bridge unavailable:", e);
  }
}
