/**
 * The plugin's own page: `/plugins/mangaTools`.
 *
 * A page of its own, like the sibling plugin's Discover page, so the library
 * can grow a surface that is not a tab inside a studio. Empty for now: the
 * shell and the route are what this lands, and the content comes next.
 *
 * Registered with Stash's route API at script load, the same wave as every
 * other plugin's patches (`registerRoute` is a before-patch on `PluginRoutes`).
 */
import type { ReactElement } from "react";
import { requirePluginApi } from "../core/plugin-api";
import { stringFor } from "../i18n";

export const MANGA_PAGE_PATH = "/plugins/mangaTools";

/** Registers the route; a failure is logged rather than taking the plugin down. */
export function installMangaPage(): void {
  try {
    requirePluginApi().register.route(MANGA_PAGE_PATH, MangaPage);
  } catch (error) {
    console.warn("[mangaTools] the Manga page could not be registered:", error);
  }
}

function MangaPage(): ReactElement {
  const api = requirePluginApi();
  // biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
  const React = api.React;
  const intl = api.libraries.Intl.useIntl();
  const locale = intl.locale || navigator.language;
  return (
    <div className="main container-fluid mt-4">
      <h1 className="mb-4">{stringFor(locale, "mangaPage.title")}</h1>
      <div className="mk-manga-page-empty text-center text-muted py-5">
        <p className="mb-1">{stringFor(locale, "mangaPage.empty")}</p>
        <p className="small mb-0">{stringFor(locale, "mangaPage.hint")}</p>
      </div>
    </div>
  );
}
