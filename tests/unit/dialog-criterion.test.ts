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
import { registerLanguageCriterionOption } from "../../src/filters/filter-model";
import { makeFilterModel } from "./fakes/filter-model";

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

  it("is keyed on its own type and labelled with Stash's word for language", () => {
    const option = withLanguageOption().options?.criterionOptions?.find(
      (candidate) => candidate.type === "language"
    );
    expect(option, "the card is keyed on its own type").toBeTruthy();
    expect(option?.messageID).toBe("config.ui.language.heading");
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
