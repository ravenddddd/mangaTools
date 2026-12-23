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
 * @param content - The App output the patch wraps; defaults to "ready"
 * @returns The rendered view and a function that re-renders the App
 */
export function renderAppGate(content: React.ReactNode = "ready") {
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
    return fn({}, content) as React.ReactElement;
  }
  const view = render(React.createElement(Host));
  return {
    ...view,
    rerenderApp: () => view.rerender(React.createElement(Host)),
  };
}
