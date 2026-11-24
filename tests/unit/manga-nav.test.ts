// @vitest-environment jsdom
/**
 * The Manga entry in Stash's top bar: it joins MainNavBar.MenuItems once, and
 * the item it adds draws the label and a router link.
 */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { installMangaNav } from "../../src/manga/nav";
import { patches } from "./fakes/plugin-api";

describe("the Manga nav entry", () => {
  it("patches the menu once and draws the item", () => {
    installMangaNav();
    const patch = patches
      .filter((entry) => entry.target === "MainNavBar.MenuItems")
      .pop();
    expect(patch, "a before-patch on Stash's menu items").toBeTruthy();
    if (!patch) return;

    // A before hook returns the call's arguments, not its props.
    const run = patch.fn as (props: unknown) => unknown[];
    const args = run({ children: [] });
    expect(Array.isArray(args)).toBe(true);
    const first = args[0] as { children?: unknown[] };
    expect(first.children).toHaveLength(1);

    // A second pass with the entry already there changes nothing.
    const second = run(first)[0] as { children?: unknown[] };
    expect(second).toBe(first);

    render(first.children?.[0] as ReactElement);
    expect(screen.getByText("Manga")).toBeTruthy();
    expect(document.querySelector("x-nav-link")).not.toBeNull();
  });
});
