/** Field descriptors and card working-copy helpers for the filter dialog. */
import {
  emptySelection,
  FIELD_CARD_TYPES,
  presenceConditions,
  readCensorshipFilter,
  readGroupFilter,
  readLanguageFilter,
  readMangaFilter,
  readOriginalFilter,
  sameSelection,
  valuedConditions,
  withoutModifier,
} from "./filter-model";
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

export type ValuedName = "language" | "censorship" | "translationGroup";
export type PresenceName = "manga" | "original";

export type ValuedField = {
  kind: "valued";
  name: ValuedName;
  key: string;
  read: (filter: MangaToolsFilterModel) => MangaToolsLanguageSelection;
  options: (selection: MangaToolsLanguageSelection) => MangaToolsOption[];
  /** The mark before a row's label, or nothing for fields without one */
  rowMark: (option: MangaToolsOption) => {
    flag?: string | null;
    leading?: ReactElement | null;
  };
  search: boolean;
};

export type PresenceField = {
  kind: "presence";
  name: PresenceName;
  key: string;
  read: (filter: MangaToolsFilterModel) => MangaToolsMangaState;
};

export type DialogField = ValuedField | PresenceField;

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

export function fieldType(field: DialogField): string {
  return FIELD_CARD_TYPES[field.name];
}

export type ValuedChoices = {
  [K in ValuedName]: MangaToolsLanguageSelection;
};
export type PresenceChoices = { [K in PresenceName]: MangaToolsMangaState };
export type Choices = { valued: ValuedChoices; presence: PresenceChoices };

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

export function choiceConditions(
  field: DialogField,
  choices: Choices
): MangaToolsCustomFieldCondition[] {
  if (field.kind === "valued") {
    return valuedConditions(field.key, choices.valued[field.name]);
  }
  return presenceConditions(field.key, choices.presence[field.name]);
}

export function fieldByName(name: string): DialogField | undefined {
  return DIALOG_FIELDS.find((field) => field.name === name);
}

/**
 * The choice with one of its conditions removed.
 *
 * A valued selection's conditions are at most a modifier and an include/exclude
 * pair; removing one clears only that part, so taking away the exclusion tag of
 * a language filter leaves the included languages alone. A presence has one
 * condition, so removing it is clearing the field.
 */
export function removeConditionFromChoices(
  choices: Choices,
  name: string,
  index: number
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
  const condition = valuedConditions(field.key, selection)[index];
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
