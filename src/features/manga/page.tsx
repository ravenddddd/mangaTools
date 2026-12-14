/**
 * The plugin's settings page, `/plugins/mangaTools/settings`.
 *
 * Reached from the plugin card's header link (settings-card.tsx). The plugin
 * mounts no page of its own under `/plugins/mangaTools`: the empty Manga page
 * and its top-bar entry were placeholders for a library view that does not
 * exist yet.
 *
 * Registered with Stash's route API at script load, the same wave as every
 * other plugin's patches (`registerRoute` is a before-patch on `PluginRoutes`).
 */
import type { ReactElement } from "react";
import { requirePluginApi } from "@/core/plugin-api";
import { MangaToolsSettings } from "@/features/settings/settings-page";
import { MANGA_SETTINGS_PATH } from "./paths";

export { MANGA_SETTINGS_PATH };

/** Registers the settings route; a failure is logged, not thrown at the page. */
export function installMangaPage(): void {
  try {
    requirePluginApi().register.route(MANGA_SETTINGS_PATH, MangaSettingsPage);
  } catch (error) {
    console.warn(
      "[mangaTools] the settings page could not be registered:",
      error
    );
  }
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
