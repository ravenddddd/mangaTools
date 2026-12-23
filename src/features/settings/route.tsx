/**
 * The plugin's settings route, linked from the plugin card (settings-card.tsx).
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import type { ReactElement } from "react";
import { requirePluginApi } from "@/core/plugin-api";
import { MangaToolsSettings } from "./settings-page";
import { SETTINGS_PATH } from "./paths";

/** Registers the settings route; failures are caught by the entry point's isolate. */
export function installSettingsRoute(): void {
  requirePluginApi().register.route(SETTINGS_PATH, SettingsRoute);
}

/** Mounts the settings page inside Stash's settings layout. */
function SettingsRoute(): ReactElement {
  // A page opens at the top, as Stash's own pages do. Without it, arriving
  // from the plugin card keeps the scrolled settings page's offset.
  React.useEffect(() => {
    try {
      window.scrollTo(0, 0);
    } catch {
      /* a host that cannot scroll still shows the page */
    }
  }, []);

  return (
    <div className="main container-fluid mt-4">
      <div className="mk-settings-page">
        <MangaToolsSettings />
      </div>
    </div>
  );
}
