// @vitest-environment jsdom
/**
 * The gallery page's Chapters tab, taken over.
 *
 * Ported from `tests/reader/15-chapters-tab.js`. Stash draws the tab and its
 * panel; the plugin takes Stash's own Create button over (it then opens *its*
 * form) and lists this plugin's chapters in the panel, with a bulk entry beside
 * the button. What the tab cannot do without is a bridge to the lightbox — a
 * takeover that listed chapters nobody could click would be worse than Stash's
 * own rows — so that is what the reader gives it here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import {
  answers,
  client,
  mutations,
  patches,
  queries,
  toasts,
} from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import {
  forgetChaptersTab,
  syncChaptersTab,
} from "../../src/features/chapters/chapters-tab";
import { start } from "../../src/core/store";
import { settings } from "../../src/core/settings";
import { t } from "../../src/i18n";
import { installToastBridge } from "../../src/ui/toast";
import { settle, startReader } from "../support/reader";

/**
 * Mounts the bridge the tab needs.
 *
 * On a page it rides in Stash's own tree, added by an after-patch on the image
 * list — which a test has no list to trigger. Rendering what that patch returns
 * is the same component in the same place, a bridge and nothing else.
 */
function mountBridge(): void {
  const bridge = patches
    .filter((patch) => patch.order === "after" && patch.target === "ImageList")
    .pop();
  if (!bridge) throw new Error("the bridge patch was never registered");
  const element = (bridge.fn as (...args: unknown[]) => React.ReactElement)(
    {},
    null
  );
  render(React.createElement(React.Fragment, null, element));
}

/** Mounts Stash's toast provider bridge so toast() reaches the fake */
function mountToastBridge(): void {
  installToastBridge();
  const patch = patches
    .filter((entry) => entry.order === "before" && entry.target === "App")
    .pop();
  if (!patch) throw new Error("the toast bridge patch was never registered");
  const result = (patch.fn as (...args: unknown[]) => unknown)(
    { children: null },
    null
  ) as [{ children?: React.ReactNode }];
  render(React.createElement(React.Fragment, null, result[0].children));
}

const IDS = ["401", "402", "403", "404", "405", "406", "407", "408"];
const CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [
    { title: "開幕", files: ["402", "403"], images: ["402", "403"] },
    { title: "中盤", files: ["405", "406"], images: ["405", "406"] },
  ],
});

/** Stash's chapters panel: its Create button, and the list under it */
function chaptersPanel(
  withStashRow = false,
  paneActive?: boolean
): HTMLElement {
  const wrapper = document.createElement("div");
  const inner = `
    <button type="button" class="btn btn-primary">Create Chapter</button>
    <div class="container">${
      withStashRow ? '<div class="stash-chapter-row">Stash row</div>' : ""
    }</div>`;
  wrapper.innerHTML =
    paneActive === undefined
      ? inner
      : `<div class="tab-pane fade${paneActive ? " active show" : ""}" role="tabpanel" aria-hidden="${!paneActive}">${inner}</div>`;
  document.body.appendChild(wrapper);
  return wrapper;
}

const rowTexts = (wrapper: HTMLElement) =>
  [...wrapper.querySelectorAll(".manga-reader-chapter-row")].map(
    (row) => row.textContent
  );

const galleryReads = () =>
  queries.filter((query) => query.text.includes("MangaReaderGallery")).length;

const saveButton = () =>
  [...document.querySelectorAll("form button")].find((button) =>
    (button.textContent || "").includes("Save")
  ) as HTMLElement;

const bulkEditRows = () => [
  ...document.querySelectorAll(".manga-reader-bulk-table tbody tr"),
];

const bulkEditCell = (row: Element, column: number) =>
  row.querySelector(`td:nth-child(${column}) input`) as HTMLInputElement;

const bulkEditSave = () =>
  document.querySelector("#manga-reader-bulk-edit-save") as HTMLButtonElement;

function lastWrittenChapters(): { title: string; files: string[] }[] {
  const write = mutations
    .filter((mutation) => mutation.text.includes("galleryUpdate"))
    .pop();
  const partial = (
    write?.variables as {
      input?: { custom_fields?: { partial?: Record<string, string> } };
    }
  )?.input?.custom_fields?.partial;
  const chapters = JSON.parse(partial?.["plugin.mangaTools.chapters"] || "{}")
    .chapters as Array<{ title: string; files: string[] }>;
  return chapters.map(({ title, files }) => ({ title, files }));
}

async function openTab(
  options: {
    customFields?: { [key: string]: string };
    stashChapters?: { title: string; image_index: number }[];
    toast?: boolean;
    settle?: boolean;
    beforePanel?: () => void;
    physical?: { fileId: string; imageId: string }[];
    stashRow?: boolean;
    paneActive?: boolean;
    marked?: boolean;
  } = {}
): Promise<HTMLElement> {
  if (options.toast) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mountToastBridge();
  }
  await startReader({
    galleryId: "31",
    ids: IDS,
    at: 1,
    mode: "double",
    customFields: options.customFields,
    physical: options.physical,
    marked: options.marked,
  });
  if (options.stashChapters && answers.readerGallery) {
    answers.readerGallery.chapters = options.stashChapters;
  }
  mountBridge();
  await settle();
  options.beforePanel?.();

  const wrapper = chaptersPanel(options.stashRow, options.paneActive);
  // A mutation the reader's observer sees: the tab is synced on every pass.
  document.body.appendChild(document.createElement("span"));
  if (options.settle === false) return wrapper;
  await settle();
  return wrapper;
}

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.manageChapters = true;
});

afterEach(() => {
  forgetChaptersTab();
  cleanup();
  vi.restoreAllMocks();
});

describe("a failed chapter load", () => {
  it("is not retried on every DOM change", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let attempts = 0;
    const spies: { mockRestore(): void }[] = [];
    try {
      await openTab({
        beforePanel: () => {
          const original = client.query.bind(client);
          const spy = vi
            .spyOn(client, "query")
            .mockImplementation((options) => {
              if (String(options.query).includes("MangaReaderGallery")) {
                attempts += 1;
                return Promise.reject(new Error("offline"));
              }
              return original(options);
            });
          spies.push(spy);
        },
      });
      await settle();
      const read = attempts;
      document.body.appendChild(document.createElement("span"));
      await settle();
      document.body.appendChild(document.createElement("span"));
      await settle();
      expect(attempts, "one failed attempt is enough").toBe(read);
      expect(read).toBe(1);
    } finally {
      for (const spy of spies) spy.mockRestore();
      error.mockRestore();
    }
  });
});

describe("the Chapters tab", () => {
  it("lists this plugin's chapters, and takes Stash's Create button over", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });

    const created = wrapper.querySelector("button.btn") as HTMLElement;
    expect(
      created.hasAttribute("data-manga-reader-taken"),
      "Stash's Create button now opens the plugin's form"
    ).toBe(true);
    expect(
      wrapper.querySelector("#manga-reader-chapters-bulk"),
      "with the bulk entry beside it"
    ).toBeTruthy();

    const rows = rowTexts(wrapper);
    expect(rows.length, "one row per chapter").toBe(2);
    expect(rows.join(" "), "named as the list names them").toContain("開幕");
  });

  it("clears validation errors when the form input is corrected", async () => {
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({ v: 1, chapters: [] }),
      },
    });
    fireEvent.click(wrapper.querySelector("button.btn") as HTMLElement);
    const pageInput = document.querySelector("#image_index") as HTMLElement;
    fireEvent.change(pageInput, { target: { value: "99" } });
    fireEvent.click(saveButton());
    const error = () =>
      document.querySelector(
        ".manga-reader-chapter-page .invalid-feedback"
      ) as HTMLElement;
    expect(error().textContent, "an invalid page shows an error").not.toBe("");

    fireEvent.change(pageInput, { target: { value: "2" } });
    expect(error().textContent, "correcting the page clears it").toBe("");
  });

  it("reports a taken starting page when moving a chapter", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const rows = [...wrapper.querySelectorAll(".manga-reader-chapter-row")];
    const edit = rows[0].querySelectorAll("button")[1] as HTMLElement;
    fireEvent.click(edit);
    fireEvent.change(document.querySelector("#image_index") as HTMLElement, {
      target: { value: "5" },
    });
    fireEvent.click(saveButton());
    expect(
      document.querySelector(".manga-reader-chapter-page .invalid-feedback")
        ?.textContent
    ).toBe(t("mangaTools.chapters.error.startTaken"));
  });

  it("waits until the Chapters tab is shown before reading or taking over", async () => {
    let reads = 0;
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
      settle: false,
      paneActive: false,
      beforePanel: () => {
        reads = galleryReads();
      },
    });
    await settle();

    const create = wrapper.querySelector("button.btn") as HTMLElement;
    expect(
      galleryReads() - reads,
      "no gallery read while the tab is hidden"
    ).toBe(0);
    expect(
      create.hasAttribute("data-manga-reader-taken"),
      "Stash's Create button is left alone"
    ).toBe(false);
    expect(wrapper.querySelector("#manga-reader-chapters-bulk")).toBeNull();

    const pane = wrapper.querySelector(".tab-pane") as HTMLElement;
    pane.classList.add("active", "show");
    pane.setAttribute("aria-hidden", "false");
    await settle();

    expect(galleryReads() - reads, "the gallery is read once shown").toBe(1);
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(true);
    expect(rowTexts(wrapper).length).toBe(2);
  });

  it("marks page numbers that name the same page as duplicates", async () => {
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({ v: 1, chapters: [] }),
      },
    });

    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk") as HTMLElement
    );
    fireEvent.change(document.querySelector("#chapter_list") as HTMLElement, {
      target: { value: "A\nB" },
    });
    const inputs = [
      ...document.querySelectorAll(".manga-reader-bulk-page input"),
    ] as HTMLInputElement[];
    fireEvent.change(inputs[0], { target: { value: "2" } });
    fireEvent.change(inputs[1], { target: { value: "02" } });

    const bad = [...document.querySelectorAll(".manga-reader-bulk-bad")];
    expect(bad.length).toBe(2);
    expect(
      bad.every(
        (node) =>
          node.getAttribute("role") === "img" &&
          Boolean(node.getAttribute("aria-label")) &&
          node.getAttribute("tabindex") === "0"
      )
    ).toBe(true);
    expect(
      (document.querySelector("#manga-reader-bulk-create") as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });

  it("keeps page numbers with their pasted lines as the text changes", async () => {
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({ v: 1, chapters: [] }),
      },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk") as HTMLElement
    );
    const textarea = document.querySelector("#chapter_list") as HTMLElement;
    const titleOf = (row: Element) =>
      (row.querySelector("td:nth-child(2) input") as HTMLInputElement).value;
    const pageOf = (title: string) => {
      const row = [
        ...document.querySelectorAll(".manga-reader-bulk-table tbody tr"),
      ].find((item) => titleOf(item) === title);
      return (
        row?.querySelector(".manga-reader-bulk-page input") as
          | HTMLInputElement
          | undefined
      )?.value;
    };

    fireEvent.change(textarea, { target: { value: "A\nB" } });
    const pages = [
      ...document.querySelectorAll(".manga-reader-bulk-page input"),
    ] as HTMLInputElement[];
    fireEvent.change(pages[0], { target: { value: "2" } });
    fireEvent.change(pages[1], { target: { value: "3" } });

    fireEvent.change(textarea, { target: { value: "A\nX\n- B" } });
    expect(
      [pageOf("A"), pageOf("X"), pageOf("B")],
      "reformatting a title and inserting a line keeps the page on B"
    ).toStrictEqual(["2", "", "3"]);

    fireEvent.change(textarea, { target: { value: "New\nA\nB" } });
    expect(
      [pageOf("New"), pageOf("A"), pageOf("B")],
      "an inserted line does not shift later pages"
    ).toStrictEqual(["", "2", "3"]);

    fireEvent.change(textarea, { target: { value: "New\nA edited\nB" } });
    expect(
      [pageOf("New"), pageOf("A edited"), pageOf("B")],
      "editing a title keeps its page"
    ).toStrictEqual(["", "2", "3"]);

    const rows = [
      ...document.querySelectorAll(".manga-reader-bulk-table tbody tr"),
    ];
    const editedRow = rows.find((row) => titleOf(row) === "A edited");
    const remove = editedRow?.querySelector(
      ".manga-reader-bulk-acts button:last-child"
    ) as HTMLElement;
    fireEvent.click(remove);
    fireEvent.change(textarea, { target: { value: "New\nB" } });
    expect(
      [pageOf("New"), pageOf("B")],
      "removing a row does not hand its page to the next title"
    ).toStrictEqual(["", "3"]);
  });

  it("keeps the bulk editor open and toasts a refused write", async () => {
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({ v: 1, chapters: [] }),
      },
      toast: true,
    });

    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk") as HTMLElement
    );
    fireEvent.change(document.querySelector("#chapter_list") as HTMLElement, {
      target: { value: "A" },
    });
    fireEvent.change(
      document.querySelector(".manga-reader-bulk-page input") as HTMLElement,
      { target: { value: "2" } }
    );
    answers.failMutations = true;
    fireEvent.click(
      document.querySelector("#manga-reader-bulk-create") as HTMLElement
    );
    await settle(20);

    expect(document.querySelector("#chapter_list")).toBeTruthy();
    expect(toasts.some((entry) => entry.variant === "danger")).toBe(true);
  });

  it("shows Stash's chapters without an import button, and promotes them on edit", async () => {
    const wrapper = await openTab({
      stashChapters: [{ title: "stash", image_index: 1 }],
    });

    expect(
      wrapper.querySelector(".btn.btn-secondary.btn-sm"),
      "there is no import control"
    ).toBeNull();
    expect(
      rowTexts(wrapper).join(" "),
      "Stash's chapters are read live"
    ).toContain("stash");
    expect(mutations.length, "viewing the tab writes nothing").toBe(0);

    const rows = [...wrapper.querySelectorAll(".manga-reader-chapter-row")];
    fireEvent.click(rows[0].querySelectorAll("button")[1]);
    fireEvent.change(
      document.querySelector('input[name="title"]') as HTMLElement,
      {
        target: { value: "Stash edited" },
      }
    );
    fireEvent.click(saveButton());
    await settle(20);

    const write = mutations.find((mutation) =>
      mutation.text.includes("galleryUpdate")
    );
    const partial = (
      write?.variables as {
        input?: { custom_fields?: { partial?: Record<string, string> } };
      }
    )?.input?.custom_fields?.partial;
    expect(
      JSON.parse(partial?.["plugin.mangaTools.chapters"] || "{}").chapters
    ).toStrictEqual([{ title: "Stash edited", files: IDS }]);
  });

  it("requests a gallery's chapters once while the first read is in flight", async () => {
    let before = 0;
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
      settle: false,
      beforePanel: () => {
        before = galleryReads();
      },
    });
    syncChaptersTab();
    syncChaptersTab();
    await settle();

    expect(galleryReads() - before).toBe(1);
    expect(wrapper.querySelectorAll(".manga-reader-chapter-row").length).toBe(
      2
    );
  });

  it("re-attaches to a replaced Create button while the panel stays", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const old = wrapper.querySelector("button.btn") as HTMLButtonElement;
    const fresh = old.cloneNode(true) as HTMLButtonElement;
    fresh.removeAttribute("data-manga-reader-taken");
    old.replaceWith(fresh);
    document.body.appendChild(document.createElement("span"));
    await settle();

    expect(fresh.hasAttribute("data-manga-reader-taken")).toBe(true);
    fireEvent.click(fresh);
    expect(document.querySelector('input[name="title"]')).toBeTruthy();
  });

  it("follows the lightbox takeover setting", async () => {
    settings.readerTakeover = "off";
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const create = wrapper.querySelector("button.btn") as HTMLElement;
    expect(
      create.hasAttribute("data-manga-reader-taken"),
      "Stash's own tab stays while the lightbox is not taken over"
    ).toBe(false);
    expect(wrapper.querySelector(".manga-reader-chapters-root")).toBeNull();

    settings.readerTakeover = "manga";
    syncChaptersTab();
    await settle();
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(true);
    expect(rowTexts(wrapper).length).toBe(2);

    settings.readerTakeover = "off";
    syncChaptersTab();
    await settle();
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(false);
    expect(wrapper.querySelector(".manga-reader-chapters-root")).toBeNull();
  });

  it("leaves an unmarked gallery's Chapters tab to Stash in the all-galleries scope", async () => {
    settings.readerTakeover = "all";
    await storeOf([]);
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
      marked: false,
    });
    const create = wrapper.querySelector("button.btn") as HTMLElement;
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(false);
    expect(wrapper.querySelector(".manga-reader-chapters-root")).toBeNull();
  });

  it("re-attaches when Stash replaces the panel", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
      stashRow: true,
    });
    const oldPanel = wrapper.querySelector(".container") as HTMLElement;
    const freshWrapper = chaptersPanel(true);
    wrapper.replaceWith(freshWrapper);
    await settle();

    const freshPanel = freshWrapper.querySelector(".container") as HTMLElement;
    const freshCreate = freshWrapper.querySelector("button.btn") as HTMLElement;
    expect(
      freshCreate.hasAttribute("data-manga-reader-taken"),
      "the fresh Create button is intercepted"
    ).toBe(true);
    expect(
      freshPanel.classList.contains("manga-reader-chapters-takeover"),
      "the fresh panel is taken over"
    ).toBe(true);
    expect(rowTexts(freshPanel).length, "its rows are drawn").toBe(2);
    expect(
      oldPanel.classList.contains("manga-reader-chapters-takeover"),
      "and the old panel is released"
    ).toBe(false);

    fireEvent.click(
      freshWrapper.querySelector("#manga-reader-chapters-bulk") as HTMLElement
    );
    expect(
      freshCreate.classList.contains("manga-reader-chapters-editing"),
      "the store subscription acts on the new panel"
    ).toBe(true);
  });

  it("keeps the tab controls across repeated observer passes", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const create = wrapper.querySelector("button.btn");
    const bulk = wrapper.querySelector("#manga-reader-chapters-bulk");

    for (let pass = 0; pass < 3; pass++) {
      document.body.appendChild(document.createElement("span"));
      await settle(25);
    }

    expect(wrapper.querySelector("button.btn")).toBe(create);
    expect(wrapper.querySelector("#manga-reader-chapters-bulk")).toBe(bulk);
  });

  it("recreates the bulk button when its host is removed", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const bulk = wrapper.querySelector(
      "#manga-reader-chapters-bulk"
    ) as HTMLElement;
    const host = bulk.parentElement as HTMLElement;
    host.remove();
    document.body.appendChild(document.createElement("span"));
    await settle();

    expect(wrapper.querySelector("#manga-reader-chapters-bulk")).toBeTruthy();
  });

  it("edits chapters by file occurrence when the gallery has a physical file list", async () => {
    const files = [
      { fileId: "f1", imageId: "901" },
      { fileId: "f2", imageId: "902" },
      { fileId: "f3", imageId: "901" },
      { fileId: "f4", imageId: "903" },
    ];
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({
          v: 1,
          chapters: [
            { title: "A", files: ["f1"], images: ["901"] },
            { title: "B", files: ["f3", "f4"], images: ["901", "903"] },
          ],
        }),
      },
      physical: files,
    });

    const rows = [...wrapper.querySelectorAll(".manga-reader-chapter-row")];
    expect(rows.length).toBe(2);
    expect(
      rows[1].textContent,
      "B starts at the third file occurrence"
    ).toContain("#3");

    const edit = [...rows[1].querySelectorAll("button")][1] as HTMLElement;
    fireEvent.click(edit);
    const title = document.querySelector(
      'input[name="title"]'
    ) as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Beta" } });
    fireEvent.click(saveButton());
    await settle(20);

    const write = mutations.find((mutation) =>
      mutation.text.includes("galleryUpdate")
    );
    const partial = (
      write?.variables as {
        input?: { custom_fields?: { partial?: Record<string, string> } };
      }
    )?.input?.custom_fields?.partial;
    expect(partial?.["plugin.mangaTools.chapters"]).toBe(
      '{"v":1,"chapters":[{"title":"A","files":["f1"]},' +
        '{"title":"Beta","files":["f3","f4"]}]}'
    );
  });

  it("reloads page numbers after images are added to the gallery", async () => {
    start();
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({
          v: 1,
          chapters: [{ title: "A", files: ["402"], images: ["402"] }],
        }),
      },
    });
    expect(rowTexts(wrapper).join(" ")).toContain("#2");

    answers.readerGallery!.pages = [
      { id: "401" },
      { id: "inserted" },
      ...IDS.slice(1).map((id) => ({ id })),
    ];
    await client.mutate({
      mutation: { definitions: [{ name: { value: "AddGalleryImages" } }] },
      variables: { input: {} },
    });
    await settle();

    expect(
      rowTexts(wrapper).join(" "),
      "the chapter now starts at the third page"
    ).toContain("#3");
  });

  it("keeps Stash's own rows mounted underneath and shows them after release", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
      stashRow: true,
    });
    const panel = wrapper.querySelector(".container") as HTMLElement;
    const stashRow = panel.querySelector(".stash-chapter-row");
    expect(stashRow, "Stash's row was not deleted").toBeTruthy();
    expect(panel.classList.contains("manga-reader-chapters-takeover")).toBe(
      true
    );

    await storeOf([]);
    document.body.appendChild(document.createElement("span"));
    await settle();

    expect(stashRow?.isConnected, "the same node is still in the panel").toBe(
      true
    );
    expect(panel.classList.contains("manga-reader-chapters-takeover")).toBe(
      false
    );
  });

  it("blocks Stash's native n shortcut until the takeover is released", async () => {
    const pressN = (target: EventTarget) => {
      const event = new KeyboardEvent("keydown", {
        key: "n",
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event;
    };
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const create = wrapper.querySelector("button.btn") as HTMLElement;
    const reached = vi.fn();
    document.addEventListener("keydown", reached);

    const pressed = pressN(create);
    expect(pressed.defaultPrevented, "Stash's editor stays closed").toBe(true);
    expect(
      reached,
      "the key does not reach Stash's handler"
    ).not.toHaveBeenCalled();

    const input = document.createElement("input");
    wrapper.appendChild(input);
    expect(
      pressN(input).defaultPrevented,
      "typing in a field keeps its n"
    ).toBe(false);
    document.removeEventListener("keydown", reached);

    await storeOf([]);
    document.body.appendChild(document.createElement("span"));
    await settle();
    expect(
      pressN(create).defaultPrevented,
      "Stash's key returns after release"
    ).toBe(false);
  });

  it("releases the takeover when the gallery stops being manga", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const create = wrapper.querySelector("button.btn") as HTMLElement;
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(true);
    fireEvent.click(create);
    expect(create.classList.contains("manga-reader-chapters-editing")).toBe(
      true
    );

    await storeOf([]);
    document.body.appendChild(document.createElement("span"));
    await settle();

    expect(wrapper.querySelectorAll(".manga-reader-chapter-row").length).toBe(
      0
    );
    expect(wrapper.querySelector("#manga-reader-chapters-bulk")).toBeNull();
    expect(create.hasAttribute("data-manga-reader-taken")).toBe(false);
    expect(create.classList.contains("manga-reader-chapters-editing")).toBe(
      false
    );
    fireEvent.click(create);
    expect(document.querySelector('input[name="title"]')).toBeNull();
  });

  it("offers bulk edit only when chapters exist and lists them with a blank row", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    const edit = wrapper.querySelector(
      "#manga-reader-chapters-bulk-edit"
    ) as HTMLElement;
    expect(edit, "the bulk edit entry is beside bulk create").toBeTruthy();
    fireEvent.click(edit);

    expect(document.querySelector("#chapter_list"), "no paste box").toBeNull();
    const rows = bulkEditRows();
    expect(rows.length, "two chapters and the trailing blank row").toBe(3);
    expect(bulkEditCell(rows[0], 2).value).toBe("開幕");
    expect(bulkEditCell(rows[0], 3).value).toBe("2");
    expect(bulkEditCell(rows[1], 2).value).toBe("中盤");
    expect(bulkEditCell(rows[1], 3).value).toBe("5");
    expect(bulkEditCell(rows[2], 2).value).toBe("");
    expect(bulkEditCell(rows[2], 3).value).toBe("");
    expect(bulkEditSave().disabled, "nothing changed yet").toBe(true);
    expect(bulkEditSave().textContent).toContain("Save 2 chapters");
  });

  it("hides the bulk edit button when the gallery has no chapters", async () => {
    const wrapper = await openTab({
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({ v: 1, chapters: [] }),
      },
    });
    expect(wrapper.querySelector("#manga-reader-chapters-bulk")).toBeTruthy();
    expect(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit")
    ).toBeNull();
  });

  it("saves several renames and moved starts in one write", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );

    let rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[0], 2), {
      target: { value: "第一話" },
    });
    fireEvent.change(bulkEditCell(rows[0], 3), { target: { value: "1" } });
    fireEvent.blur(bulkEditCell(rows[0], 3));

    rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[1], 3), { target: { value: "3" } });
    fireEvent.keyDown(bulkEditCell(rows[1], 3), { key: "Enter" });
    rows = bulkEditRows();
    expect(
      rows.slice(0, 2).map((row) => bulkEditCell(row, 3).value),
      "rows follow their page numbers after blur or Enter"
    ).toStrictEqual(["1", "3"]);
    expect(bulkEditCell(rows[2], 3).value, "the blank row stays last").toBe("");

    fireEvent.click(bulkEditSave());
    await settle(20);
    expect(lastWrittenChapters()).toStrictEqual([
      { title: "第一話", files: ["401", "402"] },
      {
        title: "中盤",
        files: ["403", "404", "405", "406", "407", "408"],
      },
    ]);
  });

  it("allows swapping two chapter starts in one save", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );
    let rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[0], 3), { target: { value: "5" } });
    fireEvent.blur(bulkEditCell(rows[0], 3));
    rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[1], 3), { target: { value: "2" } });
    fireEvent.blur(bulkEditCell(rows[1], 3));
    rows = bulkEditRows();
    expect(
      rows.slice(0, 2).map((row) => bulkEditCell(row, 2).value),
      "the rows are now in their new page order"
    ).toStrictEqual(["中盤", "開幕"]);
    expect(bulkEditSave().disabled).toBe(false);

    fireEvent.click(bulkEditSave());
    await settle(20);
    expect(lastWrittenChapters()).toStrictEqual([
      { title: "中盤", files: ["402", "403", "404"] },
      { title: "開幕", files: ["405", "406", "407", "408"] },
    ]);
  });

  it("adds a chapter from the blank row and appends another blank row", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );
    let rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[2], 2), { target: { value: "新章" } });
    rows = bulkEditRows();
    expect(rows.length, "a fresh blank row is appended immediately").toBe(4);
    expect(bulkEditCell(rows[3], 2).value).toBe("");
    expect(bulkEditCell(rows[3], 3).value).toBe("");

    fireEvent.change(bulkEditCell(rows[2], 3), { target: { value: "7" } });
    fireEvent.blur(bulkEditCell(rows[2], 3));
    rows = bulkEditRows();
    expect(
      rows.slice(0, 3).map((row) => bulkEditCell(row, 2).value)
    ).toStrictEqual(["開幕", "中盤", "新章"]);
    expect(bulkEditSave().textContent).toContain("Save 3 chapters");

    fireEvent.click(bulkEditSave());
    await settle(20);
    expect(lastWrittenChapters()).toStrictEqual([
      { title: "開幕", files: ["402", "403"] },
      { title: "中盤", files: ["405", "406"] },
      { title: "新章", files: ["407", "408"] },
    ]);
  });

  it("creates an unnamed chapter from a page-only blank row", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );
    const rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[2], 3), { target: { value: "8" } });
    fireEvent.blur(bulkEditCell(rows[2], 3));
    expect(bulkEditSave().disabled).toBe(false);
    fireEvent.click(bulkEditSave());
    await settle(20);
    expect(lastWrittenChapters()).toStrictEqual([
      { title: "開幕", files: ["402", "403"] },
      { title: "中盤", files: ["405", "406"] },
      { title: "", files: ["408"] },
    ]);
  });

  it("marks duplicate pages and missing pages in the bulk edit table", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );
    const rows = bulkEditRows();
    fireEvent.change(bulkEditCell(rows[0], 3), { target: { value: "5" } });
    expect(document.querySelectorAll(".manga-reader-bulk-bad").length).toBe(2);
    expect(bulkEditSave().disabled).toBe(true);

    fireEvent.change(bulkEditCell(rows[0], 3), { target: { value: "" } });
    expect(document.querySelectorAll(".manga-reader-bulk-bad").length).toBe(1);
    expect(
      document
        .querySelector(".manga-reader-bulk-bad")
        ?.getAttribute("aria-label")
    ).toBe(t("mangaTools.chapters.bulk.noPage"));
    expect(bulkEditSave().disabled).toBe(true);
  });

  it("clears all chapters when every row is removed", async () => {
    const wrapper = await openTab({
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    fireEvent.click(
      wrapper.querySelector("#manga-reader-chapters-bulk-edit") as HTMLElement
    );
    fireEvent.click(
      document.querySelector(
        ".manga-reader-bulk-acts button:last-child"
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector(
        ".manga-reader-bulk-acts button:last-child"
      ) as HTMLElement
    );
    const save = bulkEditSave();
    expect(save.textContent).toContain("Clear all chapters");
    expect(save.className).toContain("btn-danger");
    expect(save.disabled).toBe(false);

    fireEvent.click(save);
    await settle(20);
    expect(lastWrittenChapters()).toStrictEqual([]);
  });
});
