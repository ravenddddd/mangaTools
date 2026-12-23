/**
 * The settings-page notice shown while the Stash server is older than the
 * plugin supports, or its version could not be read.
 *
 * @packageDocumentation
 */
import { MIN_STASH_VERSION } from "@/api/stash-version";
import type { StashVersionHealth } from "@/core/stash-version-health";
import { t } from "@/i18n";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { SettingsGuard } from "./settings-guard";

/**
 * Renders the Stash version guard.
 *
 * @param props - The Stash version health result to explain
 * @returns The guard panel replacing the settings sections
 */
export function StashVersionGuard(props: { health: StashVersionHealth }) {
  const health = props.health;
  const body =
    health.status === "unsupported"
      ? t("mangaTools.settings.guard.stashVersion.unsupported", {
          found: health.version,
          minimum: MIN_STASH_VERSION,
        })
      : t("mangaTools.settings.guard.stashVersion.error");

  return (
    <SettingsGuard title={t("mangaTools.settings.guard.stashVersion.title")}>
      <div>{body}</div>
    </SettingsGuard>
  );
}
