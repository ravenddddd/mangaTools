/**
 * Reading, writing and querying the plugin's conditions in Stash's filter.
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
  MangaToolsHistory,
  MangaToolsLanguageSelection,
  MangaToolsMangaState,
} from "@/core/plugin-api";
import {
  CUSTOM_FIELDS_TYPE,
  LANGUAGE_TYPE,
  cardTypeForFieldKey,
  conditionValues,
  customFieldsCriterion,
  emptySelection,
  findCriterionOption,
  isConditionOf,
  isFieldCardType,
} from "./filter-types";
import {
  type CensorshipValue,
  normalizeCensorship,
} from "@/core/fields/censorship";
import { replaceSearch } from "@/core/location";

/**
 * The card type for a criterion that wholly belongs to one plugin field, or null
 * when it is mixed, empty or names a field outside this plugin's five filterable
 * fields.
 *
 * @param criterion - The custom-fields criterion to inspect
 * @returns The single field's card type, or null
 */
function cardTypeOfCriterion(
  criterion: MangaToolsFilterCriterion | null
): string | null {
  const conditions = criterion?.value || [];
  if (!conditions.length) return null;

  const key = ownField(conditions[0].field);
  const type = cardTypeForFieldKey(key);
  if (!type) return null;
  return conditions.every((condition) => isConditionOf(key, condition))
    ? type
    : null;
}

/** Puts back the generic custom-fields option if a card type was adopted */
function restoreGenericOption(
  filter: MangaToolsFilterModel,
  criterion: MangaToolsFilterCriterion
): void {
  const current = criterion.criterionOption?.type;
  if (!current || !isFieldCardType(current)) return;
  const generic = findCriterionOption(filter, CUSTOM_FIELDS_TYPE);
  if (generic) criterion.criterionOption = generic;
}

/**
 * Gives a criterion that belongs wholly to one plugin field that field's dialog
 * card option for this session, so Stash's card and tag controls open or edit
 * that card instead of the generic custom-fields one.
 *
 * It stays stored as `custom_fields` because the URL is decoded before the card
 * options exist. Own properties swap `criterionOption`, while `toQueryParams`
 * still serialises as `custom_fields`. Mixed-field criteria get the generic
 * option back, since one criterion carries one option type. Re-applied each
 * render because URL changes decode into fresh criteria, and the dialog works on
 * a cloneDeep that carries the own properties across. Attaching after Stash has
 * drawn its tag is fine for controls that read criterionOption on click. Tag
 * wording is repaired in the DOM instead (relabelAllListTags).
 *
 * @param filter - The Stash filter model whose criterion is adopted
 */
export function adoptOwnCriterion(filter: MangaToolsFilterModel): void {
  const criterion = customFieldsCriterion(filter);
  if (!criterion) return;

  const type = cardTypeOfCriterion(criterion);
  if (!type) {
    restoreGenericOption(filter, criterion);
    return;
  }
  if (criterion.criterionOption?.type === type) return;

  const option = findCriterionOption(filter, type);
  if (!option) {
    restoreGenericOption(filter, criterion);
    return;
  }

  criterion.criterionOption = option;
  criterion.toQueryParams = function (this: MangaToolsFilterCriterion) {
    return { type: CUSTOM_FIELDS_TYPE, value: this.value };
  };
}

/**
 * Reads one valued field's part of the filter, ignoring whatever else it holds.
 *
 * Anything this does not recognise — another field, or a modifier that is not
 * one of ours — is simply not reported, which is what makes a section safe to
 * sit alongside a hand-built custom-field filter.
 */
function readValued(
  filter: MangaToolsFilterModel,
  key: string
): MangaToolsLanguageSelection {
  const criterion = customFieldsCriterion(filter);
  if (!criterion?.value) return emptySelection();

  const selection = emptySelection();

  criterion.value.forEach((condition) => {
    if (!isConditionOf(key, condition)) return;

    if (condition.modifier === "NOT_NULL") selection.modifier = "any";
    else if (condition.modifier === "IS_NULL") selection.modifier = "none";
    else if (condition.modifier === "EQUALS") {
      selection.included = conditionValues(condition);
    } else if (condition.modifier === "NOT_EQUALS") {
      selection.excluded = conditionValues(condition);
    }
  });

  return selection;
}

/**
 * Reads one presence field's state, ignoring whatever else the filter holds.
 *
 * A presence carries one value and means one thing by being there, so "the key
 * is there" is the whole of the question — the same one isOriginal asks of
 * the raw mark and isManga of the mark. `setField` deletes a key written
 * empty, so a gallery that stopped being the original has no key at all rather
 * than an empty one, which is what keeps the two the same question.
 */
function readPresence(
  filter: MangaToolsFilterModel,
  key: string
): MangaToolsMangaState {
  const criterion = customFieldsCriterion(filter);
  if (!criterion?.value) return "";

  let state: MangaToolsMangaState = "";
  criterion.value.forEach((condition) => {
    if (!isConditionOf(key, condition)) return;

    if (condition.modifier === "NOT_NULL") state = "marked";
    else if (condition.modifier === "IS_NULL") state = "unmarked";
  });

  return state;
}

/**
 * Reads the language part of the filter. See readValued for the rules
 *
 * @param filter - The filter model to read
 * @returns The language selection read from the filter
 */
export function readLanguageFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  return readValued(filter, FIELD_NAME);
}

/**
 * Reads the censorship part of the filter. See readValued
 *
 * @param filter - The filter model to read
 * @returns The censorship selection, with values normalised
 */
export function readCensorshipFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  const selection = readValued(filter, CENSORSHIP_FIELD_NAME);
  const canonical = (values: string[]): CensorshipValue[] =>
    values
      .map(normalizeCensorship)
      .filter((value): value is CensorshipValue => value !== "");
  return {
    ...selection,
    included: canonical(selection.included),
    excluded: canonical(selection.excluded),
  };
}

/**
 * Reads the translation group selection from the filter. See readValued
 *
 * @param filter - The filter model to read
 * @returns The translation-group selection read from the filter
 */
export function readGroupFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  return readValued(filter, TRANSLATION_GROUP_FIELD_NAME);
}

/**
 * Reads the manga mark's state from the filter. See readPresence
 *
 * @param filter - The filter model to read
 * @returns The manga mark state read from the filter
 */
export function readMangaFilter(
  filter: MangaToolsFilterModel
): MangaToolsMangaState {
  return readPresence(filter, MANGA_FIELD_NAME);
}

/**
 * Reads the raw state from the filter. See readPresence
 *
 * @param filter - The filter model to read
 * @returns The raw mark state read from the filter
 */
export function readOriginalFilter(
  filter: MangaToolsFilterModel
): MangaToolsMangaState {
  return readPresence(filter, ORIGINAL_FIELD_NAME);
}

/**
 * Adds a language to the included list, or takes it out again.
 *
 * Pure functions rather than methods on a component, because two very different
 * surfaces share this state: the sidebar section and the filter dialog's card.
 * They are laid out differently and they commit at different times — the sidebar
 * writes the URL at once, the dialog waits for Apply — but what a click *means*
 * has to be identical in both. Keeping the meaning here and the rendering there
 * is what prevents them drifting apart.
 *
 * @param selection - The current selection
 * @param code - The code to add to or remove from the included list
 * @returns The selection with the code toggled in the included list
 */
export function toggleIncluded(
  selection: MangaToolsLanguageSelection,
  code: string
): MangaToolsLanguageSelection {
  const already = selection.included.indexOf(code) !== -1;

  return {
    modifier: "",
    included: already
      ? selection.included.filter((c) => c !== code)
      : selection.included.concat([code]),
    // A language is included or excluded, never both: EQUALS and NOT_EQUALS for
    // one value is a contradiction and matches nothing.
    excluded: selection.excluded.filter((c) => c !== code),
  };
}

/**
 * The same, on the excluded side
 *
 * @param selection - The current selection
 * @param code - The code to add to or remove from the excluded list
 * @returns The selection with the code toggled in the excluded list
 */
export function toggleExcluded(
  selection: MangaToolsLanguageSelection,
  code: string
): MangaToolsLanguageSelection {
  const already = selection.excluded.indexOf(code) !== -1;

  return {
    modifier: "",
    included: selection.included.filter((c) => c !== code),
    excluded: already
      ? selection.excluded.filter((c) => c !== code)
      : selection.excluded.concat([code]),
  };
}

/**
 * (Any) or (None): the two states a language field can be in with no particular
 * value asked for.
 *
 * The lists are dropped rather than kept. They cannot be expressed at the same
 * time as a modifier — only the modifier survives into the query — and quietly
 * discarding them later would be worse than making the choice visible now.
 *
 * @param _selection - The current selection, whose lists are dropped
 * @param modifier - The presence modifier to apply, any or none
 * @returns A selection carrying only the modifier
 */
export function withModifier(
  _selection: MangaToolsLanguageSelection,
  modifier: "any" | "none"
): MangaToolsLanguageSelection {
  return { modifier: modifier, included: [], excluded: [] };
}

/**
 * Back to the default, which is "no restriction at all"
 *
 * @param selection - The selection to clear the modifier from
 * @returns The selection with the modifier cleared
 */
export function withoutModifier(
  selection: MangaToolsLanguageSelection
): MangaToolsLanguageSelection {
  return {
    modifier: "",
    included: selection.included.slice(),
    excluded: selection.excluded.slice(),
  };
}

/**
 * Is this asking for nothing?
 *
 * @param selection - The selection to test
 * @returns True when the selection asks for nothing
 */
export function isEmptySelection(
  selection: MangaToolsLanguageSelection
): boolean {
  return (
    !selection.modifier &&
    !selection.included.length &&
    !selection.excluded.length
  );
}

/**
 * Are these the same request? Compared as sets, so click order cannot matter
 *
 * @param a - One selection to compare
 * @param b - The other selection to compare
 * @returns True when both selections encode the same request
 */
export function sameSelection(
  a: MangaToolsLanguageSelection,
  b: MangaToolsLanguageSelection
): boolean {
  return (
    a.modifier === b.modifier &&
    sameCodes(a.included, b.included) &&
    sameCodes(a.excluded, b.excluded)
  );
}

function sameCodes(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;

  const x = a.slice().sort();
  const y = b.slice().sort();
  for (let i = 0; i < x.length; i++) {
    if (x[i] !== y[i]) return false;
  }
  return true;
}

/**
 * The conditions a valued selection turns into.
 *
 * (Any) and (None) are a presence question rather than a value one, so they
 * become NOT_NULL / IS_NULL; anything else is the include and exclude lists,
 * which is all a value filter can say.
 *
 * @param key - The field key the conditions are for
 * @param selection - The valued selection to turn into conditions
 * @returns The conditions for the valued selection
 */
export function valuedConditions(
  key: string,
  selection: MangaToolsLanguageSelection
): MangaToolsCustomFieldCondition[] {
  if (selection.modifier === "any") {
    return [{ field: key, modifier: "NOT_NULL" }];
  }
  if (selection.modifier === "none") {
    return [{ field: key, modifier: "IS_NULL" }];
  }

  const conditions: MangaToolsCustomFieldCondition[] = [];
  if (selection.included.length) {
    conditions.push({
      field: key,
      modifier: "EQUALS",
      value: selection.included.slice(),
    });
  }
  if (selection.excluded.length) {
    conditions.push({
      field: key,
      modifier: "NOT_EQUALS",
      value: selection.excluded.slice(),
    });
  }
  return conditions;
}

/**
 * The condition a presence state turns into, or none for "not asked for"
 *
 * @param key - The field key the conditions are for
 * @param state - The presence state to turn into a condition
 * @returns The conditions for the presence state
 */
export function presenceConditions(
  key: string,
  state: MangaToolsMangaState
): MangaToolsCustomFieldCondition[] {
  if (state === "marked") return [{ field: key, modifier: "NOT_NULL" }];
  if (state === "unmarked") return [{ field: key, modifier: "IS_NULL" }];
  return [];
}

/**
 * The query parameters for the filter with one field's conditions replaced.
 *
 * Every condition for that field is replaced and the rest are kept, so this
 * composes with a hand-made custom-field filter instead of discarding it. Case
 * variants of the field name go too, so a criterion a user typed as
 * "plugin.mangaTools.Language" cannot end up holding two conditions for one
 * field.
 *
 * The criterion is the *same* one for every field — there is one custom-fields
 * criterion per list, holding a condition per field — so this merges into
 * whichever is already there rather than adding a second.
 *
 * The model is cloned because it is Stash's live state object; mutating it in
 * place would change the filter without telling anything to re-render.
 *
 * `adopt` asks for this plugin's Language option in preference to Stash's plain
 * custom-fields one when a criterion has to be created, so a language filter set
 * from the sidebar already carries its card type. Other fields create the
 * generic option and adopt their card when rendered (see adoptOwnCriterion).
 * Falls back either way, because the two are the same criterion underneath.
 */
function queryFor(
  filter: MangaToolsFilterModel,
  key: string,
  conditions: MangaToolsCustomFieldCondition[],
  adopt: boolean
): string | null {
  return fieldConditionsQuery(filter, [{ field: key, conditions }], adopt);
}

/**
 * The query parameters with any number of fields' conditions replaced at once.
 *
 * The dialog's field cards are edited independently and committed together on
 * Apply, so their changes have to go into one clone and one URL write: two
 * separate writes from the same model would each keep the other's old value and
 * the last one would win. Every field named in `updates` has its conditions
 * replaced; conditions for any other field, and every other criterion, are kept.
 *
 * `adopt` asks for the Language option in preference to Stash's plain
 * custom-fields one when a criterion has to be created (see queryFor).
 *
 * @param filter - The filter model to clone and edit
 * @param updates - The fields whose conditions are replaced
 * @param adopt - Whether to prefer the plugin's language criterion option
 * @returns The new query string, or null when it cannot be built
 */
export function fieldConditionsQuery(
  filter: MangaToolsFilterModel,
  updates: {
    field: string;
    conditions: MangaToolsCustomFieldCondition[];
  }[],
  adopt: boolean
): string | null {
  if (!filter || typeof filter.clone !== "function") return null;

  const language = adopt ? findCriterionOption(filter, LANGUAGE_TYPE) : null;
  const option = language ?? findCriterionOption(filter, CUSTOM_FIELDS_TYPE);
  if (!option) return null;

  return withCustomFieldConditions(
    filter,
    (current) => {
      const kept: MangaToolsCustomFieldCondition[] = [];
      for (let j = 0; j < current.length; j++) {
        let replaced = false;
        for (let k = 0; k < updates.length; k++) {
          if (isConditionOf(updates[k].field, current[j])) {
            replaced = true;
            break;
          }
        }
        if (!replaced) kept.push(current[j]);
      }
      return kept.concat(...updates.map((update) => update.conditions));
    },
    option
  );
}

/**
 * The custom-fields criterion lifecycle shared by the query builders above,
 * `removeConditionQuery` and the sidebar's candidate scope: clone the model,
 * replace the criterion's conditions with what `replace` returns, create the
 * criterion when one is needed and an option was given, and drop it when it
 * would hold nothing.
 */
function editedCustomFields(
  filter: MangaToolsFilterModel,
  replace: (
    current: MangaToolsCustomFieldCondition[]
  ) => MangaToolsCustomFieldCondition[],
  option?: MangaToolsCriterionOption | null
): MangaToolsFilterModel | null {
  if (!filter || typeof filter.clone !== "function") return null;

  const next = filter.clone();
  let criterion = customFieldsCriterion(next);
  const all = replace(criterion?.value || []);

  if (!all.length) {
    // Nothing left to say: drop the criterion rather than leave an empty one,
    // which would show as a filter tag with no meaning.
    next.criteria = (next.criteria || []).filter((c) => c !== criterion);
  } else {
    if (!criterion) {
      if (!option) return null;
      criterion = option.makeCriterion();
      next.criteria = (next.criteria || []).concat([criterion]);
    }
    criterion.value = all;
  }

  return next;
}

/** The encoded form of `editedCustomFields`, or null when there is no edit */
function withCustomFieldConditions(
  filter: MangaToolsFilterModel,
  replace: (
    current: MangaToolsCustomFieldCondition[]
  ) => MangaToolsCustomFieldCondition[],
  option?: MangaToolsCriterionOption | null
): string | null {
  const next = editedCustomFields(filter, replace, option);
  return next ? next.makeQueryParameters() : null;
}

/**
 * The query parameters with one condition of a field removed.
 *
 * Stash draws one tag per condition of a custom-fields criterion and hands the
 * tag's ✗ both the criterion and the condition's index — but its list toolbar
 * throws the index away and removes the whole criterion by type. Every field here
 * shares that one criterion, so one tag's ✗ took every field's filter down with
 * it. This removes the one condition the clicked tag stands for and leaves the
 * rest of the criterion, and every other criterion, alone.
 *
 * `index` is the condition's place among the conditions for `key` — the order
 * Stash draws their tags in. Null when there is no such condition, which is the
 * case the caller leaves to Stash.
 *
 * @param filter - The filter model to clone and edit
 * @param key - The field key whose condition is removed
 * @param index - The condition's place among the conditions for the key
 * @returns The new query string, or null when nothing changes
 */
export function removeConditionQuery(
  filter: MangaToolsFilterModel,
  key: string,
  index: number
): string | null {
  if (!filter || typeof filter.clone !== "function") return null;

  const conditions = customFieldsCriterion(filter)?.value;
  if (!conditions) return null;

  let seen = 0;
  let target = -1;
  for (let i = 0; i < conditions.length; i++) {
    if (!isConditionOf(key, conditions[i])) continue;
    if (seen === index) {
      target = i;
      break;
    }
    seen++;
  }
  if (target < 0) return null;

  return withCustomFieldConditions(filter, (current) =>
    current.filter((_, i) => i !== target)
  );
}

/**
 * The list's Stash filter input with one field's conditions left out.
 *
 * The sidebar's linked options ask Stash which galleries match the filter
 * without the section's own condition: a language selection should narrow the
 * translation groups offered, but not the languages offered by the language
 * section itself. Everything else in the filter — the other plugin fields and
 * Stash's own criteria — stays in the scope.
 *
 * Null when the model cannot answer, e.g. a malformed model. The caller then
 * leaves its options unfiltered rather than showing none.
 *
 * @param filter - The filter model to clone and edit
 * @param fieldKey - The field key whose conditions are left out
 * @returns The filter input without that field, or null when it cannot be built
 */
export function galleryFilterWithoutField(
  filter: MangaToolsFilterModel,
  fieldKey: string
): Record<string, unknown> | null {
  const next = editedCustomFields(filter, (current) =>
    current.filter((condition) => !isConditionOf(fieldKey, condition))
  );
  if (!next) return null;

  const makeFilter = next.makeFilter;
  if (typeof makeFilter !== "function") return null;
  const result = makeFilter.call(next);
  return result && typeof result === "object" ? result : null;
}

/**
 * Reports a filter change the way Stash does it: by replacing the URL.
 *
 * Stash's own list hook re-reads the query string on every location change, so
 * this is the supported route into its filter state — and it is what makes the
 * tag, the result count, pagination and a bookmarkable URL all follow along for
 * free. `replace` rather than `push`, matching that hook, so changing a filter
 * does not fill up the back button.
 *
 * The sidebar's own filter sections take a `setFilter` callback instead, which a
 * plugin is never handed; this reaches the same state through the other door.
 *
 * `what` names the field in the one place this can fail: a list that offers no
 * custom-fields criterion to attach the filter to at all.
 */
function applyQuery(
  history: MangaToolsHistory,
  search: string | null,
  what: string
): void {
  if (search === null) {
    console.error(
      "[mangaTools] this list has no custom-fields filter, so the " +
        what +
        " filter is unavailable"
    );
    return;
  }

  replaceSearch(history, search);
}

function fieldOps<T>(
  query: (filter: MangaToolsFilterModel, value: T) => string | null,
  what: string
) {
  return {
    query,
    apply: (
      filter: MangaToolsFilterModel,
      history: MangaToolsHistory,
      value: T
    ) => applyQuery(history, query(filter, value), what),
  };
}

function valuedFieldOps(key: string, what: string, adopt = false) {
  return fieldOps(
    (filter: MangaToolsFilterModel, selection: MangaToolsLanguageSelection) =>
      queryFor(filter, key, valuedConditions(key, selection), adopt),
    what
  );
}

function presenceFieldOps(key: string, what: string) {
  return fieldOps(
    (filter: MangaToolsFilterModel, state: MangaToolsMangaState) =>
      queryFor(filter, key, presenceConditions(key, state), false),
    what
  );
}

const LANGUAGE_OPS = valuedFieldOps(FIELD_NAME, "language", true);
const CENSORSHIP_OPS = valuedFieldOps(CENSORSHIP_FIELD_NAME, "censorship");
const GROUP_OPS = valuedFieldOps(
  TRANSLATION_GROUP_FIELD_NAME,
  "translation group"
);
const MANGA_OPS = presenceFieldOps(MANGA_FIELD_NAME, "manga");
const ORIGINAL_OPS = presenceFieldOps(ORIGINAL_FIELD_NAME, "raw");

/**
 * Encodes a language selection into a filter query string.
 *
 * @param filter - The filter model to encode
 * @param value - The language selection to encode
 * @returns The query string, or null when the filter cannot be built
 */
export const languageFilterQuery = LANGUAGE_OPS.query;
/**
 * Applies a language selection to the list's URL.
 *
 * @param filter - The filter model to encode
 * @param history - The history whose search is replaced
 * @param value - The language selection to apply
 */
export const applyLanguage = LANGUAGE_OPS.apply;
/**
 * Encodes a censorship selection into a filter query string.
 *
 * @param filter - The filter model to encode
 * @param value - The censorship selection to encode
 * @returns The query string, or null when the filter cannot be built
 */
export const censorshipFilterQuery = CENSORSHIP_OPS.query;
/**
 * Applies a censorship selection to the list's URL.
 *
 * @param filter - The filter model to encode
 * @param history - The history whose search is replaced
 * @param value - The censorship selection to apply
 */
export const applyCensorship = CENSORSHIP_OPS.apply;
/**
 * Encodes a translation-group selection into a filter query string.
 *
 * @param filter - The filter model to encode
 * @param value - The translation-group selection to encode
 * @returns The query string, or null when the filter cannot be built
 */
export const groupFilterQuery = GROUP_OPS.query;
/**
 * Applies a translation-group selection to the list's URL.
 *
 * @param filter - The filter model to encode
 * @param history - The history whose search is replaced
 * @param value - The translation-group selection to apply
 */
export const applyGroup = GROUP_OPS.apply;
/**
 * Encodes a manga-mark selection into a filter query string.
 *
 * @param filter - The filter model to encode
 * @param value - The manga mark state to encode
 * @returns The query string, or null when the filter cannot be built
 */
export const mangaFilterQuery = MANGA_OPS.query;
/**
 * Applies a manga-mark selection to the list's URL.
 *
 * @param filter - The filter model to encode
 * @param history - The history whose search is replaced
 * @param value - The manga mark state to apply
 */
export const applyManga = MANGA_OPS.apply;
/**
 * Encodes an original-text selection into a filter query string.
 *
 * @param filter - The filter model to encode
 * @param value - The original-text state to encode
 * @returns The query string, or null when the filter cannot be built
 */
export const originalFilterQuery = ORIGINAL_OPS.query;
/**
 * Applies an original-text selection to the list's URL.
 *
 * @param filter - The filter model to encode
 * @param history - The history whose search is replaced
 * @param value - The original-text state to apply
 */
export const applyOriginal = ORIGINAL_OPS.apply;
