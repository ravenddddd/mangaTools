/**
 * The Manga entry in Stash's top bar.
 *
 * Pattern from stashDiscoverLite's `features/discover/nav.tsx`: Stash renders
 * `MainNavBar.MenuItems` from a fixed list, so the entry joins it through a
 * before-patch, and the markup is the one Stash builds for a built-in item -
 * `Nav.Link as="div"` wrapping a `Button` whose element is the router's NavLink.
 * A link inside a link is invalid HTML and the parser reparents the inner one,
 * which is why the wrapper is a div and the button carries the navigation.
 */
import type { ReactElement } from "react";
import { localeNow, subscribeLocale } from "../core/interface-locale";
import { noteFired, registerPatch } from "../core/patches";
import { NS } from "../core/languages";
import { requirePluginApi } from "../core/plugin-api";
import { stringFor } from "../i18n";
import { DEFAULT_ICONS } from "../icons/icon-model";
import { IconView } from "../icons/icons";
import { MANGA_PAGE_PATH } from "./page";

type AnyProps = Record<string, unknown>;

/**
 * Registers the entry.
 *
 * A `before` hook here does not return props: Stash replaces the call's
 * *arguments* with whatever the hook returns, so the shape is
 * `[nextProps, ...rest]` (the sibling plugin wraps this as `beforeProps`). An
 * object here is passed on as if it were the argument list, and Stash's own
 * component then reads `children` off `undefined`.
 */
export function installMangaNav(): void {
  try {
    const api = requirePluginApi();
    registerPatch("before", "MainNavBar.MenuItems", ((...args: unknown[]) => {
      const props = args[0] as AnyProps | undefined;
      try {
        if (!props) return args;
        noteFired("MainNavBar.MenuItems");
        const children = api.React.Children.toArray(
          (props.children ?? []) as never
        );
        const present = children.some(
          (child) => (child as { type?: unknown } | null)?.type === MangaNavItem
        );
        if (present) return args;
        const next: AnyProps = {
          ...props,
          children: [
            ...children,
            api.React.createElement(MangaNavItem, { key: "mangaTools-nav" }),
          ],
        };
        return [next, ...args.slice(1)];
      } catch (error) {
        console.warn("[mangaTools] the Manga nav entry failed:", error);
        return args;
      }
    }) as never);
  } catch (error) {
    console.warn(
      "[mangaTools] the Manga nav entry could not be installed:",
      error
    );
  }
}

function MangaNavItem(): ReactElement | null {
  const api = requirePluginApi();
  const React = api.React;
  const [locale, setLocale] = React.useState(localeNow());
  React.useEffect(() => subscribeLocale(setLocale), []);
  const Nav = api.libraries.Bootstrap?.Nav;
  const Button = api.libraries.Bootstrap?.Button;
  const NavLink = api.libraries.ReactRouterDOM.NavLink;
  if (!Nav?.Link || !Button || !NavLink) return null;

  return (
    <Nav.Link as="div" className="col-4 col-sm-3 col-md-2 col-lg-auto">
      <Button
        as={NavLink}
        to={MANGA_PAGE_PATH}
        activeClassName="active"
        className="minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center"
      >
        <span className="nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0">
          <IconView
            value={String(NS.icons?.mark ?? DEFAULT_ICONS.mark ?? "")}
          />
        </span>
        <span>{stringFor(locale, "mangaPage.title")}</span>
      </Button>
    </Nav.Link>
  );
}
