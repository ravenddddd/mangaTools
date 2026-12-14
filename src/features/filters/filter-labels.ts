/** The filter model's field tables and localised tag wording. */
import { getLocale, t, tn } from "@/i18n";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  ownField,
} from "@/core/fields";
import { name as languageName } from "@/core/languages";
import { censorshipLabel } from "@/features/fields/censorship";
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterCriterion,
  MangaToolsFilterModel,
} from "@/core/plugin-api";
import { conditionValues, customFieldsCriterion } from "./filter-types";

/**
 * The fields a filter can name, as data.
 *
 * Every filter this module knows is one of two shapes, and the rest of the file
 * is those two shapes written once. What a field *is* is here; what the shape
 * *does* is below it.
 *
 * A **valued** field is a list of values with (Any)/(None) over it — the
 * language, the censorship, the translation group. The three differ in three
 * things only: where the values come from, how one reads in a tag, and which
 * criterion option the filter is attached to. The operations on a selection
 * (toggleIncluded and the rest) are shared verbatim, because they never ask
 * which field the codes belong to.
 *
 * A **presence** field is one value that means something by being there — the
 * manga mark and the raw mark. Its filter is a choice among two, marked and
 * unmarked, plus "neither asked for": two values need no include/exclude list
 * and no search box.
 *
 * Keyed by the name the surfaces know a field by, while each entry carries the
 * key it is stored under, because those are two different questions — a section
 * asks for "the censorship filter", a condition answers with
 * `plugin.mangaTools.censorship`.
 */

/** A field whose filter is a list of values with (Any)/(None) over it */
type ValuedField = {
  /** The key its values are stored under — see ownField, which canonicalises it */
  key: string;
  /** What a tag calls the field itself */
  heading: () => string;
  /**
   * What one value reads as in a tag, or null to print it as it stands.
   *
   * The group is the one that prints as it stands, and deliberately: its values
   * are names a reader typed into some gallery, so there is no table to look one
   * up in — and a name tidied for the tag would be a name that matches nothing.
   */
  valueName: (value: string) => string | null;
};

/** A field of one value, which means something by being there */
type PresenceField = {
  key: string;
  heading: () => string;
  /** What the tag says when the key is there, and when it is not */
  on: () => string;
  off: () => string;
};

const VALUED_FIELDS: { [name: string]: ValuedField } = {
  language: {
    key: FIELD_NAME,
    // Stash's own word for it, out of its locale files — see fieldLabel
    heading: fieldLabel,
    valueName: (code) => languageName(code, getLocale()),
  },
  censorship: {
    key: CENSORSHIP_FIELD_NAME,
    heading: censorshipHeading,
    // Called through the namespace import on every use rather than captured: the module that
    // publishes it is loaded after this one in some import orders.
    valueName: (value) => censorshipLabel(value),
  },
  translationGroup: {
    key: TRANSLATION_GROUP_FIELD_NAME,
    heading: translationGroupHeading,
    valueName: (value) => value,
  },
};

const PRESENCE_FIELDS: { [name: string]: PresenceField } = {
  manga: {
    key: MANGA_FIELD_NAME,
    // The mark's own name rather than the verb: "Manga is Marked" is the
    // sentence a reader filtering a shelf is looking for.
    heading: () => t("mangaTools.manga.marked"),
    on: () => t("mangaTools.filter.manga.marked"),
    off: () => t("mangaTools.filter.manga.unmarked"),
  },
  original: {
    key: ORIGINAL_FIELD_NAME,
    // Not the field's own name — see originalHeading, which says why
    heading: originalHeading,
    on: () => t("mangaTools.filter.original.raw"),
    off: () => t("mangaTools.filter.original.cooked"),
  },
};

/** The valued field a stored key names, or null for a key that is not one */
function valuedFieldOf(key: string): ValuedField | null {
  for (const name in VALUED_FIELDS) {
    if (VALUED_FIELDS[name].key === key) return VALUED_FIELDS[name];
  }
  return null;
}

/** The presence field a stored key names, or null for a key that is not one */
function presenceFieldOf(key: string): PresenceField | null {
  for (const name in PRESENCE_FIELDS) {
    if (PRESENCE_FIELDS[name].key === key) return PRESENCE_FIELDS[name];
  }
  return null;
}

/**
 * The modifier's own word, taken from Stash's messages so it agrees with the
 * wording Stash puts on the same condition — "is", "is not", "is null", "is not
 * null". An explicit list rather than a message id built from the modifier name:
 * the ids are Stash's, and this is the whole of the set this plugin produces
 * (see selectionConditions). Null for anything else, which leaves that condition
 * to Stash.
 */
function modifierWord(modifier: string): string | null {
  if (modifier === "IS_NULL") {
    return tn("criterion_modifier.is_null", "is null");
  }
  if (modifier === "NOT_NULL") {
    return tn("criterion_modifier.not_null", "is not null");
  }
  if (modifier === "NOT_EQUALS") {
    return tn("criterion_modifier.not_equals", "is not");
  }
  if (modifier === "EQUALS") {
    return tn("criterion_modifier.equals", "is");
  }
  return null;
}

/**
 * One of the sentences a language filter is made of, in Stash's own words.
 *
 * Per condition rather than per selection, because that is how Stash draws them:
 * a criterion holding one condition gets one tag, and one holding several gets a
 * tag each — which a language filter with both picks and exclusions has. So
 * "Language is Japanese" and "Language is not Korean" are two sentences, and the
 * tag row shows both.
 *
 * Assembled from Stash's messages rather than written here, so a tag reads
 * exactly like one Stash draws. That means the criterion's localised name and the
 * modifier's own label, which is also why (Any) comes out as "is not null": that
 * is what the modifier it produces means.
 *
 * Null when the modifier is not one of ours, so a hand-built condition this
 * plugin does not understand keeps Stash's wording rather than being given one
 * that would say something else.
 */
/**
 * One condition's tag sentence, for a valued field.
 *
 * Assembled from Stash's messages rather than written here, so a tag reads
 * exactly like one Stash draws: the criterion's localised name, the modifier's
 * own label, and the values joined. That is also why (Any) comes out as "is not
 * null": that is what the modifier it produces means.
 *
 * Null when the modifier is not one of ours, so a hand-built condition this
 * plugin does not understand keeps Stash's wording rather than being given one
 * that would say something else.
 */
function valuedConditionLabel(
  condition: MangaToolsCustomFieldCondition,
  field: ValuedField
): string | null {
  const word = modifierWord(condition.modifier);
  if (word === null) return null;

  return tn(
    "criterion_modifier.format_string",
    "{criterion} {modifierString} {valueString}",
    {
      criterion: field.heading(),
      modifierString: word,
      valueString: conditionValues(condition)
        .map((value) => field.valueName(value))
        .join(", "),
    }
  );
}

/**
 * One condition's tag sentence, for a presence field.
 *
 * A presence has only two conditions, NOT_NULL and IS_NULL, and its tag says
 * "marked" / "unmarked" — the field's own two words — rather than "is (not) null": the
 * latter is the *mechanism*, and a reader filtering a shelf wants the meaning.
 * Anything else is a condition this plugin does not write, and is left to
 * Stash.
 */
function presenceConditionLabel(
  condition: MangaToolsCustomFieldCondition,
  field: PresenceField
): string | null {
  const state =
    condition.modifier === "NOT_NULL"
      ? field.on()
      : condition.modifier === "IS_NULL"
        ? field.off()
        : null;
  if (state === null) return null;

  return tn(
    "criterion_modifier.format_string",
    "{criterion} {modifierString} {valueString}",
    {
      criterion: field.heading(),
      modifierString: tn("criterion_modifier.equals", "is"),
      valueString: state,
    }
  );
}

/**
 * One condition's tag sentence, for whichever of this plugin's fields it names.
 *
 * Dispatches on the field, because the three fields share one criterion and so
 * one criterion can carry conditions for all three. Null for a condition naming
 * a field this plugin does not own, or a modifier it has no wording for, so a
 * hand-built condition keeps Stash's wording rather than being given one that
 * would say something else.
 */
/**
 * One condition's tag sentence, for whichever of this plugin's fields it names.
 *
 * Dispatches through the table, because the fields share one criterion and so
 * one criterion can carry conditions for several of them. Null for a condition
 * naming a field this plugin does not own, or a modifier it has no wording for,
 * so a hand-built condition keeps Stash's wording rather than being given one
 * that would say something else.
 */
export function conditionLabel(
  condition: MangaToolsCustomFieldCondition
): string | null {
  const key = ownField(condition.field);

  const valued = valuedFieldOf(key);
  if (valued) return valuedConditionLabel(condition, valued);

  const presence = presenceFieldOf(key);
  if (presence) return presenceConditionLabel(condition, presence);

  return null;
}

/**
 * What every tag for this criterion should say, in order — or null if any of its
 * conditions is one this plugin has no wording for, in which case the whole
 * criterion is left as Stash drew it.
 */
export function tagLabels(
  criterion: MangaToolsFilterCriterion
): string[] | null {
  const conditions = criterion.value || [];
  const labels: string[] = [];

  for (let i = 0; i < conditions.length; i++) {
    const label = conditionLabel(conditions[i]);
    if (label === null) return null;
    labels.push(label);
  }

  return labels.length ? labels : null;
}

/**
 * One field's tag wordings, in the order Stash draws them — or null when the
 * filter says nothing about that field, or when one of its conditions is one this
 * plugin has no wording for.
 *
 * Per field rather than per criterion, because the fields share one
 * custom-fields criterion: a filter with a language and a censorship holds both
 * as conditions of the *same* criterion, and Stash draws a tag for each. A
 * section words the tags of its own field, so what it passes here has to be that
 * field's conditions — handing over the whole criterion would put another field's
 * wording on its tag, and requiring the criterion to hold nothing but this field
 * (which is what isLanguageCriterion asks, for adoption) would leave every tag
 * as Stash drew it the moment two fields were set at once.
 */
export function fieldTagLabels(
  filter: MangaToolsFilterModel,
  fieldName: string
): string[] | null {
  const criterion = customFieldsCriterion(filter);
  const conditions = criterion?.value || [];
  const labels: string[] = [];

  for (let i = 0; i < conditions.length; i++) {
    if (ownField(conditions[i].field) !== fieldName) continue;

    const label = conditionLabel(conditions[i]);
    if (label === null) return null;
    labels.push(label);
  }

  return labels.length ? labels : null;
}

/**
 * Localised text for the "language" label.
 *
 * Reuses config.ui.language.heading straight out of Stash's own locale files.
 * It exists in **every** locale Stash ships (en-GB, zh-CN, ja-JP, …), so this gets
 * all of Stash's UI languages for free instead of maintaining a label table here.
 * of maintaining a label table here.
 *
 * Written twice until the tools half's surfaces stopped importing from its entry
 * file — the copy here existed precisely so that this module would not have to
 * reach back into manage.tsx. With the dependency running one way, the entry file
 * imports this one and the other copy is gone.
 */
export function fieldLabel(): string {
  return tn("config.ui.language.heading", "Language");
}

/** The censorship field's own label — this plugin's word, since Stash has none */
export function censorshipHeading(): string {
  return t("mangaTools.censorship.heading");
}

/** The translation group's label, and the raw field's — this plugin's words too */
export function translationGroupHeading(): string {
  return t("mangaTools.translationGroup.heading");
}

/**
 * The raw field's criterion name, which is deliberately not the field's own name.
 *
 * The field's own name and its two states are the same word, so a tag built from
 * that name says the word twice and reads as a mistake. The criterion is therefore
 * the *thing being asked about* (the original text) and the values are its two
 * answers, which is the shape the censorship tag already has: the state's name
 * under the field's name.
 */
export function originalHeading(): string {
  return t("mangaTools.filter.original.heading");
}

// Exported for the unit tests, which exercise the read/merge rules against a
// stub filter model without rendering anything.
