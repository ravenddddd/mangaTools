/**
 * Shared harness for tests that drive Stash's App startup gate.
 */
import { render } from "@testing-library/react";
import * as React from "react";
import { installBackendGate } from "../../../src/ui/backend-gate";
import { patches } from "./plugin-api";

/**
 * Installs the gate patch and renders a minimal Stash App around it.
 *
 * @returns The rendered view; its text becomes "ready" when the gate opens
 */
export function renderAppGate() {
  patches.length = 0;
  installBackendGate();
  const patch = patches.find(
    (entry) => entry.target === "App" && entry.order === "after"
  );
  if (!patch) throw new Error("BackendGate registered no App after-patch");
  const fn = patch.fn as (
    props: unknown,
    result: React.ReactNode
  ) => React.ReactNode;
  function Host() {
    return fn(
      {},
      React.createElement("span", null, "ready")
    ) as React.ReactElement;
  }
  return render(React.createElement(Host));
}
