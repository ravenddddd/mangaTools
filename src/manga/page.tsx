/**
 * The plugin's own pages: `/plugins/mangaTools` and its settings.
 *
 * A page of its own, like the sibling plugin's Discover page, so the library can
 * grow a surface that is not a tab inside a studio. The default view is an empty
 * shell for now; the settings view is the settings page that used to be drawn
 * inside Stash's plugin settings (see settings-link.tsx for what is left there).
 *
 * Registered with Stash's route API at script load, the same wave as every other
 * plugin's patches (`registerRoute` is a before-patch on `PluginRoutes`).
 */
import type { ReactElement } from "react";
import { localeNow, subscribeLocale } from "../core/interface-locale";
import { requirePluginApi } from "../core/plugin-api";
import { stringFor } from "../i18n";
import { MangaToolsSettings } from "../settings/settings-page";
import { MANGA_PAGE_PATH, MANGA_SETTINGS_PATH } from "./paths";

export { MANGA_PAGE_PATH, MANGA_SETTINGS_PATH };

/** Registers both routes; a failure is logged rather than taking the plugin down. */
export function installMangaPage(): void {
  try {
    const api = requirePluginApi();
    // The settings path first: Stash's plugin routes are matched in the order
    // they were added, and the shorter path is a prefix of the longer one.
    api.register.route(MANGA_SETTINGS_PATH, MangaSettingsPage);
    api.register.route(MANGA_PAGE_PATH, MangaPage);
  } catch (error) {
    console.warn("[mangaTools] the Manga page could not be registered:", error);
  }
}

function MangaPage(): ReactElement {
  const api = requirePluginApi();
  const React = api.React;
  const [locale, setLocale] = React.useState(localeNow());
  React.useEffect(() => subscribeLocale(setLocale), []);
  const NavLink = api.libraries.ReactRouterDOM.NavLink;

  return (
    <div className="main container-fluid mt-4">
      <div className="d-flex align-items-center justify-content-between mb-4">
        <h1 className="mb-0">{stringFor(locale, "mangaPage.title")}</h1>
        {NavLink ? (
          <NavLink className="btn btn-secondary" to={MANGA_SETTINGS_PATH}>
            {stringFor(locale, "mangaPage.settings.open")}
          </NavLink>
        ) : null}
      </div>
      <div className="mk-manga-page-empty text-center text-muted py-5">
        <p className="mb-1">{stringFor(locale, "mangaPage.empty")}</p>
        <p className="small mb-0">{stringFor(locale, "mangaPage.hint")}</p>
      </div>
    </div>
  );
}

function MangaSettingsPage(): ReactElement {
  const api = requirePluginApi();
  const React = api.React;
  const [locale, setLocale] = React.useState(localeNow());
  React.useEffect(() => subscribeLocale(setLocale), []);

  return (
    <div className="main container-fluid mt-4">
      <h1 className="mb-4">{stringFor(locale, "mangaPage.settings.title")}</h1>
      <MangaToolsSettings />
    </div>
  );
}
