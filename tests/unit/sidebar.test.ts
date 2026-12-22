// @vitest-environment jsdom
/**
 * The gallery list's sidebar sections: the shell every one of them goes
 * through, and the rows it offers once it is open.
 *
 * Ported from the first block of `tests/sections/06-sidebar.js`. The section is
 * handed the live filter model — the list's own object — and reads its
 * selection from it, so the test passes the same kind of model Stash would.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { fakeHistory, historyReplaces } from "./fakes/plugin-api";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  SidebarLanguageFilter,
  SidebarMangaFilter,
  SidebarTranslationGroupFilter,
} from "../../src/features/filters/sidebar-filter";
import {
  conditionsOf,
  customFieldsCriterion,
  encodedCriteria,
  groupConditionsOf,
  makeFilterModel,
  mangaConditionsOf,
} from "./fakes/filter-model";
import { openSidebarSection } from "./fakes/sidebar";
import { settings } from "../../src/core/settings";
import { FIELD_NAME, MANGA_FIELD_NAME } from "../../src/core/fields";
import { setLocaleOverride, t } from "../../src/i18n";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.icons = { ...DEFAULT_ICONS };
  // `null`, not an empty set: no restriction is the absence of the setting, and an
  // empty set would mean "no language is enabled".
  settings.enabledLanguages = null;
  settings.sidebarFilters = null;
  encodedCriteria.length = 0;
  historyReplaces.length = 0;
  fakeHistory.location.state = undefined;
});

/** The condition a filter is expected to write for one field */
function writtenConditions() {
  const criteria = encodedCriteria[encodedCriteria.length - 1] || [];
  return criteria.flatMap((criterion) => criterion.value || []);
}

/** The row whose words contain `text` */
function rowWith(container: HTMLElement, text: string): HTMLElement {
  const rows = Array.from(
    container.querySelectorAll("li.manga-tools-row")
  ) as HTMLElement[];
  const row = rows.find((li) => (li.textContent || "").includes(text));
  expect(row, `a row saying ${text}`).toBeTruthy();
  return row as HTMLElement;
}

/** Opens a section, which is where its candidates are drawn */
const open = openSidebarSection;

describe("the language section", () => {
  it("draws the shell, with the field's own heading and this plugin's mark", () => {
    const { container } = render(
      React.createElement(SidebarLanguageFilter, { filter: makeFilterModel() })
    );

    const section = container.querySelector(".sidebar-list-filter");
    expect(section).toBeTruthy();
    expect(
      section?.textContent,
      "the heading is Stash's own word for the field"
    ).toContain("Language");
    expect(
      section?.querySelector(".manga-tools-sidebar-mark"),
      "every section wears the mark, so a reader can tell whose it is"
    ).toBeTruthy();
  });

  it("offers the languages once the section is opened", () => {
    const { container } = render(
      React.createElement(SidebarLanguageFilter, { filter: makeFilterModel() })
    );

    const button = container.querySelector(".collapse-button") as HTMLElement;
    fireEvent.click(button);

    const text = container.textContent || "";
    expect(text).toContain("Japanese");
    expect(text).toContain("Simplified Chinese");
  });
});

describe("a click in the language section", () => {
  const renderWith = (conditions: ReturnType<typeof conditionsOf>[] = []) =>
    render(
      React.createElement(SidebarLanguageFilter, {
        filter: makeFilterModel(
          conditions.length ? [customFieldsCriterion(conditions)] : []
        ),
      })
    );

  it("includes the value it was clicked on, and nothing else", () => {
    const { container } = renderWith();
    open(container);

    fireEvent.click(
      rowWith(container, "Japanese").querySelector("a") as Element
    );

    expect(
      writtenConditions(),
      "one EQUALS condition, holding the value Stash's field expects"
    ).toStrictEqual([{ field: FIELD_NAME, modifier: "EQUALS", value: ["ja"] }]);
  });

  it("takes a candidate on Enter and on Space from the keyboard", () => {
    // Stash's own rows are keyboard-operable (keyboardClickHandler); a row that
    // only answers a mouse click is a row a keyboard cannot use.
    const viaEnter = renderWith();
    open(viaEnter.container);
    fireEvent.keyDown(
      rowWith(viaEnter.container, "Japanese").querySelector("a") as Element,
      { key: "Enter" }
    );
    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "EQUALS", value: ["ja"] },
    ]);
    cleanup();

    fakeHistory.location.state = undefined;
    const viaSpace = renderWith();
    open(viaSpace.container);
    fireEvent.keyDown(
      rowWith(viaSpace.container, "Korean").querySelector("a") as Element,
      { key: " " }
    );
    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "EQUALS", value: ["ko"] },
    ]);
  });

  it("labels the exclude button in the interface language", () => {
    setLocaleOverride("zh-CN");
    try {
      const { container } = renderWith();
      open(container);
      expect(
        container.querySelector(".unselected-object .exclude-button-text")
          ?.textContent
      ).toBe(t("native.actions.exclude_lowercase"));
    } finally {
      setLocaleOverride(null);
    }
  });

  it("does not pick a row when the exclude button takes the keyboard press", () => {
    const { container } = renderWith();
    open(container);
    const row = rowWith(container, "Korean");
    const exclude = row.querySelector(".exclude-button") as HTMLElement;
    fireEvent.keyDown(exclude, { key: "Enter" });
    expect(
      writtenConditions(),
      "the button's own key press stays its own"
    ).toStrictEqual([]);
  });

  it("excludes through its own button, and the row's own click does not fire too", () => {
    const { container } = renderWith();
    open(container);

    const row = rowWith(container, "Korean");
    const exclude = row.querySelector(".exclude-button") as HTMLElement;
    expect(exclude, "a candidate row offers an exclude button").toBeTruthy();
    const opened = historyReplaces.length;
    fireEvent.click(exclude);

    // The exclude button sits inside the row's own anchor. Without
    // stopPropagation both handlers run, the row is included as well, and the
    // value ends up in neither list — or, worse, in both.
    expect(historyReplaces.length - opened, "one change, from the button").toBe(
      1
    );
    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "NOT_EQUALS", value: ["ko"] },
    ]);
  });

  it("writes (Any) and (None) as Stash's two presence modifiers", () => {
    const any = renderWith();
    open(any.container);
    fireEvent.click(
      rowWith(any.container, "(Any)").querySelector("a") as Element
    );
    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "NOT_NULL" },
    ]);
    cleanup();

    // Opening the first section wrote its open flag into the history entry, which
    // survives the unmount; clearing it makes the second render start closed, the
    // way a fresh page would.
    fakeHistory.location.state = undefined;
    const none = renderWith();
    open(none.container);
    fireEvent.click(
      rowWith(none.container, "(None)").querySelector("a") as Element
    );
    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "IS_NULL" },
    ]);
  });

  it("shows the chosen value above the fold, and takes a modifier back", () => {
    const chosen = renderWith([conditionsOf("EQUALS", ["ja"])]);
    expect(
      chosen.container.querySelector(".selected-list")?.textContent,
      "the selected language is outside the collapse"
    ).toContain("Japanese");
    cleanup();

    // A modifier is a statement that no particular value is asked for, so the
    // candidates step aside while one is set — two sections behaving differently
    // here is the kind of drift one hook exists to prevent.
    const any = renderWith([conditionsOf("NOT_NULL")]);
    const modifier = any.container.querySelector(
      ".selected-object.modifier-object"
    ) as HTMLElement;
    expect(modifier, "the modifier is drawn as a chosen row").toBeTruthy();
    open(any.container);
    expect(
      any.container.textContent,
      "and no language is offered beside it"
    ).not.toContain("Japanese");

    fireEvent.click(modifier.querySelector("a") as Element);
    expect(
      writtenConditions(),
      "clicking it asks for no modifier and no value"
    ).toStrictEqual([]);
  });

  it("takes the one candidate Enter was pressed on, then empties the box", () => {
    const { container } = renderWith();
    open(container);

    const search = container.querySelector(
      ".clearable-text-field"
    ) as HTMLInputElement;
    expect(search, "the language section has a search box").toBeTruthy();
    fireEvent.change(search, { target: { value: "Japanese" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(writtenConditions()).toStrictEqual([
      { field: FIELD_NAME, modifier: "EQUALS", value: ["ja"] },
    ]);
    expect(
      search.value,
      "the box is emptied so a second value can be typed"
    ).toBe("");
  });
});

describe("a translation group named like a modifier sentinel", () => {
  it("is removed as a value, not mistaken for (Any)", () => {
    const { container } = render(
      React.createElement(SidebarTranslationGroupFilter, {
        filter: makeFilterModel([
          customFieldsCriterion([
            groupConditionsOf("EQUALS", ["__any", "Other"]),
          ]),
        ]),
      })
    );

    fireEvent.click(rowWith(container, "__any").querySelector("a") as Element);
    expect(writtenConditions()).toStrictEqual([
      {
        field: "plugin.mangaTools.translationGroup",
        modifier: "EQUALS",
        value: ["Other"],
      },
    ]);
  });
});

describe("a section's open state", () => {
  const renderSection = () =>
    render(
      React.createElement(SidebarLanguageFilter, { filter: makeFilterModel() })
    );

  it("is written to the history entry, where Stash keeps its own", () => {
    const { container } = renderSection();
    open(container);

    const state = historyReplaces[historyReplaces.length - 1]?.state as Record<
      string,
      unknown
    >;
    expect(
      state?.mangaToolsLanguageOpen,
      "the section remembers it was opened"
    ).toBe(true);
  });

  it("is read back on the first render, so it does not move afterwards", () => {
    fakeHistory.location.state = { mangaToolsLanguageOpen: true };
    const { container } = renderSection();

    expect(
      container.querySelector("x-collapse"),
      "an open section draws its candidates without a click"
    ).toBeTruthy();
  });
});

describe("the manga section", () => {
  it("trades the chosen value for the other, as Stash's boolean section does", () => {
    const chosen = render(
      React.createElement(SidebarMangaFilter, {
        filter: makeFilterModel([
          customFieldsCriterion([mangaConditionsOf("NOT_NULL")]),
        ]),
      })
    );
    expect(
      chosen.container.querySelector(".selected-list")?.textContent,
      "marked is above the fold"
    ).toContain("True");

    open(chosen.container);
    fireEvent.click(
      rowWith(chosen.container, "False").querySelector("a") as Element
    );
    expect(
      writtenConditions(),
      "choosing False asks for galleries the mark has not touched"
    ).toStrictEqual([{ field: MANGA_FIELD_NAME, modifier: "IS_NULL" }]);
  });

  it("clears the filter when the chosen value is clicked again", () => {
    const chosen = render(
      React.createElement(SidebarMangaFilter, {
        filter: makeFilterModel([
          customFieldsCriterion([mangaConditionsOf("IS_NULL")]),
        ]),
      })
    );
    open(chosen.container);

    fireEvent.click(
      rowWith(chosen.container, "False").querySelector("a") as Element
    );
    expect(writtenConditions(), "the same answer taken back").toStrictEqual([]);
  });
});
