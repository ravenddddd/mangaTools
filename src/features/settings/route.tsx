/**
 * The plugin's settings route, linked from the plugin card (settings-card.tsx).
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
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
  return (
    <div className="main container-fluid mt-4">
      <div className="mk-settings-page">
        <MangaToolsSettings />
      </div>
    </div>
  );
}
