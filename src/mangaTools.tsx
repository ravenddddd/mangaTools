/**
 * Manga Tools — one plugin, two halves.
 *
 * **The managing half** (`src/manage.tsx` and the features it mounts) *manages* a
 * manga library: the manga mark and the four fields that go with it (language,
 * censorship, translation group, original) as Stash custom fields, the controls
 * for them on the edit page and in the bulk dialog, the sidebar filters, the cover
 * badges, the details panel. Its own header (the top of `src/manage.tsx`) describes it in
 * full, and `features/gallery/`, `features/fields/`, `features/filters/`,
 * `features/icons/`, `features/shops/`, `features/physical/` and
 * `features/settings/` are the surfaces it is made of.
 *
 * **The reading half** (`src/features/lightbox`) *reads* one: a two-page spread view for
 * Stash's lightbox, drawn beside Stash's carousel rather than in place of it, with
 * the pages paired the way a manga is printed. Its header is the top of
 * `src/features/lightbox/reader.ts`, and `features/chapters/` is the chapter
 * list it reads.
 *
 * They are one plugin and one bundle because they keep arriving at the same
 * questions — which image is this, what order are the pages in, what does this
 * gallery say about itself — and two answers to those is the bug that takes
 * longest to find. Both halves keep their settings in the plugin's configuration
 * in Stash, so every browser shares them (see `core/settings/state.ts` and
 * `src/core/settings/reader.ts`).
 *
 * **One bundle means one load, so each half is installed inside its own guard.** A
 * Stash that cannot start the tools half — an API it does not have, a target that
 * has moved — costs the tools and not the reader, and reading is where a mistake
 * is most annoying. That guard cannot catch anything evaluated in a module *body*,
 * which is why neither half resolves Stash's API there: see `guardedBlock` in
 * `src/ui/guarded-block.ts`.
 *
 * **The Stash version and Python backend gate both halves.** Stash mounts its
 * app children after plugin scripts load, so `BackendGate` holds that first
 * mount until the startup checks report whether the server is Stash v0.32+ and
 * whether Python 3.10+ is available. When either check fails, the plugin halves
 * are never imported or installed, Stash's native pages remain untouched, and
 * the settings page shows the matching guard instead of the settings sections.
 *
 * @packageDocumentation
 */
import { installIntlBridge } from "./core/i18n-bridge";
import { requirePluginApi } from "./core/plugin-api";
import { installToastBridge } from "./ui/toast";
import { installBackendGate } from "./ui/backend-gate";
import { installSettingsRoute } from "./features/settings/route";
import { installSettingsCardLink } from "./features/settings/settings-card";
import { probeBackend } from "./api/backend-probe";
import { probeStashVersion } from "./api/stash-version";
import { setBackendHealth, type BackendHealth } from "./core/backend-health";
import { setStashVersionHealth } from "./core/stash-version-health";

// Throws if Stash has not injected its API, and that one is worth being loud
// about: it is the only failure both halves share, and a plugin that quietly did
// nothing would look like a plugin that failed to load.
requirePluginApi();

/**
 * Starts one piece of the plugin and keeps its failure from taking the rest
 * down, so a broken half, bridge or page costs only itself.
 */
function isolate(half: string, install: () => void): void {
  try {
    install();
  } catch (e) {
    console.error(
      `[mangaTools] the ${half} could not be started, so it is not on the ` +
        "page. The other half is unaffected.",
      e
    );
  }
}

// First, so the locale is set while the app's children render, not after the
// first English frame. A failure here still lets both halves start in English.
isolate("interface language", installIntlBridge);
isolate("toast bridge", installToastBridge);
isolate("settings card", installSettingsCardLink);
isolate("settings page", installSettingsRoute);
isolate("backend gate", installBackendGate);

/**
 * Turns a thrown value into the error health record the guard explains.
 *
 * @param error - The value that was thrown
 * @returns The backend health record for the failure
 */
function failureHealth(error: unknown): BackendHealth {
  return {
    status: "error",
    message: error instanceof Error ? error.message : String(error),
  };
}

/**
 * Probes Python, installs the plugin halves only when it is usable, then
 * releases the app gate. A failed probe leaves Stash's native UI running and
 * makes the settings page show the Python guard.
 */
async function startAfterBackendCheck(): Promise<void> {
  let result: BackendHealth;
  try {
    result = await probeBackend();
    if (result.status === "ok") {
      try {
        const tools = await import("./manage");
        isolate("tools half", tools.install);
        const reader = await import("./features/lightbox/reader");
        isolate("reader half", reader.install);
      } catch (e) {
        console.error(
          "[mangaTools] the Python backend answered, but the plugin UI " +
            "could not be installed:",
          e
        );
        result = failureHealth(e);
      }
    }
  } catch (e) {
    console.error("[mangaTools] the backend startup check failed:", e);
    result = failureHealth(e);
  }
  setBackendHealth(result);
}

/**
 * Checks the Stash server version before probing Python, so an unsupported
 * server never reaches an API probe it might not have.
 */
async function startAfterVersionCheck(): Promise<void> {
  const version = await probeStashVersion();
  setStashVersionHealth(version);
  if (version.status !== "ok") return;
  await startAfterBackendCheck();
}

void startAfterVersionCheck();
