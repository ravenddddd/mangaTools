/**
 * A link from Stash's plugin card to the plugin's settings page. A before-patch
 * on SettingGroup splices an anchor after the manifest link, between it and
 * Enable/Disable. The group is identified by its PluginSettings child; an anchor
 * is used because "Collapsable Plugin Settings" adopts the last button as Enable.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import type { ReactElement, ReactNode } from "react";
import { noteFired, registerPatch } from "@/core/patches";
import { PLUGIN_ID } from "@/core/plugin-id";
import { requirePluginApi } from "@/core/plugin-api";
import { Icon, solidGlyph } from "@/native/stash";
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import { SETTINGS_PATH } from "./paths";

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
  return React.Children.toArray(children as never).some((child) => {
    const props = (child as { props?: Record<string, unknown> } | null)?.props;
    return props?.pluginID === PLUGIN_ID && Array.isArray(props?.settings);
  });
}

function SettingsLink(): ReactElement | null {
  useLocale();
  const NavLink = requirePluginApi().libraries.ReactRouterDOM?.NavLink;
  if (!NavLink) return null;

  const label = t("native.settings");
  return (
    <NavLink
      to={SETTINGS_PATH}
      className="btn btn-primary btn-sm"
      title={label}
    >
      <Icon icon={solidGlyph("faCog")} />
      <span>{label}</span>
    </NavLink>
  );
}

/** Rebuilds the fragment row with the link after its manifest anchor. */
function rowWithLink(topLevel: unknown): unknown {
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
