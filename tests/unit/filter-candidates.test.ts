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
import { answers, client, fakeHistory, queries } from "./fakes/plugin-api";
import { cleanup, render, waitFor } from "@testing-library/react";
import * as React from "react";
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
  useFieldCandidates,
} from "../../src/features/filters/filter-candidates";
import { galleryFilterWithoutField } from "../../src/features/filters/filter-query";
import { settings } from "../../src/core/settings";
import { setTranslationGroupsProvider } from "../../src/core/store";
import { notifyStoreWatchers } from "../../src/core/store/store-bridge";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
} from "../../src/core/fields";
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
  setTranslationGroupsProvider(() => ["4K", "Aozora", "Other"]);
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

/** Shows the available values for one filter, or "all" while loading */
function CandidateProbe(props: {
  filter: Filter;
  active?: boolean;
  fieldKey?: string;
}) {
  const available = useFieldCandidates(
    props.filter,
    props.fieldKey ?? MANGA_FIELD_NAME,
    props.active ?? true
  );
  return React.createElement(
    "span",
    null,
    available ? Array.from(available).sort().join(",") : "all"
  );
}

describe("the candidate values", () => {
  it("collects each field's values, with presence answering in states", () => {
    const galleries = [
      {
        custom_fields: {
          [FIELD_NAME]: "zh-Hans",
          [CENSORSHIP_FIELD_NAME]: "uncensored",
          [TRANSLATION_GROUP_FIELD_NAME]: "4K",
          [ORIGINAL_FIELD_NAME]: "yes",
        },
      },
      {
        custom_fields: {
          [FIELD_NAME]: "JA",
          [TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
        },
      },
      { custom_fields: {} },
    ];

    expect(candidateValues(FIELD_NAME, galleries)).toStrictEqual(
      new Set(["zh-Hans", "ja"])
    );
    expect(candidateValues(CENSORSHIP_FIELD_NAME, galleries)).toStrictEqual(
      new Set(["uncensored"])
    );
    expect(
      candidateValues(TRANSLATION_GROUP_FIELD_NAME, galleries)
    ).toStrictEqual(new Set(["4K", "Aozora"]));
    expect(candidateValues(ORIGINAL_FIELD_NAME, galleries)).toStrictEqual(
      new Set(["marked", "unmarked"])
    );
    expect(candidateValues(MANGA_FIELD_NAME, galleries)).toStrictEqual(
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

    expect(galleryFilterWithoutField(filter, FIELD_NAME)).toStrictEqual({
      custom_fields: [groupConditionsOf("EQUALS", ["4K"])],
    });
    expect(
      galleryFilterWithoutField(filter, TRANSLATION_GROUP_FIELD_NAME)
    ).toStrictEqual({
      custom_fields: [conditionsOf("EQUALS", ["ja"])],
    });
  });

  it("keeps the other criteria and drops a criterion left empty", () => {
    const withStudio = makeFilterModel([
      { criterionOption: { type: "studios" }, value: [] },
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(galleryFilterWithoutField(withStudio, FIELD_NAME)).toStrictEqual({
      studios: [],
    });

    const only = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(galleryFilterWithoutField(only, FIELD_NAME)).toStrictEqual({});
  });
});

describe("a linked sidebar section", () => {
  it("offers only the translation groups in the current language's scope", async () => {
    answers.galleries = [
      {
        id: "1",
        custom_fields: {
          [FIELD_NAME]: "zh-Hans",
          [TRANSLATION_GROUP_FIELD_NAME]: "4K",
        },
      },
      {
        id: "2",
        custom_fields: {
          [FIELD_NAME]: "zh-Hans",
          [TRANSLATION_GROUP_FIELD_NAME]: "Aozora",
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
          [FIELD_NAME]: "ja",
          [TRANSLATION_GROUP_FIELD_NAME]: "4K",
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
      { id: "1", custom_fields: { [FIELD_NAME]: "ja" } },
      { id: "2", custom_fields: { [FIELD_NAME]: "ja" } },
    ];
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const container = mount(SidebarOriginalFilter, filter);

    await waitFor(() => {
      expect(container.textContent).not.toContain("True");
    });
    expect(container.textContent).toContain("False");
  });
});

describe("the candidate query itself", () => {
  const filters = () =>
    queries.filter((query) =>
      query.text.includes("MangaToolsFilterCandidates")
    );

  it("forwards the list's search term", async () => {
    answers.galleries = [{ id: "1", custom_fields: { [FIELD_NAME]: "ja" } }];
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
    answers.galleries = [{ id: "1", custom_fields: { [FIELD_NAME]: "ja" } }];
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

describe("candidate cache invalidation", () => {
  const pendingQueries = () => {
    const pending: Array<(value: unknown) => void> = [];
    const original = client.query.bind(client);
    const spy = vi.spyOn(client, "query").mockImplementation((options) => {
      if (String(options.query).includes("MangaToolsFilterCandidates")) {
        return new Promise((resolve) => pending.push(resolve));
      }
      return original(options);
    });
    return { pending, spy };
  };

  it("does not cache or apply a response that arrives after a refresh", async () => {
    const { pending, spy } = pendingQueries();
    try {
      const first = mount(SidebarLanguageFilter, makeFilterModel());
      await waitFor(() => expect(pending.length).toBe(1));

      notifyStoreWatchers();
      await waitFor(() => expect(pending.length).toBe(2));
      pending[0]({
        data: {
          findGalleries: {
            galleries: [{ custom_fields: { [FIELD_NAME]: "ja" } }],
          },
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(
        first.textContent,
        "the refreshed request is still loading unrestricted options"
      ).toContain("Korean");
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps the last narrowed options while a new scope is loading", async () => {
    const { pending, spy } = pendingQueries();
    try {
      const view = render(
        React.createElement(SidebarLanguageFilter, {
          filter: makeFilterModel(),
        })
      );
      openSidebarSection(view.container);
      await waitFor(() => expect(pending.length).toBe(1));
      pending[0]({
        data: {
          findGalleries: {
            galleries: [{ custom_fields: { [FIELD_NAME]: "ja" } }],
          },
        },
      });
      await waitFor(() => {
        expect(view.container.textContent).not.toContain("Korean");
      });

      view.rerender(
        React.createElement(SidebarLanguageFilter, {
          filter: makeFilterModel([
            customFieldsCriterion([groupConditionsOf("EQUALS", ["4K"])]),
          ]),
        })
      );
      await waitFor(() => expect(pending.length).toBe(2));
      expect(
        view.container.textContent,
        "the old narrowing stays until the new scope answers"
      ).not.toContain("Korean");

      pending[1]({
        data: {
          findGalleries: {
            galleries: [{ custom_fields: { [FIELD_NAME]: "ko" } }],
          },
        },
      });
      await waitFor(() => {
        expect(view.container.textContent).toContain("Korean");
        expect(view.container.textContent).not.toContain("Japanese");
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps the last narrowed values while a section is closing", async () => {
    answers.galleries = [
      { id: "1", custom_fields: { [MANGA_FIELD_NAME]: "yes" } },
    ];
    const filter = makeFilterModel();
    const view = render(
      React.createElement(CandidateProbe, { filter, active: true })
    );
    await waitFor(() => expect(view.container.textContent).toBe("marked"));

    view.rerender(
      React.createElement(CandidateProbe, { filter, active: false })
    );
    expect(
      view.container.textContent,
      "closing does not fall back to all options"
    ).toBe("marked");
  });

  it("keeps narrowed options while the same scope is revalidated", async () => {
    const { pending, spy } = pendingQueries();
    try {
      const view = render(
        React.createElement(SidebarLanguageFilter, {
          filter: makeFilterModel(),
        })
      );
      openSidebarSection(view.container);
      await waitFor(() => expect(pending.length).toBe(1));
      pending[0]({
        data: {
          findGalleries: {
            galleries: [{ custom_fields: { [FIELD_NAME]: "ja" } }],
          },
        },
      });
      await waitFor(() => {
        expect(view.container.textContent).not.toContain("Korean");
      });

      notifyStoreWatchers();
      await waitFor(() => expect(pending.length).toBe(2));
      expect(
        view.container.textContent,
        "the last narrowed list stays until the new answer lands"
      ).not.toContain("Korean");

      pending[1]({
        data: {
          findGalleries: {
            galleries: [{ custom_fields: { [FIELD_NAME]: "ko" } }],
          },
        },
      });
      await waitFor(() => {
        expect(view.container.textContent).toContain("Korean");
        expect(view.container.textContent).not.toContain("Japanese");
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("reuses recently visited scopes until the store refreshes", async () => {
    answers.galleries = [{ id: "1", custom_fields: { [FIELD_NAME]: "ja" } }];
    const asks = () =>
      queries.filter((query) =>
        query.text.includes("MangaToolsFilterCandidates")
      ).length;
    const scope = (group: string) =>
      makeFilterModel([
        customFieldsCriterion([groupConditionsOf("EQUALS", [group])]),
      ]);
    const fourK = scope("4K");
    const aozora = scope("Aozora");
    const view = render(
      React.createElement(CandidateProbe, {
        filter: fourK,
        fieldKey: FIELD_NAME,
      })
    );
    await waitFor(() => expect(view.container.textContent).toBe("ja"));
    expect(asks(), "the first scope is asked").toBe(1);

    view.rerender(
      React.createElement(CandidateProbe, {
        filter: aozora,
        fieldKey: FIELD_NAME,
      })
    );
    await waitFor(() => expect(asks()).toBe(2));

    view.rerender(
      React.createElement(CandidateProbe, {
        filter: fourK,
        fieldKey: FIELD_NAME,
      })
    );
    await waitFor(() => expect(view.container.textContent).toBe("ja"));
    expect(asks(), "returning to a recent scope hits the cache").toBe(2);

    notifyStoreWatchers();
    await waitFor(() => expect(asks()).toBe(3));
  });
});
