// @vitest-environment jsdom
/**
 * The sidebar's linked options: each section offers the values present among
 * the galleries the current filter matches, with its own condition left out.
 *
 * The candidate query is the list's criteria in Stash's `findGalleries` shape;
 * the tests inspect the variables it was sent and narrow the fake answer to the
 * scope, the way Stash's server would.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, fakeHistory, queries } from "./fakes/plugin-api";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import "../../src/core/fields";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  SidebarLanguageFilter,
  SidebarOriginalFilter,
  SidebarTranslationGroupFilter,
} from "../../src/features/filters/sidebar-filter";
import {
  candidateFieldName,
  candidateValues,
} from "../../src/features/filters/filter-candidates";
import { galleryFilterWithoutField } from "../../src/features/filters/filter-model";
import {
  conditionsOf,
  customFieldsCriterion,
  groupConditionsOf,
  makeFilterModel,
} from "./fakes/filter-model";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
  NS.enabledLanguages = null;
  NS.translationGroups = () => ["4K", "Aozora", "Other"];
  answers.galleries = [];
  answers.failQueries = false;
  queries.length = 0;
  fakeHistory.location.state = undefined;
});

/** Opens a sidebar section, which is what starts its candidate query */
function open(container: HTMLElement): void {
  fireEvent.click(container.querySelector(".collapse-button") as HTMLElement);
}

const candidateQuery = () =>
  queries.find((query) => query.text.includes("MangaToolsFilterCandidates"));

describe("the candidate values", () => {
  it("names the field a stored key belongs to", () => {
    expect(candidateFieldName(NS.FIELD_NAME)).toBe("language");
    expect(candidateFieldName(NS.CENSORSHIP_FIELD_NAME)).toBe("censorship");
    expect(candidateFieldName(NS.TRANSLATION_GROUP_FIELD_NAME)).toBe(
      "translationGroup"
    );
    expect(candidateFieldName(NS.MANGA_FIELD_NAME)).toBe("manga");
    expect(candidateFieldName(NS.ORIGINAL_FIELD_NAME)).toBe("original");
    expect(candidateFieldName("plugin.someone.else")).toBeNull();
  });

  it("collects each field's values, with presence answering in states", () => {
    const galleries = [
      {
        custom_fields: {
          [NS.FIELD_NAME]: "zh-Hans",
          [NS.CENSORSHIP_FIELD_NAME]: "uncensored",
          [NS.TRANSLATION_GROUP_FIELD_NAME]: "4K",
          [NS.ORIGINAL_FIELD_NAME]: "yes",
        },
      },
      {
        custom_fields: {
          [NS.FIELD_NAME]: "JA",
          [NS.TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
        },
      },
      { custom_fields: {} },
    ];

    expect(candidateValues("language", galleries)).toStrictEqual(
      new Set(["zh-Hans", "ja"])
    );
    expect(candidateValues("censorship", galleries)).toStrictEqual(
      new Set(["uncensored"])
    );
    expect(candidateValues("translationGroup", galleries)).toStrictEqual(
      new Set(["4K", "Aozora"])
    );
    expect(candidateValues("original", galleries)).toStrictEqual(
      new Set(["marked", "unmarked"])
    );
    expect(candidateValues("manga", galleries)).toStrictEqual(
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

    expect(galleryFilterWithoutField(filter, NS.FIELD_NAME)).toStrictEqual({
      custom_fields: [groupConditionsOf("EQUALS", ["4K"])],
    });
    expect(
      galleryFilterWithoutField(filter, NS.TRANSLATION_GROUP_FIELD_NAME)
    ).toStrictEqual({
      custom_fields: [conditionsOf("EQUALS", ["ja"])],
    });
  });

  it("keeps the other criteria and drops a criterion left empty", () => {
    const withStudio = makeFilterModel([
      { criterionOption: { type: "studios" }, value: [] },
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(galleryFilterWithoutField(withStudio, NS.FIELD_NAME)).toStrictEqual({
      studios: [],
    });

    const only = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(galleryFilterWithoutField(only, NS.FIELD_NAME)).toStrictEqual({});
  });
});

describe("a linked sidebar section", () => {
  it("offers only the translation groups in the current language's scope", async () => {
    answers.galleries = [
      {
        id: "1",
        custom_fields: {
          [NS.FIELD_NAME]: "zh-Hans",
          [NS.TRANSLATION_GROUP_FIELD_NAME]: "4K",
        },
      },
      {
        id: "2",
        custom_fields: {
          [NS.FIELD_NAME]: "zh-Hans",
          [NS.TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
        },
      },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["zh-Hans"])]),
    ]);
    const { container } = render(
      React.createElement(SidebarTranslationGroupFilter, { filter })
    );
    open(container);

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
    const { container } = render(
      React.createElement(SidebarTranslationGroupFilter, { filter })
    );
    open(container);

    await waitFor(() => {
      expect(candidateQuery(), "the section asked").toBeTruthy();
    });
    expect(container.querySelector(".selected-list")?.textContent).toContain(
      "4K"
    );
    expect(container.textContent).not.toContain("Other");
  });

  it("asks for languages in the other fields' scope, not its own", async () => {
    answers.galleries = [
      {
        id: "1",
        custom_fields: {
          [NS.FIELD_NAME]: "ja",
          [NS.TRANSLATION_GROUP_FIELD_NAME]: "4K",
        },
      },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([
        conditionsOf("EQUALS", ["zh-Hans"]),
        groupConditionsOf("EQUALS", ["4K"]),
      ]),
    ]);
    const { container } = render(
      React.createElement(SidebarLanguageFilter, { filter })
    );
    open(container);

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
      { id: "1", custom_fields: { [NS.FIELD_NAME]: "ja" } },
      { id: "2", custom_fields: { [NS.FIELD_NAME]: "ja" } },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const { container } = render(
      React.createElement(SidebarOriginalFilter, { filter })
    );
    open(container);

    await waitFor(() => {
      expect(container.textContent).not.toContain("Yes");
    });
    expect(container.textContent).toContain("No");
  });
});
