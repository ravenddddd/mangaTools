// @vitest-environment jsdom
/**
 * Hiding Stash's Images/Add tab bar on folder- and zip-based galleries, where
 * Stash does not allow changing the gallery contents.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { fakeHistory, historyReplaces, patches } from "./fakes/plugin-api";
import { settings } from "../../src/core/settings";
import { MANGA_FIELD_NAME, MANGA_VALUE } from "../../src/core/fields";
import { registerFileGalleryTabPatches } from "../../src/features/gallery/file-tabs";

const CLASS_HIDDEN = "manga-tools-hide-gallery-tabs";
const marked = { [MANGA_FIELD_NAME]: MANGA_VALUE };
const zipGallery = {
  id: "801",
  folder: null,
  files: [{ id: "9" }],
  custom_fields: marked,
};
const folderGallery = {
  id: "801",
  folder: { id: "5" },
  files: [],
  custom_fields: marked,
};
const manualGallery = {
  id: "801",
  folder: null,
  files: [],
  custom_fields: marked,
};
const unmarkedZipGallery = { ...zipGallery, custom_fields: {} };
const unmarkedFolderGallery = { ...folderGallery, custom_fields: {} };

/** Stash's gallery page with its left metadata tabs and right Images/Add tabs */
function galleryPage(): { left: HTMLElement; right: HTMLElement } {
  document.body.innerHTML = `<div class="gallery-container">
    <div class="mr-auto nav nav-tabs" role="tablist">
      <div class="nav-item"><a data-rb-event-key="gallery-details-panel" role="tab">Details</a></div>
    </div>
    <div>
      <div class="mr-auto nav nav-tabs" role="tablist">
        <div class="nav-item"><a data-rb-event-key="images" role="tab">Images</a></div>
        <div class="nav-item"><a data-rb-event-key="add" role="tab">Add</a></div>
      </div>
    </div>
  </div>`;
  const bars = document.querySelectorAll(".nav-tabs");
  return { left: bars[0] as HTMLElement, right: bars[1] as HTMLElement };
}

/** The registered after-patch for a target, wrapped as a component */
function hostFor(target: string) {
  const patch = patches.find(
    (entry) => entry.target === target && entry.order === "after"
  );
  expect(patch, `an after-patch on ${target}`).toBeTruthy();
  const fn = patch?.fn as (
    props: unknown,
    result: React.ReactNode
  ) => React.ReactNode;

  return function Host(props: { gallery: unknown; output: React.ReactNode }) {
    return fn({ gallery: props.gallery }, props.output) as React.ReactElement;
  };
}

beforeAll(() => {
  patches.length = 0;
  registerFileGalleryTabPatches();
});

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.hideFileGalleryTabs = "all";
  historyReplaces.length = 0;
  fakeHistory.location = {
    pathname: "/galleries",
    search: "",
    state: undefined,
  };
});

describe("the Images panel patch", () => {
  it("hides only the right-hand tab bar while the setting is on", () => {
    const { left, right } = galleryPage();
    const Host = hostFor("GalleryImagesPanel");
    const output = React.createElement("div", { className: "stash-images" });
    const view = render(
      React.createElement(Host, { gallery: zipGallery, output })
    );

    expect(right.classList.contains(CLASS_HIDDEN)).toBe(true);
    expect(left.classList.contains(CLASS_HIDDEN)).toBe(false);
    expect(document.querySelector(".stash-images")).toBeTruthy();

    view.rerender(
      React.createElement(Host, { gallery: manualGallery, output })
    );
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(false);

    view.rerender(
      React.createElement(Host, { gallery: folderGallery, output })
    );
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(true);

    settings.hideFileGalleryTabs = "off";
    view.rerender(
      React.createElement(Host, { gallery: folderGallery, output })
    );
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(false);

    settings.hideFileGalleryTabs = "all";
    view.rerender(
      React.createElement(Host, { gallery: folderGallery, output })
    );
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(true);
    view.unmount();
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(false);
  });
});

describe("the manga-only tab mode", () => {
  it("hides marked file galleries and leaves the rest alone", () => {
    settings.hideFileGalleryTabs = "manga";
    const { right } = galleryPage();
    const Host = hostFor("GalleryImagesPanel");
    const output = React.createElement("div", { className: "stash-images" });
    const view = render(
      React.createElement(Host, { gallery: zipGallery, output })
    );
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(true);

    const cases = [
      [unmarkedZipGallery, false, "an unmarked zip gallery is not hidden"],
      [folderGallery, true, "a marked folder gallery is hidden"],
      [
        unmarkedFolderGallery,
        false,
        "an unmarked folder gallery is not hidden",
      ],
      [manualGallery, false, "a manual gallery is not hidden"],
    ] as const;
    for (const [gallery, expected, why] of cases) {
      view.rerender(React.createElement(Host, { gallery, output }));
      expect(right.classList.contains(CLASS_HIDDEN), why).toBe(expected);
    }
    view.unmount();
    expect(right.classList.contains(CLASS_HIDDEN)).toBe(false);
  });

  it("redirects an Add visit only for a hidden gallery", () => {
    settings.hideFileGalleryTabs = "manga";
    galleryPage();
    fakeHistory.location = {
      pathname: "/galleries/801/add",
      search: "",
      state: undefined,
    };
    const Host = hostFor("GalleryAddPanel");
    const output = React.createElement("div", { className: "stash-add" });
    const view = render(
      React.createElement(Host, { gallery: unmarkedZipGallery, output })
    );
    expect(document.querySelector(".stash-add")).toBeTruthy();
    expect(historyReplaces).toStrictEqual([]);

    view.rerender(React.createElement(Host, { gallery: zipGallery, output }));
    expect(historyReplaces).toStrictEqual([
      { pathname: "/galleries/801", search: "", state: undefined },
    ]);
  });
});

describe("the Add panel patch", () => {
  it("returns a locked Add visit to the Images tab", () => {
    galleryPage();
    fakeHistory.location = {
      pathname: "/galleries/801/add",
      search: "?sortby=path",
      state: { kept: true },
    };
    const Host = hostFor("GalleryAddPanel");
    render(
      React.createElement(Host, {
        gallery: zipGallery,
        output: React.createElement("div", { className: "stash-add" }),
      })
    );

    expect(document.querySelector(".stash-add")).toBeNull();
    expect(historyReplaces).toStrictEqual([
      {
        pathname: "/galleries/801",
        search: "?sortby=path",
        state: { kept: true },
      },
    ]);
  });

  it("leaves a manual gallery's Add panel alone", () => {
    galleryPage();
    const Host = hostFor("GalleryAddPanel");
    render(
      React.createElement(Host, {
        gallery: manualGallery,
        output: React.createElement("div", { className: "stash-add" }),
      })
    );

    expect(document.querySelector(".stash-add")).toBeTruthy();
    expect(historyReplaces).toStrictEqual([]);
  });
});
