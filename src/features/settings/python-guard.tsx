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
import { React } from "@/ui/react";
import { SettingsGuard } from "./settings-guard";

/**
 * The explanation shown under the guard's heading.
 *
 * @param health - The backend health result
 * @param minimum - The minimum Python version to mention
 * @returns The translated explanation
 */
function guardMessage(health: BackendHealth, minimum: string): string {
  if (health.status === "missing") {
    return t("mangaTools.settings.guard.python.missing");
  }
  if (health.status === "unsupported") {
    return health.python
      ? t("mangaTools.settings.guard.python.unsupported", {
          found: health.python,
          minimum,
        })
      : t("mangaTools.settings.guard.python.unsupportedUnknown", { minimum });
  }
  return t("mangaTools.settings.guard.python.error");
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
        ? t("mangaTools.settings.guard.python.path", { path: pythonPath })
        : t("mangaTools.settings.guard.python.pathUnset");

  return (
    <SettingsGuard title={t("mangaTools.settings.guard.python.title")}>
      <div>{body}</div>
      {pathText ? <div>{pathText}</div> : null}
    </SettingsGuard>
  );
}
