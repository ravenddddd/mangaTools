/**
 * Field descriptors and card working-copy helpers for the filter dialog.
 *
 * @packageDocumentation
 */
import { conditionLabel } from "./filter-labels";
import {
  presenceConditions,
  readCensorshipFilter,
  readGroupFilter,
  readLanguageFilter,
  readMangaFilter,
  readOriginalFilter,
  sameSelection,
  valuedConditions,
  withoutModifier,
} from "./filter-query";
import {
  emptySelection,
  FIELD_CARD_TYPES,
  customFieldsCriterion,
  isConditionOf,
} from "./filter-types";
import {
  censorshipLeading,
  languageMark,
  translationGroupOptions,
  visibleOptions,
} from "./filter-ui";
import { censorshipOptions } from "@/features/fields/censorship";
import type { ReactElement } from "react";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
} from "@/core/fields";
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterModel,
  MangaToolsLanguageSelection,
  MangaToolsMangaState,
  MangaToolsOption,
} from "@/core/plugin-api";

/** Fields whose filter carries selected values. */
export type ValuedName = "language" | "censorship" | "translationGroup";
/** Fields whose filter is a presence state. */
export type PresenceName = "manga" | "original";

/** Descriptor for a value-selecting filter field. */
export type ValuedField = {
  /** Discriminator for a field whose filter carries selected values. */
  kind: "valued";
  /** Name the surfaces know the field by. */
  name: ValuedName;
  /** Stored custom field key its conditions live under. */
  key: string;
  /**
   * Reads this field's selection from the filter model.
   *
   * @param filter - The Stash filter model to read.
   * @returns This field's selection from the filter model.
   */
  read: (filter: MangaToolsFilterModel) => MangaToolsLanguageSelection;
  /**
   * Options offered for this field's selection.
   *
   * @param selection - The current selection for the field.
   * @returns The options to offer for the selection.
   */
  options: (selection: MangaToolsLanguageSelection) => MangaToolsOption[];
  /**
   * The mark before a row's label, or nothing for fields without one
   *
   * @param option - The option whose row is being drawn.
   * @returns The flag code or leading element for the row, if any.
   */
  rowMark: (option: MangaToolsOption) => {
    /** Flag code drawn before the label, if any */
    flag?: string | null;
    /** Leading element drawn where a flag would go, if any */
    leading?: ReactElement | null;
  };
  /** Whether the field's card offers a search box over its options */
  search: boolean;
};

/** Descriptor for a presence-only filter field. */
export type PresenceField = {
  /** Discriminator for a field whose filter is a presence state. */
  kind: "presence";
  /** Name the surfaces know the field by. */
  name: PresenceName;
  /** Stored custom field key its conditions live under. */
  key: string;
  /**
   * Reads this field's presence state from the filter model.
   *
   * @param filter - The Stash filter model to read.
   * @returns This field's presence state from the filter model.
   */
  read: (filter: MangaToolsFilterModel) => MangaToolsMangaState;
};

/** Any field offered by the filter dialog. */
export type DialogField = ValuedField | PresenceField;

/** Field descriptors in the order the filter dialog lists them. */
export const DIALOG_FIELDS: DialogField[] = [
  {
    kind: "presence",
    name: "manga",
    key: MANGA_FIELD_NAME,
    read: readMangaFilter,
  },
  {
    kind: "valued",
    name: "language",
    key: FIELD_NAME,
    read: readLanguageFilter,
    options: visibleOptions,
    rowMark: languageMark,
    search: true,
  },
  {
    kind: "valued",
    name: "censorship",
    key: CENSORSHIP_FIELD_NAME,
    read: readCensorshipFilter,
    options: () => censorshipOptions(),
    rowMark: (option) => ({ leading: censorshipLeading(option.value) }),
    search: false,
  },
  {
    kind: "valued",
    name: "translationGroup",
    key: TRANSLATION_GROUP_FIELD_NAME,
    read: readGroupFilter,
    options: translationGroupOptions,
    rowMark: () => ({}),
    search: true,
  },
  {
    kind: "presence",
    name: "original",
    key: ORIGINAL_FIELD_NAME,
    read: readOriginalFilter,
  },
];

/**
 * Returns the field's filter-card type key.
 *
 * @param field - The dialog field.
 * @returns The filter-card type key for the field.
 */
export function fieldType(field: DialogField): string {
  return FIELD_CARD_TYPES[field.name];
}

/** Selected values per value-selecting filter field. */
export type ValuedChoices = {
  [K in ValuedName]: MangaToolsLanguageSelection;
};
/** Presence state per presence-only filter field. */
export type PresenceChoices = { [K in PresenceName]: MangaToolsMangaState };
/** All current filter-dialog choices. */
export type Choices = {
  /** Selected values per value-selecting filter field. */
  valued: ValuedChoices;
  /** Presence state per presence-only filter field. */
  presence: PresenceChoices;
};

/**
 * Creates an empty choice set for every dialog field.
 *
 * @returns A fresh choice set with every field cleared.
 */
export function emptyChoices(): Choices {
  const choices: Choices = {
    valued: {} as ValuedChoices,
    presence: {} as PresenceChoices,
  };
  for (const field of DIALOG_FIELDS) {
    if (field.kind === "valued") choices.valued[field.name] = emptySelection();
    else choices.presence[field.name] = "";
  }
  return choices;
}

/**
 * Reads the dialog choices from a Stash filter model.
 *
 * @param filter - The Stash filter model to read.
 * @returns The dialog choices read from the model.
 */
export function readChoices(filter: MangaToolsFilterModel): Choices {
  const choices: Choices = {
    valued: {} as ValuedChoices,
    presence: {} as PresenceChoices,
  };
  for (const field of DIALOG_FIELDS) {
    if (field.kind === "valued")
      choices.valued[field.name] = field.read(filter);
    else choices.presence[field.name] = field.read(filter);
  }
  return choices;
}

/**
 * Whether two choice sets select the same conditions.
 *
 * @param a - The first choice set.
 * @param b - The second choice set.
 * @returns Whether every field's selection matches.
 */
export function sameChoices(a: Choices, b: Choices): boolean {
  for (const field of DIALOG_FIELDS) {
    if (
      field.kind === "valued"
        ? !sameSelection(a.valued[field.name], b.valued[field.name])
        : a.presence[field.name] !== b.presence[field.name]
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Builds the custom-field conditions for one field's choices.
 *
 * @param field - The field whose conditions are built.
 * @param choices - The dialog choices to read the field from.
 * @returns The custom-field conditions for the field's choices.
 */
export function choiceConditions(
  field: DialogField,
  choices: Choices
): MangaToolsCustomFieldCondition[] {
  if (field.kind === "valued") {
    return valuedConditions(field.key, choices.valued[field.name]);
  }
  return presenceConditions(field.key, choices.presence[field.name]);
}

/**
 * Finds a dialog field by its name.
 *
 * @param name - The field name to look up.
 * @returns The matching field, or undefined when no field has that name.
 */
export function fieldByName(name: string): DialogField | undefined {
  return DIALOG_FIELDS.find((field) => field.name === name);
}

/**
 * The condition modifiers a field's conditions hold in the model's order
 *
 * @param filter - The Stash filter model to read.
 * @param key - The custom field key whose conditions are listed.
 * @returns The field's condition modifiers in the model's order, null for the unmodified one.
 */
export function fieldConditionOrder(
  filter: MangaToolsFilterModel,
  key: string
): (string | null)[] {
  return (customFieldsCriterion(filter)?.value || [])
    .filter((condition) => isConditionOf(key, condition))
    .map((condition) => condition.modifier || null);
}

/** A custom tag label this plugin draws itself. */
export type FieldTag = {
  /** The condition's modifier, or "" for the unmodified condition */
  part: string;
  /** The tag text shown in the dialog's row */
  label: string;
};

/**
 * Splits a field's tag labels into Stash's existing tags and the ones this
 * plugin has to draw itself.
 *
 * `order` is the field's condition order in Stash's copy, so a URL with
 * NOT_EQUALS before EQUALS labels the tags the same way and a tag's remove
 * button maps back to the right part. A null label hides an existing tag the
 * card no longer has a condition for; new conditions become own tags.
 *
 * @param field - The field whose tag labels are built.
 * @param choices - The dialog choices to build the labels from.
 * @param order - The field's condition modifiers in Stash's order.
 * @param existingTags - How many tags Stash already draws for the field.
 * @returns The labels for Stash's existing tags and the plugin's own tags.
 */
export function fieldTagDisplay(
  field: DialogField,
  choices: Choices,
  order: (string | null)[],
  existingTags: number
): {
  /** Labels for Stash's existing tags, in order; null hides a tag the card no longer holds */
  labels: (string | null)[];
  /** Tags this plugin draws itself, for conditions Stash has no tag for */
  own: FieldTag[];
} {
  const byPart = new Map<string, MangaToolsCustomFieldCondition>();
  for (const condition of choiceConditions(field, choices)) {
    const part = condition.modifier || "";
    if (!byPart.has(part)) byPart.set(part, condition);
  }

  const labels: (string | null)[] = [];
  const own: FieldTag[] = [];

  function emit(part: string, hasStashTag: boolean): void {
    const condition = byPart.get(part);
    if (!condition) {
      if (hasStashTag) labels.push(null);
      return;
    }
    byPart.delete(part);
    const label = conditionLabel(condition);
    if (hasStashTag) {
      labels.push(label);
    } else if (label !== null) {
      own.push({ part, label });
    }
  }

  for (let i = 0; i < order.length; i++) {
    const part = order[i];
    if (part === null) {
      if (i < existingTags) labels.push(null);
    } else {
      emit(part, i < existingTags);
    }
  }
  for (const part of [...byPart.keys()]) emit(part, false);

  return { labels, own };
}

/**
 * The choice with the condition identified by its modifier removed.
 *
 * A valued selection's conditions are at most a modifier and an include/exclude
 * pair; removing one clears only that part. A presence has one condition, so
 * removing it clears the field.
 *
 * @param choices - The dialog choices to remove the part from.
 * @param name - The field name whose condition is removed.
 * @param part - The condition modifier to remove, or null for the unmodified one.
 * @returns The choices with that condition part removed, unchanged when nothing matched.
 */
export function removeConditionPart(
  choices: Choices,
  name: string,
  part: string | null
): Choices {
  const field = fieldByName(name);
  if (!field) return choices;

  if (field.kind === "presence") {
    return {
      ...choices,
      presence: { ...choices.presence, [field.name]: "" },
    };
  }

  const selection = choices.valued[field.name];
  const condition = valuedConditions(field.key, selection).find(
    (candidate) => candidate.modifier === part
  );
  if (!condition) return choices;

  let next = selection;
  if (condition.modifier === "NOT_NULL" || condition.modifier === "IS_NULL") {
    next = withoutModifier(selection);
  } else if (condition.modifier === "EQUALS") {
    next = {
      modifier: "",
      included: [],
      excluded: selection.excluded.slice(),
    };
  } else if (condition.modifier === "NOT_EQUALS") {
    next = {
      modifier: "",
      included: selection.included.slice(),
      excluded: [],
    };
  }

  return {
    ...choices,
    valued: { ...choices.valued, [field.name]: next },
  };
}

/**
 * Clears one field's selection in a choice set.
 *
 * @param choices - The dialog choices to clear the field from.
 * @param name - The field name to clear.
 * @returns The choices with the field's selection cleared.
 */
export function clearFieldInChoices(choices: Choices, name: string): Choices {
  const field = fieldByName(name);
  if (!field) return choices;
  if (field.kind === "presence") {
    return { ...choices, presence: { ...choices.presence, [field.name]: "" } };
  }
  return {
    ...choices,
    valued: { ...choices.valued, [field.name]: emptySelection() },
  };
}
