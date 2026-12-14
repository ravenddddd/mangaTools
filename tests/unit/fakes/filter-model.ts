/**
 * Stash's list-filter model, as a unit test needs it.
 *
 * The plugin never rebuilds Stash's own encoding: it clones the live model and
 * asks it for its query parameters, which is what keeps the URL format Stash's
 * business. So the fake here does the same two things the real model does —
 * `clone` and `makeQueryParameters` — and records the criteria it was handed
 * instead of producing a URL. Asserting on Stash's encoding would be testing
 * the wrong thing, and it would drift with Stash.
 *
 * Conditions and selections are built by the same fixtures the old smoke
 * section used, so a ported assertion reads the way it did.
 */
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterCriterion,
  MangaToolsFilterModel,
  MangaToolsLanguageSelection,
} from "../../../src/core/plugin-api";

/** Criteria handed to `makeQueryParameters`, by the most recent call */
export const encodedCriteria: MangaToolsFilterCriterion[][] = [];

const CUSTOM_FIELDS_OPTION = {
  type: "custom_fields",
  messageID: "custom_fields",
  makeCriterion: (): MangaToolsFilterCriterion => ({
    criterionOption: { type: "custom_fields" },
    value: [],
  }),
};

/** A model with the custom-fields criterion the plugin composes with */
export function makeFilterModel(
  criteria: MangaToolsFilterCriterion[] = []
): MangaToolsFilterModel {
  return {
    criteria,
    options: { criterionOptions: [CUSTOM_FIELDS_OPTION] },
    clone() {
      // `this.criteria`, not the array it was built with: a model can be
      // re-configured from a query string, and Stash clones its own state.
      return makeFilterModel(
        this.criteria.map((criterion) => ({
          criterionOption: { ...criterion.criterionOption },
          value: (criterion.value || []).map((condition) =>
            // A copy with no `value` key when the condition carries none:
            // Stash's own conditions omit it, and toStrictEqual says so.
            conditionOf(
              condition.field,
              condition.modifier,
              condition.value === undefined ? undefined : [...condition.value]
            )
          ),
        }))
      );
    },
    makeQueryParameters() {
      // Recorded as well as encoded, so a test can assert on the criteria that
      // reached the encoder rather than on the plugin's guesses at the format.
      encodedCriteria.push(this.criteria);
      return "ENCODED(" + JSON.stringify(this.criteria) + ")";
    },
    makeFilter() {
      // The shape Stash's own makeFilter produces for the parts this plugin
      // filters on: custom-field conditions under `custom_fields`, and any
      // other criterion under its own type.
      const output: Record<string, unknown> = {};
      for (const criterion of this.criteria) {
        const type = criterion.criterionOption?.type;
        if (!type) continue;
        if (type === "custom_fields" || type === "language") {
          output.custom_fields = (criterion.value || []).map((condition) =>
            conditionOf(
              condition.field,
              condition.modifier,
              condition.value === undefined ? undefined : [...condition.value]
            )
          );
        } else {
          output[type] = criterion.value;
        }
      }
      return output;
    },
  };
}

/** The conditions in the most recent query the plugin asked Stash to encode */
export function encodedConditions(): MangaToolsCustomFieldCondition[] {
  const criteria = encodedCriteria[encodedCriteria.length - 1] || [];
  return criteria.flatMap((criterion) => criterion.value || []);
}

/** A custom-fields criterion holding the given conditions */
export function customFieldsCriterion(
  conditions: MangaToolsCustomFieldCondition[]
): MangaToolsFilterCriterion {
  return { criterionOption: { type: "custom_fields" }, value: conditions };
}

/** The shape of one field's selection: any/none, or included and excluded */
export function sel(
  modifier?: "" | "any" | "none",
  included?: string[],
  excluded?: string[]
): MangaToolsLanguageSelection {
  return {
    modifier: modifier || "",
    included: included || [],
    excluded: excluded || [],
  };
}

/** A condition on one of the plugin's fields, without a value when there is none */
function conditionOf(
  field: string,
  modifier: string,
  value?: unknown[]
): MangaToolsCustomFieldCondition {
  const condition: MangaToolsCustomFieldCondition = { field, modifier };
  if (value !== undefined) condition.value = value;
  return condition;
}

export const conditionsOf = (modifier: string, value?: unknown[]) =>
  conditionOf("plugin.mangaTools.language", modifier, value);

export const censorshipConditionsOf = (modifier: string, value?: unknown[]) =>
  conditionOf("plugin.mangaTools.censorship", modifier, value);

export const mangaConditionsOf = (modifier: string) =>
  conditionOf("plugin.mangaTools.manga", modifier);

export const groupConditionsOf = (modifier: string, value?: unknown[]) =>
  conditionOf("plugin.mangaTools.translationGroup", modifier, value);

export const originalConditionsOf = (modifier: string) =>
  conditionOf("plugin.mangaTools.original", modifier);
