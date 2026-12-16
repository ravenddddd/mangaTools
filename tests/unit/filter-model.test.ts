/**
 * What the filter reads out of the query and what it writes back — the
 * language, censorship, manga, translation-group and raw criteria, all on the
 * one custom-fields type Stash always understands.
 *
 * Ported from `tests/sections/05-filter-model.js`. It imports the module
 * directly, so failures point at a line in `features/filters/filter-model.ts`
 * instead of at a bundle offset.
 */
import { describe, expect, it } from "vitest";
import { CENSORSHIP_FIELD_NAME, FIELD_NAME } from "../../src/core/fields";
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterCriterion,
} from "../../src/core/plugin-api";
import {
  censorshipFilterQuery,
  fieldConditionsQuery,
  groupFilterQuery,
  languageFilterQuery,
  mangaFilterQuery,
  originalFilterQuery,
  readCensorshipFilter,
  readGroupFilter,
  readLanguageFilter,
  readMangaFilter,
  readOriginalFilter,
  removeConditionQuery,
} from "../../src/features/filters/filter-model";
import {
  censorshipConditionsOf,
  conditionsOf,
  customFieldsCriterion,
  encodedCriteria,
  groupConditionsOf,
  makeFilterModel,
  mangaConditionsOf,
  originalConditionsOf,
  sel,
} from "./fakes/filter-model";

/** The conditions the plugin put on the one custom-fields criterion, if any */
const conditionsIn = (
  criteria: MangaToolsFilterCriterion[] | null
): MangaToolsCustomFieldCondition[] =>
  (criteria || [])
    .filter((criterion) => criterion.criterionOption?.type === "custom_fields")
    .flatMap((criterion) => criterion.value || []);

/** Runs a write and reports what the plugin asked Stash to encode */
function written(
  write: (model: ReturnType<typeof makeFilterModel>) => unknown,
  conditions?: MangaToolsCustomFieldCondition[]
) {
  const model = makeFilterModel(
    conditions === undefined ? [] : [customFieldsCriterion(conditions)]
  );
  encodedCriteria.length = 0;
  const result = write(model);
  return {
    result,
    criteria: encodedCriteria.length
      ? encodedCriteria[encodedCriteria.length - 1]
      : null,
  };
}

describe("the language filter", () => {
  // The filter works by rewriting the URL, which Stash's list hook re-reads on
  // every navigation. What is worth testing is exactly what this plugin adds:
  // which conditions it merges in, and that it leaves the rest alone.

  it("reads every shape the model can be in", () => {
    expect(
      readLanguageFilter(makeFilterModel()),
      "a filter with no criteria means no language selection"
    ).toStrictEqual(sel());
    expect(
      readLanguageFilter(
        makeFilterModel([customFieldsCriterion([conditionsOf("NOT_NULL")])])
      ),
      "NOT_NULL is the (Any) state"
    ).toStrictEqual(sel("any"));
    expect(
      readLanguageFilter(
        makeFilterModel([customFieldsCriterion([conditionsOf("IS_NULL")])])
      ),
      "IS_NULL is the (None) state"
    ).toStrictEqual(sel("none"));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
        ])
      ),
      "EQUALS is an included value"
    ).toStrictEqual(sel("", ["ja"]));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([conditionsOf("NOT_EQUALS", ["ko"])]),
        ])
      ),
      "NOT_EQUALS is an excluded value"
    ).toStrictEqual(sel("", [], ["ko"]));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([
            conditionsOf("EQUALS", ["ja"]),
            conditionsOf("NOT_EQUALS", ["ko"]),
          ]),
        ])
      ),
      "include and exclude are two conditions and both are read"
    ).toStrictEqual(sel("", ["ja"], ["ko"]));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([
            conditionsOf("EQUALS", ["ja"]),
            { field: "author", modifier: "EQUALS", value: ["x"] },
          ]),
        ])
      ),
      "another field's condition is not a language selection"
    ).toStrictEqual(sel("", ["ja"]));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([
            {
              field: "plugin.mangaTools.Language",
              modifier: "EQUALS",
              value: ["ja"],
            },
          ]),
        ])
      ),
      "field names are matched case-insensitively"
    ).toStrictEqual(sel("", ["ja"]));
    expect(
      readLanguageFilter(
        makeFilterModel([
          customFieldsCriterion([conditionsOf("MATCHES_REGEX", ["ja"])]),
        ])
      ),
      "a modifier this plugin does not use is ignored rather than misread"
    ).toStrictEqual(sel());
  });

  it("writes any, none, included and excluded", () => {
    const w = written((model) => languageFilterQuery(model, sel("", ["ja"])));
    expect(w.result).toBeTruthy();
    expect(conditionsIn(w.criteria)).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
    ]);

    // The two modifier states carry no value at all.
    expect(
      conditionsIn(
        written((model) => languageFilterQuery(model, sel("any"))).criteria
      ),
      "(Any) should be NOT_NULL"
    ).toStrictEqual([conditionsOf("NOT_NULL")]);
    expect(
      conditionsIn(
        written((model) => languageFilterQuery(model, sel("none"))).criteria
      ),
      "(None) should be IS_NULL"
    ).toStrictEqual([conditionsOf("IS_NULL")]);

    // Include and exclude ride together, which works because the conditions
    // are ANDed.
    expect(
      conditionsIn(
        written((model) => languageFilterQuery(model, sel("", ["ja"], ["ko"])))
          .criteria
      ),
      "including one language and excluding another should send both"
    ).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      conditionsOf("NOT_EQUALS", ["ko"]),
    ]);

    // Several values are one condition, not several: EQUALS unions them, and
    // two conditions on one field would be ANDed and match nothing.
    expect(
      conditionsIn(
        written((model) =>
          languageFilterQuery(model, sel("", ["ja", "zh-Hant"]))
        ).criteria
      ),
      "several included languages are a single ORed condition"
    ).toStrictEqual([conditionsOf("EQUALS", ["ja", "zh-Hant"])]);
    expect(
      conditionsIn(
        written((model) =>
          languageFilterQuery(model, sel("", [], ["ja", "zh-Hant"]))
        ).criteria
      ),
      "…and so are several excluded ones"
    ).toStrictEqual([conditionsOf("NOT_EQUALS", ["ja", "zh-Hant"])]);
  });

  it("does not mutate the live model", () => {
    // The model is Stash's own live state object: mutating it would change the
    // filter without telling anything to re-render.
    const liveModel = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    languageFilterQuery(liveModel, sel("", ["ko"]));
    expect(liveModel.criteria[0].value).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
    ]);
  });

  it("keeps another custom field's condition, and replaces only its own", () => {
    const w = written(
      (model) => languageFilterQuery(model, sel("", ["ja"])),
      [
        { field: "author", modifier: "EQUALS", value: ["x"] },
        conditionsOf("EQUALS", ["ko"]),
      ]
    );
    expect(conditionsIn(w.criteria)).toStrictEqual([
      { field: "author", modifier: "EQUALS", value: ["x"] },
      conditionsOf("EQUALS", ["ja"]),
    ]);

    // A case variant of the field name is dropped, for the same reason.
    const capitalised = written(
      (model) => languageFilterQuery(model, sel("", ["ja"])),
      [
        {
          field: "plugin.mangaTools.Language",
          modifier: "EQUALS",
          value: ["ko"],
        },
      ]
    );
    expect(conditionsIn(capitalised.criteria)).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
    ]);
  });

  it("drops the criterion when clearing, unless something else is on it", () => {
    // An empty criterion would otherwise show up as a filter tag with nothing
    // in it.
    expect(
      written(
        (model) => languageFilterQuery(model, sel()),
        [conditionsOf("EQUALS", ["ja"])]
      ).criteria
    ).toStrictEqual([]);

    expect(
      conditionsIn(
        written(
          (model) => languageFilterQuery(model, sel()),
          [
            conditionsOf("EQUALS", ["ja"]),
            { field: "author", modifier: "EQUALS", value: ["x"] },
          ]
        ).criteria
      )
    ).toStrictEqual([{ field: "author", modifier: "EQUALS", value: ["x"] }]);
  });

  it("leaves unrelated criteria alone", () => {
    // Compared by content, not identity: the model is cloned on the way, which
    // is the whole reason the live one survives intact.
    const mixed = makeFilterModel([
      { criterionOption: { type: "studios" }, value: [] },
      customFieldsCriterion([]),
    ]);
    encodedCriteria.length = 0;
    languageFilterQuery(mixed, sel("", ["ja"]));
    expect(
      encodedCriteria[0].map((criterion) => criterion.criterionOption?.type),
      "unrelated criteria should be kept, with ours alongside"
    ).toStrictEqual(["studios", "custom_fields"]);
    expect(encodedCriteria[0][0].value).toStrictEqual([]);
  });

  it("says so when there is no custom-fields criterion to put it in", () => {
    const noCustomFields = makeFilterModel([]);
    noCustomFields.options = { criterionOptions: [] };
    expect(languageFilterQuery(noCustomFields, sel("", ["ja"]))).toBeNull();
  });

  it("merges into every criterion the model has, changing only the language", () => {
    // What the dialog's Apply merges into is the model the plugin was rendered
    // with — *not* one rebuilt from the URL Stash has just written. A merge may
    // change the language, never which criteria are set.
    const mergeModel = makeFilterModel([
      { criterionOption: { type: "organized" }, value: [] },
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    encodedCriteria.length = 0;
    languageFilterQuery(mergeModel, sel("", ["ko"]));
    expect(
      encodedCriteria[0].map((criterion) => criterion.criterionOption?.type)
    ).toStrictEqual(["organized", "custom_fields"]);
    expect(encodedCriteria[0][1].value).toStrictEqual([
      conditionsOf("EQUALS", ["ko"]),
    ]);
    expect(
      mergeModel.criteria.map((criterion) => criterion.criterionOption?.type)
    ).toStrictEqual(["organized", "custom_fields"]);
  });
});

describe("choosing a criterion option", () => {
  it("prefers the language option when adopting, regardless of option order", () => {
    const model = makeFilterModel();
    const options = model.options?.criterionOptions;
    if (!options) throw new Error("the fake model has no criterion options");
    const generic = options.find((option) => option.type === "custom_fields");
    if (!generic) throw new Error("the fake model has no generic option");
    options.splice(
      0,
      options.length,
      {
        type: "language",
        messageID: "language",
        makeCriterion: () => ({
          criterionOption: { type: "language" },
          value: [],
        }),
      },
      generic
    );

    const search = fieldConditionsQuery(
      model,
      [
        {
          field: FIELD_NAME,
          conditions: [conditionsOf("EQUALS", ["ja"])],
        },
      ],
      true
    );
    expect(search).toBeTruthy();
    expect(
      encodedCriteria[encodedCriteria.length - 1][0].criterionOption?.type
    ).toBe("language");
  });
});

describe("the censorship filter", () => {
  it("reads its own conditions and ignores the language field's", () => {
    expect(readCensorshipFilter(makeFilterModel())).toStrictEqual(sel());
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([censorshipConditionsOf("NOT_NULL")]),
        ])
      )
    ).toStrictEqual(sel("any"));
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([censorshipConditionsOf("IS_NULL")]),
        ])
      )
    ).toStrictEqual(sel("none"));
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("EQUALS", ["censored"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("", ["censored"]));
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("NOT_EQUALS", ["uncensored"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("", [], ["uncensored"]));
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("EQUALS", ["censored"]),
            conditionsOf("EQUALS", ["ja"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("", ["censored"]));
  });

  it("canonicalises read values and drops unknown ones", () => {
    expect(
      readCensorshipFilter(
        makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("EQUALS", ["Censored", "maybe"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("", ["censored"]));
  });

  it("writes its own condition and keeps the other fields'", () => {
    const w = written((model) =>
      censorshipFilterQuery(model, sel("", ["censored"]))
    );
    expect(w.result).toBeTruthy();
    expect(conditionsIn(w.criteria)).toStrictEqual([
      censorshipConditionsOf("EQUALS", ["censored"]),
    ]);
    expect(w.criteria?.[0].criterionOption?.type).toBe("custom_fields");

    const beside = written(
      (model) => censorshipFilterQuery(model, sel("", [], ["uncensored"])),
      [conditionsOf("EQUALS", ["ja"])]
    );
    expect(conditionsIn(beside.criteria)).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      censorshipConditionsOf("NOT_EQUALS", ["uncensored"]),
    ]);

    const cleared = written(
      (model) => censorshipFilterQuery(model, sel()),
      [
        conditionsOf("EQUALS", ["ja"]),
        censorshipConditionsOf("EQUALS", ["censored"]),
      ]
    );
    expect(conditionsIn(cleared.criteria)).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
    ]);
  });
});

describe("the manga filter", () => {
  it("reads marked and unmarked beside another field's condition", () => {
    expect(readMangaFilter(makeFilterModel())).toBe("");
    expect(
      readMangaFilter(
        makeFilterModel([
          customFieldsCriterion([mangaConditionsOf("NOT_NULL")]),
        ])
      )
    ).toBe("marked");
    expect(
      readMangaFilter(
        makeFilterModel([customFieldsCriterion([mangaConditionsOf("IS_NULL")])])
      )
    ).toBe("unmarked");
    expect(
      readMangaFilter(
        makeFilterModel([
          customFieldsCriterion([
            conditionsOf("EQUALS", ["ja"]),
            mangaConditionsOf("NOT_NULL"),
          ]),
        ])
      )
    ).toBe("marked");
  });

  it("writes a presence, and leaves the other fields alone", () => {
    expect(
      conditionsIn(
        written((model) => mangaFilterQuery(model, "marked")).criteria
      )
    ).toStrictEqual([mangaConditionsOf("NOT_NULL")]);
    expect(
      conditionsIn(
        written((model) => mangaFilterQuery(model, "unmarked")).criteria
      )
    ).toStrictEqual([mangaConditionsOf("IS_NULL")]);
    expect(
      written(
        (model) => mangaFilterQuery(model, ""),
        [mangaConditionsOf("NOT_NULL")]
      ).criteria
    ).toStrictEqual([]);

    // The three compose: language + censorship + manga on the one criterion.
    expect(
      conditionsIn(
        written(
          (model) => mangaFilterQuery(model, "marked"),
          [
            conditionsOf("EQUALS", ["ja"]),
            censorshipConditionsOf("EQUALS", ["censored"]),
          ]
        ).criteria
      )
    ).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      censorshipConditionsOf("EQUALS", ["censored"]),
      mangaConditionsOf("NOT_NULL"),
    ]);
  });
});

describe("the translation-group filter", () => {
  it("reads the groups a library defines", () => {
    expect(readGroupFilter(makeFilterModel())).toStrictEqual(sel());
    expect(
      readGroupFilter(
        makeFilterModel([
          customFieldsCriterion([groupConditionsOf("NOT_NULL")]),
        ])
      )
    ).toStrictEqual(sel("any"));
    expect(
      readGroupFilter(
        makeFilterModel([
          customFieldsCriterion([
            groupConditionsOf("EQUALS", ["Lily Manga", "Aozora"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("", ["Lily Manga", "Aozora"]));
    expect(
      readGroupFilter(
        makeFilterModel([
          customFieldsCriterion([groupConditionsOf("NOT_EQUALS", ["Aozora"])]),
        ])
      )
    ).toStrictEqual(sel("", [], ["Aozora"]));
    expect(
      readGroupFilter(
        makeFilterModel([
          customFieldsCriterion([
            groupConditionsOf("NOT_NULL"),
            conditionsOf("EQUALS", ["ja"]),
          ]),
        ])
      )
    ).toStrictEqual(sel("any"));
  });

  it("writes one condition per selection, and keeps the other fields'", () => {
    expect(
      conditionsIn(
        written((model) => groupFilterQuery(model, sel("", ["Lily Manga"])))
          .criteria
      )
    ).toStrictEqual([groupConditionsOf("EQUALS", ["Lily Manga"])]);
    expect(
      conditionsIn(
        written((model) => groupFilterQuery(model, sel("", [], ["Aozora"])))
          .criteria
      )
    ).toStrictEqual([groupConditionsOf("NOT_EQUALS", ["Aozora"])]);
    expect(
      written(
        (model) => groupFilterQuery(model, sel()),
        [groupConditionsOf("EQUALS", ["Lily Manga"])]
      ).criteria
    ).toStrictEqual([]);
    expect(
      conditionsIn(
        written(
          (model) => groupFilterQuery(model, sel("", ["Aozora"])),
          [
            conditionsOf("EQUALS", ["ja"]),
            censorshipConditionsOf("EQUALS", ["censored"]),
          ]
        ).criteria
      )
    ).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      censorshipConditionsOf("EQUALS", ["censored"]),
      groupConditionsOf("EQUALS", ["Aozora"]),
    ]);
  });
});

describe("the raw filter", () => {
  it("reads the key's presence", () => {
    expect(readOriginalFilter(makeFilterModel())).toBe("");
    expect(
      readOriginalFilter(
        makeFilterModel([
          customFieldsCriterion([originalConditionsOf("NOT_NULL")]),
        ])
      )
    ).toBe("marked");
    expect(
      readOriginalFilter(
        makeFilterModel([
          customFieldsCriterion([
            originalConditionsOf("IS_NULL"),
            groupConditionsOf("EQUALS", ["Aozora"]),
          ]),
        ])
      )
    ).toBe("unmarked");
  });

  it("writes a presence, and drops the criterion when cleared", () => {
    expect(
      conditionsIn(
        written((model) => originalFilterQuery(model, "marked")).criteria
      )
    ).toStrictEqual([originalConditionsOf("NOT_NULL")]);
    expect(
      conditionsIn(
        written((model) => originalFilterQuery(model, "unmarked")).criteria
      )
    ).toStrictEqual([originalConditionsOf("IS_NULL")]);
    expect(
      written(
        (model) => originalFilterQuery(model, ""),
        [originalConditionsOf("NOT_NULL")]
      ).criteria
    ).toStrictEqual([]);
  });
});

describe("removing one condition", () => {
  it("removes only the condition at that place among the field's own", () => {
    expect(
      conditionsIn(
        written(
          (model) => removeConditionQuery(model, FIELD_NAME, 0),
          [
            conditionsOf("EQUALS", ["ja"]),
            groupConditionsOf("EQUALS", ["4K"]),
            mangaConditionsOf("NOT_NULL"),
          ]
        ).criteria
      ),
      "the language goes and the group and the mark stay"
    ).toStrictEqual([
      groupConditionsOf("EQUALS", ["4K"]),
      mangaConditionsOf("NOT_NULL"),
    ]);

    expect(
      conditionsIn(
        written(
          (model) =>
            removeConditionQuery(
              model,
              "plugin.mangaTools.translationGroup",
              0
            ),
          [
            conditionsOf("EQUALS", ["ja"]),
            groupConditionsOf("EQUALS", ["4K"]),
            mangaConditionsOf("NOT_NULL"),
          ]
        ).criteria
      ),
      "the group goes and the language and the mark stay"
    ).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      mangaConditionsOf("NOT_NULL"),
    ]);
  });

  it("counts a field's conditions separately from the criterion's", () => {
    expect(
      conditionsIn(
        written(
          (model) => removeConditionQuery(model, FIELD_NAME, 1),
          [
            groupConditionsOf("EQUALS", ["4K"]),
            conditionsOf("EQUALS", ["ja"]),
            conditionsOf("NOT_EQUALS", ["ko"]),
          ]
        ).criteria
      ),
      "index 1 is the second language condition, not the second condition overall"
    ).toStrictEqual([
      groupConditionsOf("EQUALS", ["4K"]),
      conditionsOf("EQUALS", ["ja"]),
    ]);
  });

  it("drops the criterion when its last condition goes", () => {
    expect(
      written(
        (model) => removeConditionQuery(model, FIELD_NAME, 0),
        [conditionsOf("EQUALS", ["ja"])]
      ).criteria
    ).toStrictEqual([]);
  });

  it("answers null when there is no such condition", () => {
    const model = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    expect(removeConditionQuery(model, FIELD_NAME, 1)).toBeNull();
    expect(removeConditionQuery(model, CENSORSHIP_FIELD_NAME, 0)).toBeNull();
    expect(removeConditionQuery(makeFilterModel(), FIELD_NAME, 0)).toBeNull();
  });
});
