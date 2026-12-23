/**
 * The shared error panel shown on the settings route while a startup
 * requirement pauses plugin features.
 *
 * @packageDocumentation
 */
import type { ReactElement, ReactNode } from "react";
import { t } from "@/i18n";
import { ErrorMessage } from "@/native/components/Shared/ErrorMessage";
import { Button } from "@/native/stash";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";

function stashSettingsUrl(): string {
  const base = document.baseURI || window.location.origin + "/";
  return new URL("settings?tab=system", base).toString();
}

/** Props for the shared settings guard panel. */
export interface SettingsGuardProps {
  /** The heading beside the warning icon. */
  title: string;
  /** Explanation rows shown under the paused line. */
  children?: ReactNode;
}

/**
 * Renders a paused-features guard with Retry and a Stash Settings link.
 *
 * @param props - The heading and explanation rows to show
 * @returns The guard panel
 */
export function SettingsGuard(props: SettingsGuardProps): ReactElement {
  return (
    <ErrorMessage message={props.title}>
      <div>{t("mangaTools.settings.guard.common.paused")}</div>
      {props.children}
      <div className="manga-tools-guard-links">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => window.location.reload()}
        >
          {t("mangaTools.settings.guard.common.retry")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          href={stashSettingsUrl()}
          target="_blank"
          rel="noreferrer"
        >
          {t("mangaTools.settings.guard.common.settings")}
        </Button>
      </div>
    </ErrorMessage>
  );
}
