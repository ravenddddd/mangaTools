/**
 * The plugin's own pages: `/plugins/mangaTools` and its settings.
 *
 * A page of its own, like the sibling plugin's Discover page, so the library can
 * grow a surface that is not a tab inside a studio. The default view is an empty
 * shell for now; the settings view is the settings page reached from the plugin
 * card's header link (see settings-card.tsx).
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

/**
 * **One registered route, two paths — and that is not an oversight.**
 *
 * Stash's `registerRoute` appends each route to `PluginRoutes`, which renders
 * its children as they are, outside the `<Switch>` in `App.tsx`. A React
 * Router v5 `<Route>` matches a path *prefix* unless told otherwise, so two
 * registered routes — `/plugins/mangaTools` and `/plugins/mangaTools/settings`
 * — both match the settings URL and both render, one under the other. A page
 * that wants its own sub-paths has to do the matching itself; this one
 * registers the prefix and switches inside it.
 */
export function installMangaPage(): void {
  try {
    requirePluginApi().register.route(MANGA_PAGE_PATH, MangaRoutes);
  } catch (error) {
    console.warn("[mangaTools] the Manga page could not be registered:", error);
  }
}

/**
 * The plugin's two paths, matched longest-first.
 *
 * The settings path first: in a `<Switch>` the first matching child wins, and
 * the page's path is a prefix of the settings one.
 */
function MangaRoutes(): ReactElement {
  const api = requirePluginApi();
  // biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
  const React = api.React;
  const { Switch, Route } = api.libraries.ReactRouterDOM;

  if (!Switch || !Route) {
    // A Stash without the router namespace cannot do the matching above; the
    // page still shows rather than nothing at all.
    return <MangaPage />;
  }

  return (
    <Switch>
      <Route path={MANGA_SETTINGS_PATH} component={MangaSettingsPage} />
      <Route path={MANGA_PAGE_PATH} component={MangaPage} />
    </Switch>
  );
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

/**
 * The settings page, on Stash's own settings layout: a centred column of
 * `setting-section` cards (see settings-page.tsx), with no page title above
 * them — each section's heading is an `h1`, which is what Stash's settings page
 * draws and what the sibling plugin's settings view does.
 */
function MangaSettingsPage(): ReactElement {
  // The classic JSX transform turns the elements below into React.createElement
  // and resolves `React` lexically; nothing else in this component uses it, so
  // the linter reads it as unused. Resolved here rather than at module load for
  // the same reason installMangaPage is wrapped: a missing PluginApi is logged,
  // not thrown at import.
  // biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
  const React = requirePluginApi().React;

  return (
    <div className="main container-fluid mt-4">
      <div className="mk-settings-page">
        <MangaToolsSettings />
      </div>
    </div>
  );
}
