// @vitest-environment jsdom
/**
 * The manga switch in the gallery toolbar: what it says, and what a click
 * writes.
 *
 * Ported from the toolbar block of `tests/sections/08-card.js`. The switch
 * portals into Stash's toolbar next to its organized button, and reads the mark
 * from the plugin's own store once it has answered — the write is deliberately
 * invisible to the Apollo cache Stash's values come from.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations, queries } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { GalleryToolbar } from "../../src/features/gallery/toolbar";
import { setEditForm } from "../../src/core/mark";
import { settings } from "../../src/core/settings";
import { t } from "../../src/i18n";

const MANGA = { "plugin.mangaTools.manga": "true" };

function toolbar() {
  document.body.innerHTML =
    '<div class="gallery-toolbar"><button class="organized-button">organized</button></div>';
  render(
    React.createElement(GalleryToolbar, {
      galleryId: "1",
      values: {},
    })
  );
  return document.querySelector(
    ".manga-tools-toolbar-host"
  ) as HTMLElement | null;
}

const toggle = () =>
  document.querySelector(".manga-tools-manga-toggle") as HTMLElement | null;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries/1");
  resetClient();
  mutations.length = 0;
  settings.icons = { ...DEFAULT_ICONS };
  settings.confirmUnmark = false;
  answers.failMutations = false;
});

describe("the toolbar switch", () => {
  it("says the gallery is manga when the store does", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    toolbar();

    expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
    expect(toggle()?.getAttribute("title")).toBe("Manga");
  });

  it("says it is not, for a gallery the store does not hold", async () => {
    await storeOf([{ id: "2", custom_fields: MANGA }]);
    toolbar();

    expect(toggle()?.getAttribute("aria-pressed")).toBe("false");
    expect(toggle()?.getAttribute("title")).toBe("Mark as manga");
  });

  it("writes the mark through the plugin's own mutation", async () => {
    await storeOf([{ id: "2", custom_fields: MANGA }]);
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const write = mutations.find((mutation) =>
      mutation.text.includes("galleryUpdate")
    );
    expect(write, "the click is a write, not only a redraw").toBeTruthy();
    expect(
      (
        write?.variables as {
          input?: { custom_fields?: { partial?: unknown } };
        }
      ).input?.custom_fields?.partial,
      "the mark goes as a partial map, so the server merges it"
    ).toStrictEqual(MANGA);
  });
});

describe("unmarking from the toolbar", () => {
  const MANGA = "plugin.mangaTools.manga";
  const LANGUAGE = "plugin.mangaTools.language";
  const CENSORSHIP = "plugin.mangaTools.censorship";

  /** Every custom-fields write the toolbar sent */
  const removals = () =>
    mutations
      .filter((mutation) => mutation.text.includes("galleryUpdate"))
      .map(
        (mutation) =>
          (
            mutation.variables as {
              input?: {
                custom_fields?: { remove?: string[]; partial?: object };
              };
            }
          ).input?.custom_fields
      );

  it("takes its own fields with it when the setting says so", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          [LANGUAGE]: "ja",
          [CENSORSHIP]: "censored",
        },
      },
    ]);
    settings.deleteOnUnmark = true;
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const sent = removals().find((fields) => fields?.remove)?.remove || [];
    expect(sent.sort(), "the mark and the values beneath it").toStrictEqual(
      [MANGA, LANGUAGE, CENSORSHIP].sort()
    );
  });

  it("takes only the mark when the setting says to keep the values", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          [LANGUAGE]: "ja",
        },
      },
    ]);
    settings.deleteOnUnmark = false;
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // A plugin that took the language off while the setting promised to keep it
    // would be destroying values it had just said it would leave alone.
    const sent = removals().find((fields) => fields?.remove)?.remove || [];
    expect(sent).toStrictEqual([MANGA]);
  });

  it("clears the open edit form, which would otherwise save the mark back", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          [LANGUAGE]: "ja",
        },
      },
    ]);
    settings.deleteOnUnmark = true;
    const written: Record<string, string>[] = [];
    setEditForm({
      galleryId: "1",
      values: { [MANGA]: "true", [LANGUAGE]: "ja" },
      onChange: (values) => written.push(values as Record<string, string>),
    });
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The form's own copy goes too: its Save sends the whole map, and one still
    // holding the mark puts it back.
    expect(written.length, "the form is told").toBeGreaterThan(0);
    const last = written[written.length - 1];
    expect(last[MANGA] ?? "").toBe("");
    expect(last[LANGUAGE] ?? "").toBe("");
  });

  it("asks the server again when the write fails", async () => {
    await storeOf([{ id: "1", custom_fields: { [MANGA]: "true" } }]);
    settings.deleteOnUnmark = true;
    answers.failMutations = true;
    toolbar();

    const before = queries.filter((query) =>
      query.text.includes("findGalleries")
    ).length;

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const after = queries.filter((query) =>
      query.text.includes("findGalleries")
    ).length;
    // The store was told the gallery is not manga before the write; the refetch is
    // what puts it right if the write never landed.
    expect(after, "the map is read again after a failed write").toBeGreaterThan(
      before
    );
  });

  it("restores the edit form fields when an unmark write fails", async () => {
    settings.deleteOnUnmark = true;
    answers.failMutations = true;
    await storeOf([
      {
        id: "1",
        custom_fields: { [MANGA]: "true", [LANGUAGE]: "ja" },
      },
    ]);
    const written: Record<string, string>[] = [];
    setEditForm({
      galleryId: "1",
      values: { [MANGA]: "true", [LANGUAGE]: "ja", other: "x" },
      onChange: (values) => written.push(values as Record<string, string>),
    });
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const last = written[written.length - 1];
    expect(last[MANGA], "the failed unmark is rolled back in the form").toBe(
      "true"
    );
    expect(last[LANGUAGE], "and its fields are restored").toBe("ja");
    expect(last.other, "while other unsaved edits are kept").toBe("x");
  });

  it("restores the edit form when a mark write fails", async () => {
    answers.failMutations = true;
    await storeOf([{ id: "2", custom_fields: { [MANGA]: "true" } }]);
    const written: Record<string, string>[] = [];
    setEditForm({
      galleryId: "1",
      values: { other: "x" },
      onChange: (values) => written.push(values as Record<string, string>),
    });
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const last = written[written.length - 1];
    expect(last[MANGA] ?? "", "the failed mark is rolled back").toBe("");
    expect(last.other, "while other unsaved edits are kept").toBe("x");
  });

  it("disables the confirmation while unmark is in flight", async () => {
    settings.confirmUnmark = true;
    await storeOf([{ id: "1", custom_fields: { [MANGA]: "true" } }]);
    toolbar();

    fireEvent.click(toggle() as HTMLElement);
    const confirm = document.querySelector(
      "x-modal-footer button.btn-danger"
    ) as HTMLButtonElement;
    expect(confirm, "the confirmation is shown").toBeTruthy();
    fireEvent.click(confirm);
    expect(confirm.disabled, "a second click is blocked while busy").toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  async function openUnmarkConfirmation(
    deleteOnUnmark: boolean
  ): Promise<string> {
    settings.confirmUnmark = true;
    settings.deleteOnUnmark = deleteOnUnmark;
    await storeOf([
      {
        id: "1",
        custom_fields: { [MANGA]: "true", [LANGUAGE]: "ja" },
      },
    ]);
    toolbar();
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div class="edit-buttons-container"><button class="edit-button"></button></div>'
    );

    fireEvent.click(toggle() as HTMLElement);
    return document.querySelector("x-modal-body")?.textContent || "";
  }

  it.each([
    {
      deleteOnUnmark: true,
      confirm: "mangaTools.fields.manga.confirm",
      unsaved: "mangaTools.fields.manga.confirmUnsavedForm",
    },
    {
      deleteOnUnmark: false,
      confirm: "mangaTools.fields.manga.confirmKeep",
      unsaved: "mangaTools.fields.manga.confirmUnsavedFormKeep",
    },
  ])("matches the confirmation to deleteOnUnmark=$deleteOnUnmark", async ({
    deleteOnUnmark,
    confirm,
    unsaved,
  }) => {
    const body = await openUnmarkConfirmation(deleteOnUnmark);
    const other = deleteOnUnmark
      ? "mangaTools.fields.manga.confirmKeep"
      : "mangaTools.fields.manga.confirm";

    expect(body).toContain(t(confirm));
    expect(body).toContain(t(unsaved));
    expect(body).not.toContain(t(other));
  });

  it("does not portal into a detached toolbar host", async () => {
    await storeOf([{ id: "1", custom_fields: { [MANGA]: "true" } }]);
    document.body.innerHTML =
      '<div class="gallery-toolbar"><span><button class="organized-button">organized</button></span></div>';
    const element = () =>
      React.createElement(GalleryToolbar, {
        galleryId: "1",
        values: {},
      });
    const view = render(element());
    const host = document.querySelector(
      ".manga-tools-toolbar-host"
    ) as HTMLElement;
    host.parentElement?.remove();

    view.rerender(element());
    expect(
      host.querySelector(".manga-tools-manga-toggle"),
      "nothing is drawn into a detached host"
    ).toBeNull();

    const toolbar = document.createElement("div");
    toolbar.className = "gallery-toolbar";
    toolbar.innerHTML =
      '<span><button class="organized-button">organized</button></span>';
    document.body.appendChild(toolbar);
    view.rerender(element());
    expect(
      document.querySelector(".manga-tools-manga-toggle"),
      "and it comes back with the toolbar"
    ).toBeTruthy();
  });
});
