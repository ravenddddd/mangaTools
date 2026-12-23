/**
 * A tooltip for a control whose label is an icon or a mark.
 *
 * Bootstrap tooltips answer hover and focus only. On a device without a fine
 * pointer neither is reliable — iOS never focuses a tapped button, and Android
 * shows the tooltip with no hover-out to dismiss it — so the wrapper builds an
 * overlay only where `(hover: hover) and (pointer: fine)` matches and falls
 * back to the plain `title` attribute everywhere else (including the test DOM,
 * which has no `matchMedia`). The accessible name still comes from the
 * caller's `aria-label`, never from the tooltip.
 *
 * @packageDocumentation
 */
import { hasTooltip, OverlayTrigger, Tooltip } from "@/native/stash";
import { React } from "@/ui/react";
import type { ReactElement } from "react";

let queried: unknown;
let hover = false;

/** Whether this device points with a mouse or a trackpad. */
function hoverCapable(): boolean {
  if (typeof window === "undefined") return false;
  const matchMedia = window.matchMedia;
  if (matchMedia === queried) return hover;
  queried = matchMedia;
  hover = Boolean(matchMedia?.("(hover: hover) and (pointer: fine)")?.matches);
  return hover;
}

/**
 * Wraps a control with a tooltip where hover and fine pointers are available.
 *
 * @param props - Tooltip label and the control to wrap
 * @returns The wrapped control with a tooltip, or the control itself.
 */
export function Tip(props: {
  label: string;
  children: ReactElement<{ title?: string }>;
}): ReactElement {
  const id = React.useId();
  if (!props.label) return props.children;
  if (!hoverCapable() || !hasTooltip()) {
    return React.cloneElement(props.children, { title: props.label });
  }
  return (
    <OverlayTrigger overlay={<Tooltip id={id}>{props.label}</Tooltip>}>
      {props.children}
    </OverlayTrigger>
  );
}
