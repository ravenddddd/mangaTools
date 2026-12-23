/**
 * Holds Stash's app content until the startup checks have answered.
 *
 * The version query and Python probe run at plugin script load, before Stash
 * mounts the AppContainer children. Holding those children briefly keeps the
 * first mount consistent: when either check says the plugin cannot run, the
 * tools and reader patches are never installed and Stash's native pages render
 * untouched.
 *
 * @packageDocumentation
 */
import type { BackendHealth } from "@/core/backend-health";
import type { StashVersionHealth } from "@/core/stash-version-health";
import { registerPatch, resultFrom } from "@/core/patches";
import { useBackendHealth, useStashVersionHealth } from "./health-hooks";
import { React } from "./react";
import type { ReactElement, ReactNode } from "react";

function startupPending(
  version: StashVersionHealth,
  backend: BackendHealth
): boolean {
  return (
    version.status === "unknown" ||
    (version.status === "ok" && backend.status === "unknown")
  );
}

function BackendGate(props: { children?: ReactNode }): ReactElement | null {
  const version = useStashVersionHealth();
  const backend = useBackendHealth();
  if (startupPending(version, backend)) return null;
  return React.createElement(React.Fragment, null, props.children);
}

/**
 * Wraps Stash's App output in the startup gate.
 *
 * The gate stays in place after startup settles. Returning the unwrapped
 * output on a later App render would unmount and remount the whole tree, and
 * Stash's list pages cache their local-forage loading in module state that a
 * remount can leave stuck at "loading".
 */
export function installBackendGate(): void {
  registerPatch("after", "App", (...args: unknown[]) =>
    React.createElement(BackendGate, null, resultFrom(args))
  );
}
