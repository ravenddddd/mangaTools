/**
 * Holds Stash's app content until the Python probe has answered.
 *
 * The probe runs at plugin script load, before Stash mounts the AppContainer
 * children. Holding those children briefly keeps the first mount consistent:
 * when the probe reports unusable Python, the tools and reader patches are never
 * installed and Stash's native pages render untouched.
 *
 * @packageDocumentation
 */
import { getBackendHealth } from "@/core/backend-health";
import { registerPatch, resultFrom } from "@/core/patches";
import { useBackendHealth } from "./use-backend-health";
import { React } from "./react";
import type { ReactElement, ReactNode } from "react";

function BackendGate(props: { children?: ReactNode }): ReactElement | null {
  const health = useBackendHealth();
  if (health.status === "unknown") return null;
  return React.createElement(React.Fragment, null, props.children);
}

/**
 * Wraps Stash's App output in the backend startup gate.
 */
export function installBackendGate(): void {
  registerPatch("after", "App", (...args: unknown[]) => {
    const result = resultFrom(args);
    if (getBackendHealth().status !== "unknown") return result;
    return React.createElement(BackendGate, null, result);
  });
}
