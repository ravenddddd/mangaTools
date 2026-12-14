// @vitest-environment jsdom
/**
 * The sidebar's linked options: each section offers the values present among
 * the galleries the current filter matches, with its own condition left out.
 *
 * The candidate query is the list's criteria in Stash's `findGalleries` shape;
 * the tests inspect the variables it was sent and narrow the fake answer to the
 * scope, the way Stash's server would.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, fakeHistory, queries } from "./fakes/plugin-api";
import { cleanup, render, waitFor } from "@testing-library/react";
import * as React from "react";
import "../../src/core/fields";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  SidebarLanguageFilter,
  SidebarOriginalFilter,
  SidebarTranslationGroupFilter,
} from "../../src/features/filters/sidebar-filter";
import { openSidebarSection } from "./fakes/sidebar";
import {
  candidateValues,
  forgetCandidateAnswers,
} from "../../src/features/filters/filter-candidates";
import { galleryFilterWithoutField } from "../../src/features/filters/filter-model";
import { settings } from "../../src/core/settings";
import * as mtStore from "../../src/core/store";
import * as mtFields from "../../src/core/fields";
import {
  conditionsOf,
  customFieldsCriterion,
  groupConditionsOf,
  makeFilterModel,
} from "./fakes/filter-model";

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
  settings.enabledLanguages = null;
  mtStore.setTranslationGroupsProvider(() => ["4K", "Aozora", "Other"]);
  answers.galleries = [];
  answers.failQueries = false;
  queries.length = 0;
  forgetCandidateAnswers();
  fakeHistory.location.state = undefined;
});

type Filter = ReturnType<typeof makeFilterModel>;

/** Mounts one section and opens it, which is what starts the query */
function mount(
  section: React.ComponentType<{ filter: Filter }>,
  filter: Filter
): HTMLElement {
  const { container } = render(React.createElement(section, { filter }));
  openSidebarSection(container);
  return container;
}

const candidateQuery = () =>
  queries.find((query) => query.text.includes("MangaToolsFilterCandidates"));

describe("the candidate values", () => {
  it("collects each field's values, with presence answering in states", () => {
    const galleries = [
      {
        custom_fields: {
          [mtFields.FIELD_NAME]: "zh-Hans",
          [mtFields.CENSORSHIP_FIELD_NAME]: "uncensored",
          [mtFields.TRANSLATION_GROUP_FIELD_NAME]: "4K",
          [mtFields.ORIGINAL_FIELD_NAME]: "yes",
        },
      },
      {
        custom_fields: {
          [mtFields.FIELD_NAME]: "JA",
          [mtFields.TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
        },
      },
      { custom_fields: {} },
    ];

    expect(candidateValues(mtFields.FIELD_NAME, galleries)).toStrictEqual(
      new Set(["zh-Hans", "ja"])
    );
    expect(
      candidateValues(mtFields.CENSORSHIP_FIELD_NAME, galleries)
    ).toStrictEqual(new Set(["uncensored"]));
    expect(
      candidateValues(mtFields.TRANSLATION_GROUP_FIELD_NAME, galleries)
    ).toStrictEqual(new Set(["4K", "Aozora"]));
    expect(
      candidateValues(mtFields.ORIGINAL_FIELD_NAME, galleries)
    ).toStrictEqual(new Set(["marked", "unmarked"]));
    expect(candidateValues(mtFields.MANGA_FIELD_NAME, galleries)).toStrictEqual(
      new Set(["unmarked"])
    );
  });
});

describe("the scope a section asks in", () => {
  it("leaves out only the section's own field conditions", () => {
    const filter = makeFilterModel([
      customFieldsCriterion([
        conditionsOf("EQUALS", ["ja"]),
        groupConditionsOf("EQUALS", ["4K"]),
      ]),
    ]);

    expect(
      galleryFilterWithoutField(filter, mtFields.FIELD_NAME)
    ).toStrictEqual({
      custom_fields: [groupConditionsOf("EQUALS", ["4K"])],
    });
    expect(
      galleryFilterWithoutField(filter, mtFields.TRANSLATION_GROUP_FIELD_NAME)
    ).toStrictEqual({
      custom_fields: [conditionsOf("EQUALS", ["ja"])],
    });
  });

  it("keeps the other criteria and drops a criterion left empty", () => {
    const withStudio = makeFilterModel([
      { criterionOption: { type: "studios" }, value: [] },
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(
      galleryFilterWithoutField(withStudio, mtFields.FIELD_NAME)
    ).toStrictEqual({
      studios: [],
    });

    const only = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(galleryFilterWithoutField(only, mtFields.FIELD_NAME)).toStrictEqual(
      {}
    );
  });
});

describe("a linked sidebar section", () => {
  it("offers only the translation groups in the current language's scope", async () => {
    answers.galleries = [
      {
        id: "1",
        custom_fields: {
          [mtFields.FIELD_NAME]: "zh-Hans",
          [mtFields.TRANSLATION_GROUP_FIELD_NAME]: "4K",
        },
      },
      {
        id: "2",
        custom_fields: {
          [mtFields.FIELD_NAME]: "zh-Hans",
          [mtFields.TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
        },
      },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["zh-Hans"])]),
    ]);
    const container = mount(SidebarTranslationGroupFilter, filter);

    await waitFor(() => {
      expect(container.textContent).not.toContain("Other");
    });
    expect(container.textContent).toContain("4K");
    expect(container.textContent).toContain("Aozora");
    expect(candidateQuery()?.variables).toStrictEqual({
      gallery_filter: {
        custom_fields: [conditionsOf("EQUALS", ["zh-Hans"])],
      },
      q: "",
    });
  });

  it("keeps a chosen value on offer when the scope has no galleries", async () => {
    const filter = makeFilterModel([
      customFieldsCriterion([groupConditionsOf("EQUALS", ["4K"])]),
    ]);
    const container = mount(SidebarTranslationGroupFilter, filter);

    await waitFor(() => {
      expect(container.textContent).not.toContain("Other");
    });
    expect(candidateQuery(), "the section asked").toBeTruthy();
    expect(container.querySelector(".selected-list")?.textContent).toContain(
      "4K"
    );
  });

  it("asks for languages in the other fields' scope, not its own", async () => {
    answers.galleries = [
      {
        id: "1",
        custom_fields: {
          [mtFields.FIELD_NAME]: "ja",
          [mtFields.TRANSLATION_GROUP_FIELD_NAME]: "4K",
        },
      },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([
        conditionsOf("EQUALS", ["zh-Hans"]),
        groupConditionsOf("EQUALS", ["4K"]),
      ]),
    ]);
    const container = mount(SidebarLanguageFilter, filter);

    await waitFor(() => {
      expect(container.textContent).not.toContain("Korean");
    });
    expect(container.textContent).toContain("Japanese");
    expect(container.textContent).toContain("Simplified Chinese");
    expect(candidateQuery()?.variables).toStrictEqual({
      gallery_filter: {
        custom_fields: [groupConditionsOf("EQUALS", ["4K"])],
      },
      q: "",
    });
  });

  it("narrows a presence section to the states present in the scope", async () => {
    answers.galleries = [
      { id: "1", custom_fields: { [mtFields.FIELD_NAME]: "ja" } },
      { id: "2", custom_fields: { [mtFields.FIELD_NAME]: "ja" } },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const container = mount(SidebarOriginalFilter, filter);

    await waitFor(() => {
      expect(container.textContent).not.toContain("Yes");
    });
    expect(container.textContent).toContain("No");
  });
});

describe("the candidate query itself", () => {
  const filters = () =>
    queries.filter((query) =>
      query.text.includes("MangaToolsFilterCandidates")
    );

  it("forwards the list's search term", async () => {
    answers.galleries = [
      { id: "1", custom_fields: { [mtFields.FIELD_NAME]: "ja" } },
    ];
    const filter = makeFilterModel();
    filter.searchTerm = "abc";
    mount(SidebarLanguageFilter, filter);

    await waitFor(() => {
      expect(candidateQuery()).toBeTruthy();
    });
    expect(candidateQuery()?.variables).toStrictEqual({
      gallery_filter: {},
      q: "abc",
    });
  });

  it("shares one request between sections with the same scope", async () => {
    answers.galleries = [
      { id: "1", custom_fields: { [mtFields.FIELD_NAME]: "ja" } },
    ];
    const filter = makeFilterModel();
    const language = render(
      React.createElement(SidebarLanguageFilter, { filter })
    ).container;
    const group = render(
      React.createElement(SidebarTranslationGroupFilter, { filter })
    ).container;
    openSidebarSection(language);
    openSidebarSection(group);

    await waitFor(() => {
      expect(filters().length).toBeGreaterThan(0);
    });
    expect(filters().length, "one question, one request").toBe(1);
  });

  it("leaves the options alone when the query fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    answers.failQueries = true;
    const container = mount(SidebarLanguageFilter, makeFilterModel());

    await waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    expect(container.textContent).toContain("Korean");
    spy.mockRestore();
  });
});
