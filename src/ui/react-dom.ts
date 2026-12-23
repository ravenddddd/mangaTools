/**
 * The react-dom Stash already has, for the same reason `ui/react.ts` exists.
 *
 * Third-party UI code that imports `react-dom` resolves here through the build
 * alias; `createPortal` is read from `PluginApi.ReactDOM` at call time.
 *
 * @packageDocumentation
 */
import type { ReactNode, ReactPortal } from "react";
import { pluginApi } from "@/core/plugin-api";
import { forward } from "./plugin-module";

/** Forwards react-dom's createPortal to Stash's instance.
 *
 * @param children - The node to render into the portal.
 * @param container - The DOM node to render the portal into.
 * @param key - The optional portal key.
 * @returns The React portal for the children
 */
export const createPortal = forward(
  () => pluginApi()?.ReactDOM.createPortal
) as (
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | null
) => ReactPortal;
