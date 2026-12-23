/**
 * The Language card's criterion option, as data.
 *
 * Ported from the first block of `tests/sections/07-dialog.js`. Three things
 * matter about the option a plugin adds to Stash's shared list: it goes in once,
 * the criterion it makes is usable, and what reaches the URL is still Stash's
 * custom-fields type. The card itself needs the dialog's DOM and stays in the
 * old suite.
 */
import { describe, expect, it } from "vitest";
import {
  adoptOwnCriterion,
  readOriginalFilter,
} from "../../src/features/filters/filter-query";
import {
  registerDialogCriterionOptions,
  registerLanguageCriterionOption,
} from "../../src/features/filters/filter-registration";
import { FIELD_CARD_TYPES } from "../../src/features/filters/filter-types";
import {
  censorshipConditionsOf,
  customFieldsCriterion,
  groupConditionsOf,
  makeFilterModel,
  mangaConditionsOf,
  originalConditionsOf,
} from "./fakes/filter-model";
import { FIELD_NAME } from "../../src/core/fields";
import { settings } from "../../src/core/settings";

const withLanguageOption = () => {
  const model = makeFilterModel();
  registerLanguageCriterionOption(model);
  return model;
};

describe("the Language card's criterion option", () => {
  it("goes into the shared list once, however often it is registered", () => {
    const model = makeFilterModel();
    const options = model.options?.criterionOptions || [];
    const before = options.length;

    registerLanguageCriterionOption(model);
    expect(options.length, "one card is added").toBe(before + 1);

    registerLanguageCriterionOption(model);
    expect(
      options.length,
      "registering again must not add a second — the list is shared"
    ).toBe(before + 1);
  });

  it("is keyed on its own type and follows the plugin's language", () => {
    const model = makeFilterModel();
    registerLanguageCriterionOption(model, "en-GB");
    let option = model.options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    expect(option, "the card is keyed on its own type").toBeTruthy();
    expect(option?.messageID).toBe("Language");

    registerLanguageCriterionOption(model, "zh-CN");
    option = model.options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    expect(option?.messageID).toBe("语言");
  });

  it("makes a criterion that carries our type and no conditions", () => {
    const option = withLanguageOption().options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    const criterion = option?.makeCriterion();

    expect(
      criterion?.criterionOption?.type,
      "the card cannot open or light up without it"
    ).toBe("language");
    expect(
      criterion?.value,
      "an empty EQUALS matches nothing, so opening the card must not filter"
    ).toStrictEqual([]);
  });

  it("stores itself in the URL as a plain custom field", () => {
    // A stored type of "language" would not resolve on reload: Stash decodes the
    // query string before this option has been registered.
    const option = withLanguageOption().options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    const criterion = option?.makeCriterion();
    expect(criterion?.toQueryParams?.()).toStrictEqual({
      type: "custom_fields",
      value: [],
    });
  });

  it("serialises the criterion it is called on, not the one it was made from", () => {
    // Stash clones a criterion with cloneDeep before committing it: the copy
    // keeps the method but is a different object, so a closure would write a
    // stale value.
    const option = withLanguageOption().options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    const criterion = option?.makeCriterion();
    const cloned = { ...criterion };
    cloned.value = [
      {
        field: "plugin.mangaTools.language",
        modifier: "EQUALS",
        value: ["ja"],
      },
    ];

    expect(cloned.toQueryParams?.().value).toStrictEqual([
      {
        field: "plugin.mangaTools.language",
        modifier: "EQUALS",
        value: ["ja"],
      },
    ]);
  });
});

/** A model carrying one custom-fields criterion and every field card option */
function adoptable(
  conditions: { field: string; modifier: string; value?: unknown[] }[]
) {
  const model = makeFilterModel([customFieldsCriterion(conditions)]);
  registerDialogCriterionOptions(model, "en-GB");
  return model;
}

const language = (field = FIELD_NAME) => [
  { field, modifier: "EQUALS", value: ["ja"] },
];

describe("handing our criterion to its field's card", () => {
  it("swaps the type, and keeps storing it as a custom field", () => {
    const model = adoptable(language());
    const criterion = model.criteria[0];

    adoptOwnCriterion(model);

    expect(
      criterion.criterionOption?.type,
      "Stash has to be told that this is the Language criterion"
    ).toBe("language");
    expect(
      criterion.toQueryParams?.(),
      "the URL must keep carrying custom_fields — the only stored type that " +
        "can be read back on a reload, when this option does not exist yet"
    ).toStrictEqual({ type: "custom_fields", value: language() });
  });

  it("adds two properties and touches nothing else", () => {
    const model = adoptable(language());
    adoptOwnCriterion(model);

    // The other places Stash writes a criterion out are overridden on the
    // custom-fields class; shadowing one of them would file a saved filter under
    // a type nothing can read back.
    expect(Object.keys(model.criteria[0]).sort()).toStrictEqual([
      "criterionOption",
      "toQueryParams",
      "value",
    ]);
  });

  it("survives the clone Stash makes before committing", () => {
    const model = adoptable(language());
    adoptOwnCriterion(model);

    const copy = Object.assign({}, model.criteria[0]);
    expect(copy.criterionOption?.type).toBe("language");
    expect(copy.toQueryParams?.().type).toBe("custom_fields");
  });

  it("reads the criterion it is called on, not the one it was attached to", () => {
    const model = adoptable(language());
    adoptOwnCriterion(model);

    expect(
      model.criteria[0].toQueryParams?.call({ value: [] }).value,
      "a closure would write the stale value into every clone"
    ).toStrictEqual([]);
  });

  it("wraps nothing twice", () => {
    const model = adoptable(language());
    adoptOwnCriterion(model);
    const first = model.criteria[0].toQueryParams;

    adoptOwnCriterion(model);
    expect(model.criteria[0].criterionOption?.type).toBe("language");
    expect(model.criteria[0].toQueryParams, "the same function").toBe(first);
  });

  it("recognises a capitalised field name", () => {
    const model = adoptable(language("plugin.mangaTools.Language"));
    adoptOwnCriterion(model);
    expect(model.criteria[0].criterionOption?.type).toBe("language");
  });

  it("leaves a criterion that is not wholly ours alone", () => {
    for (const conditions of [
      [{ field: "artist", modifier: "EQUALS", value: ["x"] }],
      [
        { field: FIELD_NAME, modifier: "EQUALS", value: ["ja"] },
        { field: "artist", modifier: "EQUALS", value: ["x"] },
      ],
      [],
    ]) {
      const model = adoptable(conditions);
      adoptOwnCriterion(model);
      expect(
        model.criteria[0].criterionOption?.type,
        "adopting another field's criterion would mislabel it"
      ).toBe("custom_fields");
    }
  });

  it("adopts the card for each plugin field", () => {
    const cases: Array<{
      condition: ReturnType<typeof originalConditionsOf>;
      type: string;
    }> = [
      {
        condition: originalConditionsOf("NOT_NULL"),
        type: FIELD_CARD_TYPES.original,
      },
      {
        condition: mangaConditionsOf("NOT_NULL"),
        type: FIELD_CARD_TYPES.manga,
      },
      {
        condition: censorshipConditionsOf("NOT_NULL"),
        type: FIELD_CARD_TYPES.censorship,
      },
      {
        condition: groupConditionsOf("EQUALS", ["4K"]),
        type: FIELD_CARD_TYPES.translationGroup,
      },
    ];
    for (const { condition, type } of cases) {
      const model = adoptable([condition]);
      adoptOwnCriterion(model);
      expect(
        model.criteria[0].criterionOption?.type,
        `the ${type} card opens from its tag`
      ).toBe(type);
      expect(
        model.criteria[0].toQueryParams?.(),
        "and still serialises as custom_fields"
      ).toStrictEqual({ type: "custom_fields", value: [condition] });
    }
  });

  it("keeps the criterion readable after adopting another field", () => {
    const model = adoptable([originalConditionsOf("NOT_NULL")]);
    adoptOwnCriterion(model);
    expect(readOriginalFilter(model)).toBe("marked");
    expect(
      model.criteria[0].criterionOption?.type,
      "reading goes through the adopted criterion"
    ).toBe(FIELD_CARD_TYPES.original);
  });

  it("returns a mixed criterion to the generic option", () => {
    const model = adoptable([originalConditionsOf("NOT_NULL")]);
    adoptOwnCriterion(model);
    expect(model.criteria[0].criterionOption?.type).toBe(
      FIELD_CARD_TYPES.original
    );

    model.criteria[0].value = [
      ...(model.criteria[0].value || []),
      ...language(),
    ];
    adoptOwnCriterion(model);
    expect(
      model.criteria[0].criterionOption?.type,
      "one mixed criterion cannot open two different cards"
    ).toBe("custom_fields");
  });
});

describe("the dialog cards' switches", () => {
  it("removes the cards of fields that are turned off", () => {
    const model = makeFilterModel();
    const options = model.options?.criterionOptions || [];
    const saved = {
      fields: settings.fields,
      fieldLanguage: settings.fieldLanguage,
      fieldCensorship: settings.fieldCensorship,
      fieldTranslationGroup: settings.fieldTranslationGroup,
      fieldOriginal: settings.fieldOriginal,
    };
    try {
      settings.fields = true;
      settings.fieldLanguage = true;
      settings.fieldCensorship = true;
      registerDialogCriterionOptions(model, "en");
      const types = () => options.map((option) => option.type);
      expect(types()).toContain("language");
      expect(types()).toContain("mangaTools_censorship");

      settings.fieldLanguage = false;
      settings.fieldCensorship = false;
      registerDialogCriterionOptions(model, "en");
      expect(types()).not.toContain("language");
      expect(types()).not.toContain("mangaTools_censorship");

      settings.fieldLanguage = true;
      registerDialogCriterionOptions(model, "en");
      expect(types()).toContain("language");
    } finally {
      Object.assign(settings, saved);
    }
  });
});
