/** Reading, writing and querying the plugin's conditions in Stash's filter. */
import * as mtFields from "@/core/fields";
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
  EMPTY_SELECTION,
  LANGUAGE_TYPE,
  conditionValues,
  customFieldsCriterion,
  isConditionOf,
} from "./filter-types";

/**
 * Is this criterion, as a whole, the language filter?
 *
 * *All* of its conditions, not any of them: a criterion that also carries another
 * field is not ours, and calling it ours would mislabel it and — worse — hand it
 * to Stash as the Language criterion. An empty one is not ours either; there is
 * nothing in it to recognise.
 *
 * Stricter than readLanguageFilter, which reports whatever it recognises and
 * ignores the rest. That is the right reading for a filter someone built by hand;
 * this one answers the different question "may we call this criterion ours".
 */
function isLanguageCriterion(
  criterion: MangaToolsFilterCriterion | null
): boolean {
  const conditions = criterion?.value || [];
  if (!conditions.length) return false;

  for (let i = 0; i < conditions.length; i++) {
    if (!isConditionOf(mtFields.FIELD_NAME, conditions[i])) return false;
  }

  return true;
}

/** The filter's criterion, if it is ours and nothing else's */
export function languageCriterionOf(
  filter: MangaToolsFilterModel
): MangaToolsFilterCriterion | null {
  const criterion = customFieldsCriterion(filter);
  return criterion && isLanguageCriterion(criterion) ? criterion : null;
}

/**
 * Hands the filter's language criterion over to Stash's own controls.
 *
 * The criterion is stored as a custom field and has to be — the query string is
 * read back before this plugin's option exists, so a stored type of "language"
 * would not resolve (see registerLanguageCriterionOption). But that leaves Stash
 * treating it as a custom field: its tag opens the custom-fields card, our card
 * never shows as the one in use, and it has no ✗ beside it. Two own properties
 * settle all three without touching the stored type.
 *
 *   criterionOption  our Language option, so everything that asks a criterion
 *                    which card it belongs to — the tag's click, the card's
 *                    remove button, the dialog's "is this in use" test — answers
 *                    "language".
 *   toQueryParams    the stored form, back to a custom field. Without it the swap
 *                    above would reach the URL and write `language` there, which
 *                    nothing can read back on a reload.
 *
 * Own properties on the criterion rather than a patch on its class, re-applied on
 * every render: each URL change decodes into fresh criteria, and the dialog works
 * on a cloneDeep of the filter, which carries own properties across.
 *
 * That it can be attached this late — after Stash has long since drawn its tag —
 * is the point: what it changes is read when the user *clicks*, not when Stash
 * renders. The tag's wording cannot rely on that and is repaired in the DOM
 * instead; see relabelTags.
 */
export function adoptLanguageCriterion(filter: MangaToolsFilterModel): void {
  const criterion = languageCriterionOf(filter);
  if (!criterion) return;
  if (
    criterion.criterionOption &&
    criterion.criterionOption.type === LANGUAGE_TYPE
  ) {
    return;
  }

  const options = filter.options?.criterionOptions || [];
  let option: MangaToolsCriterionOption | null = null;
  for (let i = 0; i < options.length; i++) {
    if (options[i].type === LANGUAGE_TYPE) option = options[i];
  }
  if (!option) return;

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
  if (!criterion?.value) return EMPTY_SELECTION;

  const selection: MangaToolsLanguageSelection = {
    modifier: "",
    included: [],
    excluded: [],
  };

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
 * is there" is the whole of the question — the same one mtFields.isOriginal asks of
 * the raw mark and mtFields.isManga of the mark. `mtFields.setField` deletes a key written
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

/** Reads the language part of the filter. See readValued for the rules */
export function readLanguageFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  return readValued(filter, mtFields.FIELD_NAME);
}

/** Reads the censorship part of the filter. See readValued */
export function readCensorshipFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  return readValued(filter, mtFields.CENSORSHIP_FIELD_NAME);
}

/** Reads the translation group selection from the filter. See readValued */
export function readGroupFilter(
  filter: MangaToolsFilterModel
): MangaToolsLanguageSelection {
  return readValued(filter, mtFields.TRANSLATION_GROUP_FIELD_NAME);
}

/** Reads the manga mark's state from the filter. See readPresence */
export function readMangaFilter(
  filter: MangaToolsFilterModel
): MangaToolsMangaState {
  return readPresence(filter, mtFields.MANGA_FIELD_NAME);
}

/** Reads the raw state from the filter. See readPresence */
export function readOriginalFilter(
  filter: MangaToolsFilterModel
): MangaToolsMangaState {
  return readPresence(filter, mtFields.ORIGINAL_FIELD_NAME);
}

/**
 * Changes to a selection.
 *
 * Pure functions rather than methods on a component, because two very different
 * surfaces share this state: the sidebar section and the filter dialog's card.
 * They are laid out differently and they commit at different times — the sidebar
 * writes the URL at once, the dialog waits for Apply — but what a click *means*
 * has to be identical in both, or the two drift apart and a filter set in one is
 * not the filter the other shows. Keeping the meaning here and the rendering
 * there is what prevents that.
 */

/** Adds a language to the included list, or takes it out again */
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

/** The same, on the excluded side */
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
 */
export function withModifier(
  _selection: MangaToolsLanguageSelection,
  modifier: "any" | "none"
): MangaToolsLanguageSelection {
  return { modifier: modifier, included: [], excluded: [] };
}

/** Back to the default, which is "no restriction at all" */
export function withoutModifier(
  selection: MangaToolsLanguageSelection
): MangaToolsLanguageSelection {
  return {
    modifier: "",
    included: selection.included.slice(),
    excluded: selection.excluded.slice(),
  };
}

/** Is this asking for nothing? */
export function isEmptySelection(
  selection: MangaToolsLanguageSelection
): boolean {
  return (
    !selection.modifier &&
    !selection.included.length &&
    !selection.excluded.length
  );
}

/** Are these the same request? Compared as sets, so click order cannot matter */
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

/** The condition a presence state turns into, or none for "not asked for" */
export function presenceConditions(
  key: string,
  state: MangaToolsMangaState
): MangaToolsCustomFieldCondition[] {
  if (state === "marked") return [{ field: key, modifier: "NOT_NULL" }];
  if (state === "unmarked") return [{ field: key, modifier: "IS_NULL" }];
  return [];
}

/** The conditions a language selection turns into. See valuedConditions */
export function selectionConditions(
  selection: MangaToolsLanguageSelection
): MangaToolsCustomFieldCondition[] {
  return valuedConditions(mtFields.FIELD_NAME, selection);
}

/**
 * The query parameters for the filter with this selection applied, or null when
 * the filter offers no custom-fields criterion to attach it to.
 *
 * Every language condition is replaced and the rest are kept, so this composes
 * with a hand-made custom-field filter instead of discarding it. Case variants
 * of the field name go too, so a criterion a user typed as
 * "plugin.mangaTools.Language" cannot end up holding two conditions for one
 * field.
 *
 * The model is cloned because it is Stash's live state object; mutating it in
 * place would change the filter without telling anything to re-render.
 */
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
 * `adopt` asks for this plugin's own criterion option in preference to Stash's
 * plain custom-fields one, and only the language field has one: the dialog's
 * Language card registers it, so a filter set from the sidebar shows as that
 * card rather than as a generic custom field. Falls back either way, because
 * the two are the same criterion underneath.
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
 * custom-fields one when a criterion has to be created, which is what lets a
 * language filter show as this plugin's Language card (see queryFor).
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

  const options = filter.options?.criterionOptions || [];
  let option: MangaToolsCriterionOption | null = null;
  for (let i = 0; i < options.length; i++) {
    if (options[i].type === CUSTOM_FIELDS_TYPE) option = options[i];
    if (adopt && options[i].type === LANGUAGE_TYPE) option = options[i];
  }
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
 * Null when the model cannot answer: a list from an older Stash without
 * `makeFilter`, or a malformed model. The caller then leaves its options
 * unfiltered rather than showing none.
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
 * Replaces the filter's query string in the current history entry.
 *
 * Stash's list hook re-reads the URL on every location change, so this is the
 * one write path every filter surface takes.
 */
export function replaceSearch(
  history: MangaToolsHistory,
  search: string
): void {
  history.replace(Object.assign({}, history.location, { search: search }));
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

/** The query parameters for the filter with this language selection applied */
export function languageFilterQuery(
  filter: MangaToolsFilterModel,
  selection: MangaToolsLanguageSelection
): string | null {
  return queryFor(
    filter,
    mtFields.FIELD_NAME,
    valuedConditions(mtFields.FIELD_NAME, selection),
    true
  );
}

/** Reports a language change the way Stash does it: by replacing the URL */
export function applyLanguage(
  filter: MangaToolsFilterModel,
  history: MangaToolsHistory,
  selection: MangaToolsLanguageSelection
): void {
  applyQuery(history, languageFilterQuery(filter, selection), "language");
}

/** The query parameters for the filter with this censorship selection applied */
export function censorshipFilterQuery(
  filter: MangaToolsFilterModel,
  selection: MangaToolsLanguageSelection
): string | null {
  return queryFor(
    filter,
    mtFields.CENSORSHIP_FIELD_NAME,
    valuedConditions(mtFields.CENSORSHIP_FIELD_NAME, selection),
    false
  );
}

/** Reports a censorship change the way applyLanguage does, by replacing the URL */
export function applyCensorship(
  filter: MangaToolsFilterModel,
  history: MangaToolsHistory,
  selection: MangaToolsLanguageSelection
): void {
  applyQuery(history, censorshipFilterQuery(filter, selection), "censorship");
}

/** The query parameters for the filter with this group selection applied */
export function groupFilterQuery(
  filter: MangaToolsFilterModel,
  selection: MangaToolsLanguageSelection
): string | null {
  return queryFor(
    filter,
    mtFields.TRANSLATION_GROUP_FIELD_NAME,
    valuedConditions(mtFields.TRANSLATION_GROUP_FIELD_NAME, selection),
    false
  );
}

/** Reports a group change the way applyLanguage does, by replacing the URL */
export function applyGroup(
  filter: MangaToolsFilterModel,
  history: MangaToolsHistory,
  selection: MangaToolsLanguageSelection
): void {
  applyQuery(history, groupFilterQuery(filter, selection), "translation group");
}

/** The query parameters for the filter with this manga state applied */
export function mangaFilterQuery(
  filter: MangaToolsFilterModel,
  state: MangaToolsMangaState
): string | null {
  return queryFor(
    filter,
    mtFields.MANGA_FIELD_NAME,
    presenceConditions(mtFields.MANGA_FIELD_NAME, state),
    false
  );
}

/** Reports a manga change the way applyLanguage does, by replacing the URL */
export function applyManga(
  filter: MangaToolsFilterModel,
  history: MangaToolsHistory,
  state: MangaToolsMangaState
): void {
  applyQuery(history, mangaFilterQuery(filter, state), "manga");
}

/** The query parameters for the filter with this raw state applied */
export function originalFilterQuery(
  filter: MangaToolsFilterModel,
  state: MangaToolsMangaState
): string | null {
  return queryFor(
    filter,
    mtFields.ORIGINAL_FIELD_NAME,
    presenceConditions(mtFields.ORIGINAL_FIELD_NAME, state),
    false
  );
}

/** Reports a raw change the way applyLanguage does, by replacing the URL */
export function applyOriginal(
  filter: MangaToolsFilterModel,
  history: MangaToolsHistory,
  state: MangaToolsMangaState
): void {
  applyQuery(history, originalFilterQuery(filter, state), "raw");
}
