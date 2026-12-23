/**
 * The settings-page notice shown while Python is unavailable or too old.
 *
 * Plugin features are paused in this state, so the settings page replaces its
 * normal sections with this guard until the interpreter is fixed and the page is
 * reloaded.
 *
 * @packageDocumentation
 */
import { fetchPythonPath, MIN_PYTHON } from "@/api/backend-probe";
import type { BackendHealth } from "@/core/backend-health";
import { t } from "@/i18n";
import { ErrorMessage } from "@/native/components/Shared/ErrorMessage";
import { Button } from "@/native/stash";
import { React } from "@/ui/react";

function stashSettingsUrl(): string {
  const base = document.baseURI || window.location.origin + "/";
  return new URL("settings?tab=system", base).toString();
}

/**
 * The explanation shown under the guard's heading.
 *
 * @param health - The backend health result
 * @param minimum - The minimum Python version to mention
 * @returns The translated explanation
 */
function guardMessage(health: BackendHealth, minimum: string): string {
  if (health.status === "missing") {
    return t("mangaTools.settings.pythonGuard.missing");
  }
  if (health.status === "unsupported") {
    return health.python
      ? t("mangaTools.settings.pythonGuard.unsupported", {
          found: health.python,
          minimum,
        })
      : t("mangaTools.settings.pythonGuard.unsupportedUnknown", { minimum });
  }
  return t("mangaTools.settings.pythonGuard.error");
}

/**
 * Renders the Python unavailability guard.
 *
 * @param props - The backend health result to explain
 * @returns The guard card replacing the settings sections
 */
export function PythonGuard(props: { health: BackendHealth }) {
  const health = props.health;
  const [pythonPath, setPythonPath] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    void fetchPythonPath().then((path) => {
      if (alive) setPythonPath(path);
    });
    return () => {
      alive = false;
    };
  }, []);

  const minimum = health.minimum || MIN_PYTHON;
  const body = guardMessage(health, minimum);
  const pathText =
    pythonPath === null
      ? null
      : pythonPath
        ? t("mangaTools.settings.pythonGuard.path", { path: pythonPath })
        : t("mangaTools.settings.pythonGuard.pathUnset");

  return (
    <ErrorMessage message={t("mangaTools.settings.pythonGuard.title")}>
      <div>{t("mangaTools.settings.pythonGuard.paused")}</div>
      <div>{body}</div>
      {pathText ? <div>{pathText}</div> : null}
      <div className="manga-tools-python-guard-links">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => window.location.reload()}
        >
          {t("mangaTools.settings.pythonGuard.retry")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          href={stashSettingsUrl()}
          target="_blank"
          rel="noreferrer"
        >
          {t("mangaTools.settings.pythonGuard.settings")}
        </Button>
      </div>
    </ErrorMessage>
  );
}
