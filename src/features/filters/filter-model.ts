/**
 * Manga Tools — the filter model's pure logic, for all five fields.
 *
 * This module holds everything about reading one of this plugin's fields out of
 * Stash's filter model and writing it back as query parameters. Nothing here
 * touches the DOM or renders JSX; the two surfaces that use it — the sidebar
 * sections (sidebar-filter.tsx) and the dialog's Language card
 * (dialog-filter.tsx) — import it and keep their own rendering.
 *
 * **A table and two shapes.** Each field's filter is either a list of values
 * with (Any)/(None) over it, or a presence: the two are written once, and what
 * differs between the fields is data — see VALUED_FIELDS and PRESENCE_FIELDS.
 * Every field keeps its own named entry points below anyway, because the
 * surfaces and the tests know them by name, and a section asking for "the
 * censorship filter" reads better than a loop over a map.
 *
 * WHY THERE IS NO URL ENCODING HERE. Stash keeps its filter in the URL, in a `c`
 * query parameter it encodes with a private helper (translateJSON, in
 * models/list-filter/filter.ts) that swaps braces for parentheses. Rebuilding
 * that would mean reimplementing a format whose failure mode is silent — a
 * filter that just does not apply. Instead this clones the live model and asks
 * it for its own query parameters, so the encoding stays Stash's business. All
 * of that is public API on the model: `clone`, `options.criterionOptions`,
 * `makeCriterion` and `makeQueryParameters`.
 *
 * WHAT THE CONDITIONS MEAN, measured against a real library rather than assumed:
 *
 *   EQUALS     [a, b]       matches a OR b          (1 + 3 = 4 of 9 tagged)
 *   NOT_EQUALS [a, b]       excludes both, and ALSO matches galleries with no
 *                           language field at all   (1194 − 1 = 1193 for [a])
 *   NOT_NULL                galleries with a language
 *   IS_NULL                 galleries without one
 *
 * That last row is why the "exclude" here is a verbatim mirror of Stash's own
 * rather than something cleverer: excluding one language on a mostly-untagged
 * library still returns almost everything, and pretending otherwise would be
 * less honest than matching the studio filter and documenting it.
 *
 * Conditions are combined with AND, so include and exclude compose: "equals X
 * AND not-equals Y" is exactly "included X, excluded Y".
 */
import { t } from "@/i18n";
import * as mtFields from "@/core/fields";
import type {
  MangaToolsCriterionOption,
  MangaToolsFilterCriterion,
  MangaToolsFilterModel,
} from "@/core/plugin-api";
import {
  CUSTOM_FIELDS_TYPE,
  FIELD_CARD_TYPES,
  LANGUAGE_TYPE,
} from "./filter-types";

export * from "./filter-labels";
export * from "./filter-query";
export {
  EMPTY_SELECTION,
  FIELD_CARD_TYPES,
  LANGUAGE_TYPE,
} from "./filter-types";

/** The `type` Stash's ListFilterOptions gives the custom-fields criterion */

/**
 * Adds a Language criterion to Stash's list filter options, so the "edit
 * filters" dialog offers a card for it alongside its own.
 *
 * Why it is reachable at all: the dialog builds its cards from
 * `getFilterOptions(mode).criterionOptions`, a module-level array, and the model
 * reaches it as `filter.options.criterionOptions`. Stash only reads `type`,
 * `messageID` and `makeCriterion` off an option, so one can be added from here
 * without the class it would normally be built from.
 *
 * What it is NOT: a criterion of our own. The card opens Stash's custom-fields
 * editor, because CriterionEditor dispatches on `instanceof CustomFieldsCriterion`
 * and that is what makeCriterion returns. So it saves knowing the field name and
 * typing it — the value is still a code typed by hand. The sidebar is the
 * interface with the dropdown; this is a way in for someone already in the dialog.
 */
export function registerLanguageCriterionOption(
  filter: MangaToolsFilterModel
): void {
  const options = filter?.options?.criterionOptions;
  if (!options) return;

  let found: MangaToolsCriterionOption | null = null;
  for (let i = 0; i < options.length; i++) {
    // Guarding on the array rather than a flag of our own: it is Stash's list
    // and it outlives this call, so asking it is both simpler and correct even
    // if Stash ever keeps more than one.
    if (options[i].type === LANGUAGE_TYPE) return;
    if (options[i].type === CUSTOM_FIELDS_TYPE) found = options[i];
  }
  if (!found) return;

  // Bound to a const so the closure below keeps the non-null type.
  const customFieldsOption = found;

  const option: MangaToolsCriterionOption = {
    type: LANGUAGE_TYPE,
    messageID: "config.ui.language.heading",
    makeCriterion: () => {
      // A real CustomFieldsCriterion, so CriterionEditor renders the editor
      // Stash wrote for it and the query it produces is the one the sidebar
      // already writes.
      const criterion = customFieldsOption.makeCriterion();

      // …relabelled as ours. Stash decides whether the card is in use by
      // comparing the criterion's option *type* against the card's, so without
      // this our card would never light up — worse, it would not open at all,
      // because the card body only renders for the criterion whose type matches.
      criterion.criterionOption = option;

      // Deliberately left with no conditions. Not an oversight: an empty
      // criterion fails isValid(), so simply opening the card cannot add
      // anything to the filter — which matters because a custom-field EQUALS
      // with no value matches *nothing* (measured: 0 of 1194 galleries). The
      // value only appears when the reader picks a language, and it is Stash's
      // own editor that commits it.
      criterion.value = [];

      // Kept off the URL on purpose. Stash decodes the query string inside
      // FilteredGalleryList, before this option can be registered, so a stored
      // type of "language" would fail to resolve on a reload and the filter
      // would vanish silently. The stored type stays "custom_fields", which
      // Stash always understands; only the in-session identity is ours.
      //
      // `this`, not the captured criterion: Stash clones criteria with
      // cloneDeep before committing them, and a closure would keep pointing at
      // the original object and serialise a stale value.
      criterion.toQueryParams = function (this: MangaToolsFilterCriterion) {
        return { type: CUSTOM_FIELDS_TYPE, value: this.value };
      };

      return criterion;
    },
  };

  options.push(option);
}

/**
 * The cards for the four other fields, each a placeholder criterion option.
 *
 * Stash's dialog draws one card per entry in this shared option list, and the
 * editor inside a card is dispatched by `instanceof` against Stash's own classes
 * — none of which a plugin can reach. The placeholder criterion is therefore a
 * plain object, not one of those classes: Stash's dialog draws the card and an
 * empty editor area, and this plugin's own card is portalled into that area. The
 * criterion never enters a filter, so its `isValid` is false and it writes
 * nothing; the filter lives in the card's own state until Apply merges it into
 * the URL (see dialog-filter.tsx).
 *
 * The card's title is the localized heading itself used as the message id: Stash's
 * `t()` returns an unknown id as it stands, which is what makes the card localized
 * and lets the dialog's search box match the word on screen
 * (the pattern stashDiscoverLite's filter card uses). It is refreshed on every
 * registration so a language change reaches the title.
 *
 * The mark and the four fields' own switches decide which cards are offered. The
 * mark's card is always offered, as its sidebar section is: the mark is what makes
 * a gallery this plugin's at all.
 */
export function registerDialogCriterionOptions(
  filter: MangaToolsFilterModel,
  locale: string
): void {
  const options = filter?.options?.criterionOptions;
  if (!options) return;

  if (mtFields.fieldShowing("language"))
    registerLanguageCriterionOption(filter);

  const cards: (
    | {
        field: "manga";
        titleKey: string;
        always: true;
      }
    | {
        field: "censorship" | "translationGroup" | "original";
        titleKey: string;
        always?: false;
      }
  )[] = [
    { field: "manga", titleKey: "mangaTools.manga.isManga", always: true },
    { field: "censorship", titleKey: "mangaTools.censorship.heading" },
    {
      field: "translationGroup",
      titleKey: "mangaTools.translationGroup.heading",
    },
    { field: "original", titleKey: "mangaTools.filter.original.isOriginal" },
  ];

  for (const card of cards) {
    if (!card.always && !mtFields.fieldShowing(card.field)) continue;
    const type = FIELD_CARD_TYPES[card.field];
    const title = t(card.titleKey, undefined, locale);
    const existing = options.find((candidate) => candidate.type === type);
    if (existing) {
      if (existing.messageID !== title) existing.messageID = title;
      continue;
    }
    options.push({
      type,
      messageID: title,
      makeCriterion: () => makePlaceholderCriterion(type, title),
    });
  }
}

/** The empty criterion a card option above hands Stash's dialog */
function makePlaceholderCriterion(
  type: string,
  title: string
): MangaToolsFilterCriterion {
  const criterion = {
    criterionOption: { type, messageID: title },
    modifier: "",
    value: [] as string[],
    modifierCriterionOption: () => ({ options: [], modifierOptions: [] }),
    getId: () => type,
    // Never a filter: the card keeps its own value and merges it on Apply.
    isValid: () => false,
    clone() {
      return makePlaceholderCriterion(type, title);
    },
    getLabel: () => "",
    toQueryParams: () => ({ type: CUSTOM_FIELDS_TYPE, value: [] }),
    applyToCriterionInput: () => undefined,
    applyToSavedCriterion: () => undefined,
    setFromSavedCriterion: () => undefined,
    fromDecodedParams: () => undefined,
  };
  return criterion as unknown as MangaToolsFilterCriterion;
}

/** The conditions our selection turns into */
