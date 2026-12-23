/**
 * A React error boundary that drops one block instead of taking the page with it.
 *
 * Built on first use rather than at module scope: a class body is evaluated where
 * it stands, so `extends React.Component` resolves the API while the bundle loads.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import type { ReactNode } from "react";

type GuardedBlockProps = { name: string; children?: ReactNode };
type GuardedBlockState = { failed: boolean };
type Guard = React.ComponentClass<GuardedBlockProps, GuardedBlockState>;

let guardedBlockClass: Guard | null = null;

/**
 * The error boundary, made once and reused. Call it from inside a render.
 *
 * @returns The error boundary component class
 */
export function guardedBlock(): Guard {
  if (guardedBlockClass) return guardedBlockClass;

  guardedBlockClass = class extends (
    React.Component<GuardedBlockProps, GuardedBlockState>
  ) {
    state = { failed: false };

    static getDerivedStateFromError() {
      return { failed: true };
    }

    componentDidCatch(error: unknown) {
      console.error(
        "[mangaTools] the " +
          this.props.name +
          " threw while rendering, so it is " +
          "not on the page. Everything else the plugin does is unaffected.",
        error
      );
    }

    render() {
      return this.state.failed ? null : this.props.children;
    }
  };

  return guardedBlockClass;
}
