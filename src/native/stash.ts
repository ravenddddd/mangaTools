/**
 * The bridge the copied Stash components import instead of Stash's internals.
 *
 * Copied files change only their import lines; this is where those imports
 * point. Like the sibling plugin's bridge (`stashDiscoverLite`,
 * `src/native/stash.ts`), everything is looked up through `window.PluginApi`
 * when it is used rather than when this module loads, so a module pulled in by
 * a test (or before Stash has assigned the API) does not fail at import.
 *
 * The copied files name the Stash revision they came from — all of them are
 * `ui/v2.5` at 75b77a43143949991b9298c8727a349e92339368 (2026-12-13),
 * AGPL-3.0. Two small helpers the copies need live here too, each saying what
 * it was copied from: `useFocus` (Stash's `src/utils/focus.ts`) and `cx` (the
 * `classnames` package Stash imports).
 */
import type { ComponentType, ReactElement, ReactNode, RefObject } from "react";
import { requirePluginApi } from "@/core/plugin-api";
import { noteOnce } from "@/core/patches";
import { getLocale, resolveLocale, t } from "@/i18n";
import { React } from "@/ui/react";
import type { MangaToolsIntl } from "@/core/plugin-api";

export { React };

type AnyProps = Record<string, unknown>;
type AnyComponent = (props: AnyProps) => unknown;

interface Libraries {
  Bootstrap?: {
    Button?: AnyComponent;
    Badge?: AnyComponent;
    Collapse?: AnyComponent;
    FormControl?: AnyComponent;
    Form?: { Control?: AnyComponent; Switch?: AnyComponent };
    OverlayTrigger?: AnyComponent;
    Tooltip?: AnyComponent;
  };
  FontAwesomeSolid?: Record<string, unknown>;
  FontAwesomeRegular?: Record<string, unknown>;
}

function libraries(): Libraries | undefined {
  const api = requirePluginApi();
  return api.libraries as unknown as Libraries | undefined;
}

/**
 * The classnames helper Stash's copied components call, for the forms they
 * use — strings, and objects of name -> on.
 */
export function cx(
  ...parts: Array<string | false | null | undefined | Record<string, unknown>>
): string {
  const names: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (typeof part === "string") {
      names.push(part);
      continue;
    }
    for (const [name, on] of Object.entries(part)) {
      if (on) names.push(name);
    }
  }
  return names.join(" ");
}

/** The first available solid Font Awesome glyph among the given names. */
export function solidGlyph(...names: string[]): unknown {
  const solid = libraries()?.FontAwesomeSolid;
  for (const name of names) {
    const glyph = solid?.[name];
    if (glyph) return glyph;
  }
  return null;
}

/** A regular Font Awesome glyph, by the name Stash's imports use. */
export function regularGlyph(name: string): unknown {
  return libraries()?.FontAwesomeRegular?.[name] ?? null;
}

/**
 * Stash's `Icon` wrapper, from the components Stash has registered.
 *
 * Optional on an old Stash: a missing Icon draws nothing rather than taking
 * the component down.
 */
export function Icon(props: AnyProps): ReactElement | null {
  const api = requirePluginApi();
  const Component = api.components?.Icon as AnyComponent | undefined;
  return Component && props.icon != null
    ? React.createElement(Component as never, props as never)
    : null;
}

/** Whether Stash's `Icon` wrapper is available to draw with. */
export function hasIcon(): boolean {
  return Boolean(requirePluginApi().components?.Icon);
}

/**
 * Stash's `react-select`, from its namespace import.
 *
 * Looked up live like the other libraries; a missing one is reported once.
 */
export function resolveSelect(): ComponentType<Record<string, unknown>> | null {
  const namespace = requirePluginApi().libraries?.ReactSelect;
  const Component = namespace?.default || namespace?.Select || namespace;
  if (!Component) {
    noteOnce("react-select-missing", "react-select not available");
    return null;
  }

  return Component as ComponentType<Record<string, unknown>>;
}

/** react-bootstrap's `Button`. */
export function Button(props: AnyProps): ReactElement | null {
  const Component = libraries()?.Bootstrap?.Button;
  return Component
    ? React.createElement(Component as never, props as never)
    : null;
}

/** react-bootstrap's `Badge`. */
export function Badge(props: AnyProps): ReactElement | null {
  const Component = libraries()?.Bootstrap?.Badge;
  return Component
    ? React.createElement(Component as never, props as never)
    : null;
}

/** react-bootstrap's `Collapse`; without it the content stays visible. */
export function Collapse(props: AnyProps): ReactElement | null {
  const Component = libraries()?.Bootstrap?.Collapse;
  return Component
    ? React.createElement(Component as never, props as never)
    : React.createElement(React.Fragment, null, props.children as ReactNode);
}

/** Whether react-bootstrap exposes the tooltip pair. */
export function hasTooltip(): boolean {
  const Bootstrap = libraries()?.Bootstrap;
  return Boolean(Bootstrap?.OverlayTrigger && Bootstrap.Tooltip);
}

/** react-bootstrap's `OverlayTrigger`. */
export function OverlayTrigger(props: AnyProps): ReactElement | null {
  const Component = libraries()?.Bootstrap?.OverlayTrigger;
  return Component
    ? React.createElement(Component as never, props as never)
    : null;
}

/** react-bootstrap's `Tooltip`, with its ref forwarded. */
export const Tooltip = React.forwardRef(function Tooltip(
  props: AnyProps,
  ref: unknown
): ReactElement | null {
  const Component = libraries()?.Bootstrap?.Tooltip;
  return Component
    ? React.createElement(Component as never, { ...props, ref } as never)
    : null;
});

/** react-bootstrap's `Form.Switch`, looked up when rendered */
export function FormSwitch(props: AnyProps): ReactElement | null {
  const Component = libraries()?.Bootstrap?.Form?.Switch;
  return Component
    ? React.createElement(Component as never, props as never)
    : null;
}

/**
 * react-bootstrap's `FormControl`, with its ref forwarded — the copied search
 * box clears, blurs and re-focuses the input through that ref.
 */
export const FormControl = React.forwardRef(function FormControl(
  props: AnyProps,
  ref: unknown
): ReactElement | null {
  const Bootstrap = libraries()?.Bootstrap;
  const Component = Bootstrap?.FormControl ?? Bootstrap?.Form?.Control;
  return Component
    ? React.createElement(Component as never, { ...props, ref } as never)
    : null;
});

/**
 * The copied components' `useIntl`, reading the plugin's own catalogs so the
 * plugin language override reaches them too. Stash ids resolve under `native.`
 * after the plugin's own keys; a missing message returns its id.
 */
export function useIntl(): MangaToolsIntl {
  const locale = getLocale();
  return {
    locale,
    formatMessage(descriptor, values) {
      const params = values as { [name: string]: string | number } | undefined;
      const text = t(descriptor.id, params);
      if (text !== descriptor.id) return text;
      const key = `native.${descriptor.id}`;
      const native = t(key, params);
      if (native !== key) return native;
      return descriptor.defaultMessage ?? descriptor.id;
    },
    formatNumber(value: number): string {
      try {
        return new Intl.NumberFormat(resolveLocale(locale)).format(value);
      } catch {
        return String(value);
      }
    },
  };
}

/**
 * Copied from Stash, ui/v2.5/src/utils/focus.ts
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: typed against the React namespace import rather than the
 * plugin's untyped shim; `useFocusOnce` is not copied (nothing here uses it).
 */
export function useFocus(): [
  RefObject<HTMLInputElement | null>,
  (selectAll?: boolean) => void,
] {
  const htmlElRef = React.useRef<HTMLInputElement | null>(null);
  const setFocus = React.useCallback((selectAll?: boolean) => {
    const currentEl = htmlElRef.current;
    if (!currentEl) return;
    if (selectAll) currentEl.select();
    else currentEl.focus();
  }, []);
  return [htmlElRef, setFocus];
}

/** The type the copied components carry their children as. */
export type Children = ReactNode;
