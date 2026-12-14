/**
 * A link from Stash's own Settings -> Plugins card to the plugin's settings page.
 *
 * Stash draws one SettingGroup per plugin; its header row is the only strip that
 * is always visible (a plugin with settings collapses them under it), so that is
 * where the link belongs. The row has no slot for plugins, so it is taken with a
 * before-patch on SettingGroup and the link is spliced in after the manifest
 * link, between it and Enable/Disable.
 *
 * Pattern from stashDiscoverLite's features/settings-card.tsx. Identity is the
 * child `<PluginSettings pluginID=... settings=...>` rather than the heading,
 * which carries the version and moves on every release; the link is an anchor
 * rather than a button, because the "Collapsable Plugin Settings" plugin adopts
 * the last button in this row as its enable switch.
 */
import type { ReactElement, ReactNode } from "react";
import { localeNow, subscribeLocale } from "../../core/interface-locale";
import { noteFired, registerPatch } from "../../core/patches";
import { PLUGIN_ID } from "../../core/plugin-id";
import { requirePluginApi } from "../../core/plugin-api";
import { stringFor } from "../../i18n";
import { MANGA_SETTINGS_PATH } from "../manga/paths";

interface SettingGroupProps {
  topLevel?: unknown;
  children?: unknown;
  [key: string]: unknown;
}

/** Registers the row patch; a failure is logged, never thrown into the page. */
export function installSettingsCardLink(): void {
  registerPatch("before", "SettingGroup", ((...args: unknown[]) => {
    const props = args[0] as SettingGroupProps | undefined;
    try {
      if (!props || !isOurCard(props.children)) return args;
      noteFired("SettingGroup");
      // A before hook returns the call's arguments, not its props.
      return [
        { ...props, topLevel: rowWithLink(props.topLevel) },
        ...args.slice(1),
      ];
    } catch (error) {
      console.warn("[mangaTools] the settings card link failed:", error);
      return args;
    }
  }) as never);
}

/** True when the group is this plugin's card, whatever its heading says. */
function isOurCard(children: unknown): boolean {
  const api = requirePluginApi();
  return api.React.Children.toArray(children as never).some((child) => {
    const props = (child as { props?: Record<string, unknown> } | null)?.props;
    return props?.pluginID === PLUGIN_ID && Array.isArray(props?.settings);
  });
}

function SettingsLink(): ReactElement | null {
  const api = requirePluginApi();
  const React = api.React;
  const [locale, setLocale] = React.useState(localeNow());
  React.useEffect(() => subscribeLocale(setLocale), []);
  const NavLink = api.libraries.ReactRouterDOM.NavLink;
  if (!NavLink) return null;
  const Icon = api.components.Icon;
  const gear = api.libraries.FontAwesomeSolid?.faCog;

  return (
    <NavLink
      to={MANGA_SETTINGS_PATH}
      className="btn btn-primary btn-sm"
      title={stringFor(locale, "mangaPage.settings.title")}
    >
      {Icon && gear ? <Icon icon={gear} /> : null}
      <span>{stringFor(locale, "mangaPage.settings.button")}</span>
    </NavLink>
  );
}

/**
 * The native row with the link spliced in after the manifest link.
 *
 * The row is a fragment, so its children are taken apart and rebuilt rather than
 * wrapped: wrapping would put the link in front of the manifest one. A row that
 * is a single element stays whole, so its own children are never mistaken for
 * the row.
 */
function rowWithLink(topLevel: unknown): unknown {
  const api = requirePluginApi();
  const React = api.React;
  const element = topLevel as
    | { props?: { children?: unknown } }
    | null
    | undefined;
  const native = element?.props?.children;
  const children = Array.isArray(native)
    ? React.Children.toArray(native as never)
    : [topLevel];
  const linkIndex = children.findIndex((child) => {
    const props = (child as { props?: { href?: unknown } } | null)?.props;
    return typeof props?.href === "string" && props.href !== "";
  });
  const at = linkIndex >= 0 ? linkIndex + 1 : 0;
  const nodes = children as ReactNode[];
  return React.createElement(
    React.Fragment,
    null,
    ...nodes.slice(0, at),
    React.createElement(SettingsLink, { key: "mangaTools-settings" }),
    ...nodes.slice(at)
  );
}
