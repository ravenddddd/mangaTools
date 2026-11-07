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
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { patches } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { render } from "@testing-library/react";
import * as React from "react";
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

const IDS = ["401", "402", "403", "404", "405", "406", "407", "408"];
const CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [
    { title: "開幕", images: ["402", "403"] },
    { title: "中盤", images: ["405", "406"] },
  ],
});

/** Stash's chapters panel: its Create button, and the list under it */
function chaptersPanel(): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <button type="button" class="btn btn-primary">Create Chapter</button>
    <div class="container"></div>`;
  document.body.appendChild(wrapper);
  return wrapper;
}

beforeEach(() => {
  resetClient();
});

describe("the Chapters tab", () => {
  it("lists this plugin's chapters, and takes Stash's Create button over", async () => {
    await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "double",
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });

    mountBridge();
    await settle();

    const wrapper = chaptersPanel();
    // A mutation the reader's observer sees: the tab is synced on every pass.
    document.body.appendChild(document.createElement("span"));
    await settle();

    const created = wrapper.querySelector("button.btn") as HTMLElement;
    expect(
      created.hasAttribute("data-manga-reader-taken"),
      "Stash's Create button now opens the plugin's form"
    ).toBe(true);
    expect(
      wrapper.querySelector("#manga-reader-chapters-bulk"),
      "with the bulk entry beside it"
    ).toBeTruthy();

    const rows = [...wrapper.querySelectorAll(".manga-reader-chapter-row")];
    expect(rows.length, "one row per chapter").toBe(2);
    expect(
      rows.map((row) => row.textContent).join(" "),
      "named as the list names them"
    ).toContain("開幕");
  });
});
