/**
 * Registers the plugin's criterion options in Stash's "edit filters" dialog.
 *
 * Field tables and tag wording live in filter-labels.ts, condition read/write
 * and query building in filter-query.ts, and shared criterion lookups in
 * filter-types.ts.
 *
 * @packageDocumentation
 */
import { getLocale, t } from "@/i18n";
import { fieldShowing } from "@/core/fields";
import type {
  MangaToolsCriterionOption,
  MangaToolsFilterCriterion,
  MangaToolsFilterModel,
} from "@/core/plugin-api";
import {
  CUSTOM_FIELDS_TYPE,
  FIELD_CARD_TYPES,
  LANGUAGE_TYPE,
  findCriterionOption,
} from "./filter-types";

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
const ownedOptions: MangaToolsCriterionOption[] = [];

/**
 * Registers the plugin's Language criterion in Stash's filter dialog.
 *
 * @param filter - The filter model whose criterion options are extended
 * @param locale - Locale for the criterion's title, defaulting to the current one
 */
export function registerLanguageCriterionOption(
  filter: MangaToolsFilterModel,
  locale: string = getLocale()
): void {
  const options = filter?.options?.criterionOptions;
  if (!options) return;

  const title = t("mangaTools.fields.language", undefined, locale);
  const existing = findCriterionOption(filter, LANGUAGE_TYPE);
  // Guarding on the array rather than a flag of our own: it is Stash's list
  // and it outlives this call, so asking it is both simpler and correct even
  // if Stash ever keeps more than one.
  if (existing) {
    if (ownedOptions.includes(existing) && existing.messageID !== title) {
      existing.messageID = title;
    }
    return;
  }
  const customFieldsOption = findCriterionOption(filter, CUSTOM_FIELDS_TYPE);
  if (!customFieldsOption) return;

  const option: MangaToolsCriterionOption = {
    type: LANGUAGE_TYPE,
    messageID: title,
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
  ownedOptions.push(option);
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
 * the URL (see dialog-cards.tsx).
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
 *
 * @param filter - The filter model whose criterion options are extended
 * @param locale - Locale for the card titles
 */
export function registerDialogCriterionOptions(
  filter: MangaToolsFilterModel,
  locale: string
): void {
  const options = filter?.options?.criterionOptions;
  if (!options) return;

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
    {
      field: "manga",
      titleKey: "mangaTools.fields.manga.isManga",
      always: true,
    },
    { field: "censorship", titleKey: "mangaTools.fields.censorship" },
    {
      field: "translationGroup",
      titleKey: "mangaTools.fields.translationGroup",
    },
    { field: "original", titleKey: "mangaTools.fields.original.isOriginal" },
  ];

  const hiddenTypes = new Set<string>();
  if (!fieldShowing("language")) hiddenTypes.add(LANGUAGE_TYPE);
  for (const card of cards) {
    if (!card.always && !fieldShowing(card.field)) {
      hiddenTypes.add(FIELD_CARD_TYPES[card.field]);
    }
  }

  for (let index = ownedOptions.length - 1; index >= 0; index--) {
    const option = ownedOptions[index];
    const at = options.indexOf(option);
    if (at === -1) {
      ownedOptions.splice(index, 1);
      continue;
    }
    if (hiddenTypes.has(option.type)) {
      options.splice(at, 1);
      ownedOptions.splice(index, 1);
    }
  }

  if (!hiddenTypes.has(LANGUAGE_TYPE)) {
    registerLanguageCriterionOption(filter, locale);
  }

  for (const card of cards) {
    const type = FIELD_CARD_TYPES[card.field];
    if (hiddenTypes.has(type)) continue;
    const title = t(card.titleKey, undefined, locale);
    const existing = options.find((candidate) => candidate.type === type);
    if (existing) {
      if (existing.messageID !== title) existing.messageID = title;
      continue;
    }
    const option = {
      type,
      messageID: title,
      makeCriterion: () => makePlaceholderCriterion(type, title),
    };
    options.push(option);
    ownedOptions.push(option);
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
