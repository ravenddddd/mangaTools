// @vitest-environment jsdom
/**
 * The plugin's own page: registered at the expected path, and an empty shell
 * until it has something to show.
 */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { MANGA_PAGE_PATH, installMangaPage } from "../../src/manga/page";
import { routes } from "./fakes/plugin-api";

describe("the Manga page", () => {
  it("registers its route and draws the empty state", () => {
    installMangaPage();
    const route = routes.find((entry) => entry.path === MANGA_PAGE_PATH);
    expect(route, "the route Stash's router will mount").toBeTruthy();
    if (!route) return;

    render(createElement(route.component as never));
    expect(screen.getByText("Manga")).toBeTruthy();
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
  });
});
