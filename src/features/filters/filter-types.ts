/**
 * The filter model's shared constants and criterion lookups.
 *
 * Kept apart from the two halves that use them — labels and query writing — so
 * neither has to import the other.
 *
 * @packageDocumentation
 */
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  ownField,
} from "@/core/fields";
import type {
  MangaToolsCriterionOption,
  MangaToolsCustomFieldCondition,
  MangaToolsFilterCriterion,
  MangaToolsFilterModel,
  MangaToolsLanguageSelection,
} from "@/core/plugin-api";

/** Stash criterion type for custom-field filters. */
export const CUSTOM_FIELDS_TYPE = "custom_fields";

/**
 * The type this plugin registers its own criterion under, so the "edit filters"
 * dialog can offer a Language card of its own.
 *
 * Deliberately a different type from `custom_fields`, and deliberately not what
 * gets written to the URL — see registerLanguageCriterionOption.
 */
export const LANGUAGE_TYPE = "language";

/**
 * The type each field's card in the "edit filters" dialog is keyed on.
 *
 * Language keeps the type it has always had. The other four get a plugin-prefixed
 * type of their own so they cannot collide with anything Stash or another plugin
 * registers; none of these types ever reaches the URL — the conditions are still
 * stored in the one custom-fields criterion (see registerDialogCriterionOptions).
 *
 * @returns The criterion type for a field name
 */
export const FIELD_CARD_TYPES: { [name: string]: string } = {
  manga: "mangaTools_manga",
  language: LANGUAGE_TYPE,
  censorship: "mangaTools_censorship",
  translationGroup: "mangaTools_translationGroup",
  original: "mangaTools_original",
};

/** Canonical stored keys of the five fields this plugin filters on. */
const FILTER_FIELD_KEYS = new Set([
  FIELD_NAME,
  CENSORSHIP_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
]);

/**
 * Whether a key names one of the plugin's filterable fields.
 *
 * @param key - The stored field key to test.
 * @returns True when the key is one of the plugin's filterable fields
 */
export function isFilterFieldKey(key: string): boolean {
  return FILTER_FIELD_KEYS.has(key);
}

/**
 * A fresh empty selection; callers may mutate the one they receive.
 *
 * @returns A new selection with no modifier and no values
 */
export function emptySelection(): MangaToolsLanguageSelection {
  return { modifier: "", included: [], excluded: [] };
}

/**
 * One of the list model's registered criterion options, by type
 *
 * @param filter - The Stash filter model to search.
 * @param type - The criterion option type to find.
 * @returns The matching criterion option, or null when none is registered
 */
export function findCriterionOption(
  filter: MangaToolsFilterModel,
  type: string
): MangaToolsCriterionOption | null {
  const options = filter?.options?.criterionOptions || [];
  return options.find((option) => option.type === type) ?? null;
}

/**
 * Finds the filter's criterion for language, whether it was made here or typed
 * by hand into the custom-fields card.
 *
 * Both types are accepted because they are the same criterion underneath: one
 * made by the dialog's Language card carries our label, one made by hand carries
 * the generic one. Missing either would let the two surfaces disagree about the
 * filter that is set.
 *
 * Matched on the criterion option's type rather than by importing Stash's
 * CustomFieldsCriterion class, which lives inside its bundle and is not
 * reachable from a plugin.
 *
 * @param filter - The Stash filter model to search.
 * @returns The custom-fields or language criterion, or null when absent
 */
export function customFieldsCriterion(
  filter: MangaToolsFilterModel
): MangaToolsFilterCriterion | null {
  const criteria = filter?.criteria || [];
  for (let i = 0; i < criteria.length; i++) {
    const option = criteria[i]?.criterionOption;
    if (!option) continue;
    if (option.type === CUSTOM_FIELDS_TYPE || option.type === LANGUAGE_TYPE) {
      return criteria[i];
    }
  }
  return null;
}

/**
 * Is this condition about the field stored under `key`?
 *
 * Field names match case-insensitively, which is why the answer comes from
 * ownField rather than from the string the condition carries.
 *
 * @param key - The canonical stored field key to test against.
 * @param condition - The condition to test.
 * @returns True when the condition targets the field stored under `key`
 */
export function isConditionOf(
  key: string,
  condition: MangaToolsCustomFieldCondition
): boolean {
  return !!condition && ownField(condition.field) === key;
}

/**
 * The values of a condition, as codes
 *
 * @param condition - The condition whose values are read.
 * @returns The condition's values as strings
 */
export function conditionValues(
  condition: MangaToolsCustomFieldCondition
): string[] {
  const values = condition.value || [];
  return values.map((v) => String(v));
}
