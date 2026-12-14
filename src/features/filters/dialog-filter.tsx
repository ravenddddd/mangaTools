/**
 * Manga Tools — the plugin's filter cards in Stash's "edit filters" dialog.
 *
 * The dialog draws a card per entry in the list's criterion options, and the
 * editor inside each card is chosen by `instanceof` against Stash's own
 * criterion classes — none of which a plugin can reach. So the dialog is entered
 * through what it does expose: its shared option list (one placeholder option
 * per field, see registerDialogCriterionOptions) and the empty editor box Stash
 * leaves in a card. This module portals one of this plugin's cards into that box
 * while the card is open.
 *
 * Each card keeps its own working copy, read from the applied filter when the
 * dialog opens and edited through the same row components and selection logic
 * as the sidebar. Closing with Cancel discards the copy because it dies with the
 * dialog; Apply merges every edited field into the filter Stash committed, in
 * one URL write (see merge).
 *
 * The dialog's tag row reports the dialog's working copy, not the applied
 * filter, so it is kept in step with the cards: Stash's tags for our fields are
 * re-worded and hidden as the copy shrinks, and tags the copy has no element for
 * yet are drawn beside them. That is the same arrangement the Language card
 * always used, extended to the other four fields.
 */
import { NS } from "../../core/languages";
import { requirePluginApi } from "../../core/plugin-api";
import {
  EMPTY_SELECTION,
  FIELD_CARD_TYPES,
  fieldConditionsQuery,
  isEmptySelection,
  message,
  presenceConditions,
  readCensorshipFilter,
  readGroupFilter,
  readLanguageFilter,
  readMangaFilter,
  readOriginalFilter,
  replaceSearch,
  sameSelection,
  tagLabels,
  toggleExcluded,
  toggleIncluded,
  valuedConditions,
  withModifier,
  withoutModifier,
} from "./filter-model";
import { ClearableInput } from "../../native/components/Shared/ClearableInput";
import { useFocus } from "../../native/stash";
import {
  LanguageRow,
  TAG_SELECTOR,
  censorshipFilterOptions,
  censorshipLeading,
  isTagOf,
  languageMark,
  matchesQuery,
  presenceFilterOptions,
  selectableOptions,
  tagPosition,
  taggedField,
  translationGroupOptions,
  visibleOptions,
  writeTagLabels,
} from "./filter-ui";
import type { ReactElement, ReactNode } from "react";
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterModel,
  MangaToolsIntl,
  MangaToolsLanguageSelection,
  MangaToolsMangaState,
  MangaToolsOption,
} from "../../core/plugin-api";

const PluginApi = requirePluginApi();

// Must stay: the classic JSX transform compiles every element to
// React.createElement, which resolves to this binding.
const React = PluginApi.React;

/** Marks the tags this plugin draws itself, so it never mistakes them for Stash's */
const OWN_TAG_MARK = "data-manga-tools-own-tag";

/** Class of the box the dialog's card is drawn in, inside Stash's editor area */
const DIALOG_HOST_CLASS = "manga-tools-dialog-host";

/** How long Apply waits for Stash to commit a changed model before merging as-is. */
const APPLY_SETTLE_MS = 200;

type ValuedName = "language" | "censorship" | "translationGroup";
type PresenceName = "manga" | "original";

type ValuedField = {
  kind: "valued";
  name: ValuedName;
  key: string;
  read: (filter: MangaToolsFilterModel) => MangaToolsLanguageSelection;
  options: (
    intl: MangaToolsIntl,
    selection: MangaToolsLanguageSelection
  ) => MangaToolsOption[];
  /** The mark before a row's label, or nothing for fields without one */
  rowMark: (option: MangaToolsOption) => {
    flag?: string | null;
    leading?: ReactElement | null;
  };
  search: boolean;
};

type PresenceField = {
  kind: "presence";
  name: PresenceName;
  key: string;
  read: (filter: MangaToolsFilterModel) => MangaToolsMangaState;
};

type DialogField = ValuedField | PresenceField;

const DIALOG_FIELDS: DialogField[] = [
  {
    kind: "presence",
    name: "manga",
    key: NS.MANGA_FIELD_NAME,
    read: readMangaFilter,
  },
  {
    kind: "valued",
    name: "language",
    key: NS.FIELD_NAME,
    read: readLanguageFilter,
    options: visibleOptions,
    rowMark: languageMark,
    search: true,
  },
  {
    kind: "valued",
    name: "censorship",
    key: NS.CENSORSHIP_FIELD_NAME,
    read: readCensorshipFilter,
    options: (intl) => censorshipFilterOptions(intl),
    rowMark: (option) => ({ leading: censorshipLeading(option.value) }),
    search: false,
  },
  {
    kind: "valued",
    name: "translationGroup",
    key: NS.TRANSLATION_GROUP_FIELD_NAME,
    read: readGroupFilter,
    options: translationGroupOptions,
    rowMark: () => ({}),
    search: true,
  },
  {
    kind: "presence",
    name: "original",
    key: NS.ORIGINAL_FIELD_NAME,
    read: readOriginalFilter,
  },
];

function fieldType(field: DialogField): string {
  return FIELD_CARD_TYPES[field.name];
}

type ValuedChoices = {
  [K in ValuedName]: MangaToolsLanguageSelection;
};
type PresenceChoices = { [K in PresenceName]: MangaToolsMangaState };
type Choices = { valued: ValuedChoices; presence: PresenceChoices };

function emptyValued(): MangaToolsLanguageSelection {
  return EMPTY_SELECTION;
}

function emptyChoices(): Choices {
  return {
    valued: {
      language: emptyValued(),
      censorship: emptyValued(),
      translationGroup: emptyValued(),
    },
    presence: { manga: "", original: "" },
  };
}

function readChoices(filter: MangaToolsFilterModel): Choices {
  return {
    valued: {
      language: readLanguageFilter(filter),
      censorship: readCensorshipFilter(filter),
      translationGroup: readGroupFilter(filter),
    },
    presence: {
      manga: readMangaFilter(filter),
      original: readOriginalFilter(filter),
    },
  };
}

function sameChoices(a: Choices, b: Choices): boolean {
  return (
    sameSelection(a.valued.language, b.valued.language) &&
    sameSelection(a.valued.censorship, b.valued.censorship) &&
    sameSelection(a.valued.translationGroup, b.valued.translationGroup) &&
    a.presence.manga === b.presence.manga &&
    a.presence.original === b.presence.original
  );
}

function choiceConditions(
  field: DialogField,
  choices: Choices
): MangaToolsCustomFieldCondition[] {
  if (field.kind === "valued") {
    return valuedConditions(field.key, choices.valued[field.name]);
  }
  return presenceConditions(field.key, choices.presence[field.name]);
}

function fieldByName(name: string): DialogField | undefined {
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
function removeConditionFromChoices(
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

function clearFieldInChoices(choices: Choices, name: string): Choices {
  const field = fieldByName(name);
  if (!field) return choices;
  if (field.kind === "presence") {
    return { ...choices, presence: { ...choices.presence, [field.name]: "" } };
  }
  return {
    ...choices,
    valued: { ...choices.valued, [field.name]: emptyValued() },
  };
}

/** The editor box inside every open card, ours and other criteria's alike */
const EDITOR_BOX_SELECTOR = ".criterion-list [data-type] .criterion-editor";

/** The card types this component portals into */
const CARD_TYPES = new Set(DIALOG_FIELDS.map(fieldType));

/**
 * The tags in the dialog's row, other than the pills inside a card.
 *
 * The pills a card draws beside its own editor are skipped: they are inside
 * `.criterion-list`, hidden by CSS, and are Stash's record of what the criterion
 * holds rather than part of the row that reports the filter. So are the tags
 * this plugin draws: they must stay visible when Stash's step aside, and in an
 * English UI they look enough like Stash's to be mistaken for them.
 */
function dialogRowTags(dialog: Element): HTMLElement[] {
  const all = dialog.querySelectorAll(TAG_SELECTOR);
  const ours: HTMLElement[] = [];

  for (let i = 0; i < all.length; i++) {
    if (all[i].closest(".criterion-list")) continue;
    if (all[i].hasAttribute(OWN_TAG_MARK)) continue;
    ours.push(all[i] as HTMLElement);
  }

  return ours;
}

/** The tags in the dialog's row that belong to one field */
function dialogFieldTags(
  name: string,
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): HTMLElement[] {
  if (!dialog) return [];
  return dialogRowTags(dialog).filter((tag) => isTagOf(name, tag));
}

/** The language tags in the dialog's row — the Language card's own list */
function dialogLanguageTags(): HTMLElement[] {
  return dialogFieldTags("language");
}

/** The mount points for open cards, created on first use, keyed by card type */
function dialogHosts(dialog: Element): { [type: string]: Element } {
  const hosts: { [type: string]: Element } = {};
  const boxes = dialog.querySelectorAll(EDITOR_BOX_SELECTOR);

  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const type = box.closest("[data-type]")?.getAttribute("data-type");
    if (!type || !CARD_TYPES.has(type)) continue;

    let host = box.querySelector("." + DIALOG_HOST_CLASS);
    if (!host) {
      host = document.createElement("div");
      host.className = DIALOG_HOST_CLASS;
      box.insertBefore(host, box.firstChild);
    }
    hosts[type] = host;
  }

  return hosts;
}

/** Our own row, held so the same node is reused and can be taken away again */
let dialogTagsFallback: HTMLElement | null = null;

/**
 * The row Stash draws for the criteria it knows about, or null if there is none.
 *
 * Deliberately find-only: manageDialogTags needs to know whether Stash's row is
 * there, and making one as a side effect of asking is how the plugin would end up
 * with a row it does not need.
 *
 * Our own row is skipped by reference — it carries the same classes, so nothing
 * else would tell the two apart, and taking it for Stash's is what would have
 * this module remove the very row it is about to draw into.
 */
function stashDialogTagsRow(
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): Element | null {
  if (!dialog) return null;
  const content = dialog.querySelector(".dialog-content");
  if (!content) return null;

  const rows = content.querySelectorAll(".filter-tags");
  for (let i = 0; i < rows.length; i++) {
    if (rows[i] === dialogTagsFallback) continue;
    if (!rows[i].closest(".criterion-list")) return rows[i];
  }

  return null;
}

/**
 * Where the dialog's tags go: Stash's row when it has one, and one of our own
 * when it does not.
 *
 * That row is inside `.dialog-content` and outside `.criterion-list`, which is
 * the point — it is not inside a card, so closing the card cannot take a tag away
 * with it.
 *
 * Stash renders its row only while the dialog holds at least one criterion, and
 * a dialog whose filter is empty has none: a value picked in that state would
 * then have nowhere to be shown, which is the case this exists for.
 */
function dialogTagsRow(
  dialog: Element | null = document.querySelector(".edit-filter-dialog")
): Element | null {
  const stash = stashDialogTagsRow(dialog);
  if (stash) {
    dropFallbackRow();
    return stash;
  }

  const content = dialog?.querySelector(".dialog-content");
  if (!content) {
    dropFallbackRow();
    return null;
  }

  if (!dialogTagsFallback) {
    dialogTagsFallback = document.createElement("div");
    // The classes Stash's own tag row carries — not the pill row's
    // (`d-flex justify-content-center mb-2`), which is a different element
    // inside a card and would space this one differently.
    dialogTagsFallback.className = "wrap-tags filter-tags";
  }

  if (dialogTagsFallback.parentNode !== content) {
    content.appendChild(dialogTagsFallback);
  }

  return dialogTagsFallback;
}

/** Takes our row away again once Stash is drawing one of its own */
function dropFallbackRow(): void {
  if (dialogTagsFallback?.parentNode) {
    dialogTagsFallback.parentNode.removeChild(dialogTagsFallback);
  }
}

/**
 * Words one field's tags in the dialog's row from the card.
 *
 * This is the one place the plugin writes to the dialog's row rather than the
 * list's, and the reason is that the two rows mean different things. The list's
 * row reports the filter the list is *applied* to. The dialog's reports the
 * dialog's *working copy* — which is why Stash's own criteria update it the
 * moment they are edited, several clicks before Apply. Our fields' working
 * copies live in the cards rather than in Stash's copy, so this has to say for
 * them what Stash says for its own criteria.
 *
 * Stash's tags are the ones written into, one label per tag, because a tag is
 * already a working, clickable piece of Stash's own UI and re-wording it is all
 * that is wrong with it. A tag is hidden only when the card has nothing to say
 * in its place — an emptied card, or fewer conditions than the dialog's copy
 * holds — and never for any other reason, so nothing here alternates from one
 * render to the next.
 *
 * Hidden rather than removed: it is Stash's element, React is entitled to
 * re-render it, and one it still owns is one it will not miss.
 */
function manageDialogFieldTags(
  name: string,
  labels: string[],
  tags: HTMLElement[] = dialogFieldTags(name)
): void {
  writeTagLabels(tags, labels, taggedField(name).mark);

  for (let i = 0; i < tags.length; i++) {
    const display = i < labels.length ? "" : "none";
    if (tags[i].style.display !== display) tags[i].style.display = display;
  }
}

/** Language-only alias of manageDialogFieldTags, kept for the smoke tests */
function manageDialogTags(labels: string[]): void {
  manageDialogFieldTags("language", labels);
}

/**
 * The labels a card has to draw itself: those the dialog has no tag for.
 *
 * Stash draws a tag per condition of the criterion in its copy, so the first
 * tags are the ones that already have somewhere to go and are handled by
 * manageDialogFieldTags. What is left over is a condition the dialog's copy does
 * not have — the first value picked into a dialog that had none at all.
 */
function ownTagLabels(labels: string[]): string[] {
  return labels.slice(dialogLanguageTags().length);
}

/**
 * The field and condition a tag's ✗ belongs to, or null for anything else.
 *
 * Stash's ✗ takes that condition out of the dialog's working copy. Each card's
 * state is what Apply merges, and it would otherwise go on showing a value the
 * dialog has dropped, so a click on one of our tags has to update the card too.
 *
 * Only the ✗: the tag's label is Stash's way into the card, and clicking it
 * changes nothing.
 */
function tagRemoveTarget(
  target: Element | null
): { name: string; index: number } | null {
  if (!target || typeof target.closest !== "function") return null;
  if (!target.closest(".edit-filter-dialog")) return null;

  const button = target.closest(TAG_SELECTOR + " button");
  if (!button) return null;
  const tag = button.closest(TAG_SELECTOR);
  if (!tag || tag.closest(".criterion-list")) return null;
  if (tag.hasAttribute(OWN_TAG_MARK)) return null;

  const position = tagPosition(tag, dialogFieldTags);
  return position ? { name: position.name, index: position.index } : null;
}

/** Was the ✗ of one of our tags in the dialog's row what was clicked? */
function clickedTagRemove(target: Element | null): boolean {
  return tagRemoveTarget(target) !== null;
}

/**
 * A tag this plugin draws itself, for a value Stash has no tag to show.
 *
 * The same markup as Stash's own down to the ✗ — a `tag-item badge` with a
 * `btn-secondary` button — so one drawn here is indistinguishable from one of
 * Stash's. That is not only for looks: it is why the dialog's row does not jump
 * when a card edit turns Stash's tag into ours.
 *
 * It is not clickable, unlike Stash's. There is nowhere for it to go: it only
 * appears while the dialog is open, with the card right beside it.
 */
function EmptyTag(props: { label: string; onRemove: () => void }) {
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;
  const Bootstrap = PluginApi.libraries.Bootstrap;

  // Deliberately no row around this. It joins Stash's own row, and a wrapper
  // would nest a second flex row inside it, whose margin would inflate the height
  // of the row Stash drew — which stretches the native badges sitting in it and
  // makes them look bigger. Only the fallback row, made above, is a row.
  return (
    <span
      className="tag-item badge badge-secondary"
      // So that dialogFieldTags never mistakes this for one of Stash's
      data-manga-tools-own-tag=""
    >
      {props.label}
      {Bootstrap ? (
        // `variant` alone: adding the class names as well is how this came out
        // as `btn btn-secondary btn btn-secondary`.
        <Bootstrap.Button variant="secondary" onClick={props.onRemove}>
          <Icon icon={Solid.faXmark || Solid.faTimes} />
        </Bootstrap.Button>
      ) : null}
    </span>
  );
}

/**
 * What of the dialog's DOM this component draws into, as one comparable value.
 *
 * Several things, each of which has to be noticed separately: the dialog
 * appearing or disappearing, which card editor boxes are open, and the tag row
 * coming and going — the last of which changes on its own, since Stash renders
 * that row only while the dialog's copy holds a criterion. Any change means
 * there is something to draw or something to take away.
 *
 * The dialog is asked first because the others cannot exist without it, which
 * keeps the common case — no dialog open — to a single query on every mutation.
 */
function dialogDomState(): string {
  const dialog = document.querySelector(".edit-filter-dialog");
  if (!dialog) return "";

  const open: string[] = [];
  const boxes = dialog.querySelectorAll(EDITOR_BOX_SELECTOR);
  for (let i = 0; i < boxes.length; i++) {
    const type = boxes[i].closest("[data-type]")?.getAttribute("data-type");
    if (type && CARD_TYPES.has(type)) open.push(type);
  }
  return (
    "dialog|" +
    open.join(",") +
    (stashDialogTagsRow(dialog) ? "|tags" : "") +
    (dialogTagsFallback?.parentNode ? "|fallback" : "")
  );
}

/** One valued field's card: the same rows as its sidebar section, include/exclude */
function ValuedDialogCard(props: {
  field: ValuedField;
  choice: MangaToolsLanguageSelection;
  onChoice: (next: MangaToolsLanguageSelection) => void;
  query: string;
  onQuery: (next: string) => void;
}) {
  const intl = PluginApi.libraries.Intl.useIntl();
  const searchInput = useFocus();
  const field = props.field;
  const choice = props.choice;
  const query = props.query;

  const options = React.useMemo(
    () => field.options(intl, choice),
    [field, intl, choice]
  );
  const selectable = selectableOptions(choice, options);

  const chosen = selectable.filter(
    (o) => choice.included.indexOf(o.value) !== -1
  );
  const excludedChosen = selectable.filter(
    (o) => choice.excluded.indexOf(o.value) !== -1
  );
  const candidates = selectable.filter(
    (o) =>
      choice.included.indexOf(o.value) === -1 &&
      choice.excluded.indexOf(o.value) === -1 &&
      matchesQuery(o, query)
  );

  const showModifiers = isEmptySelection(choice);

  function pick(value: string): void {
    props.onChoice(toggleIncluded(choice, value));
    props.onQuery("");
  }

  function exclude(value: string): void {
    props.onChoice(toggleExcluded(choice, value));
    props.onQuery("");
  }

  return (
    <div className="manga-tools-dialog-card">
      <div className="selectable-filter">
        {field.search ? (
          <ClearableInput
            focus={searchInput}
            value={query}
            setValue={props.onQuery}
            placeholder={message(intl, "actions.search", "Search") + "…"}
            onEnter={() => {
              // Enter takes the one value left, as Stash's own list does.
              if (candidates.length !== 1) return;
              pick(candidates[0].value);
            }}
          />
        ) : null}
        <ul>
          {choice.modifier ? (
            <LanguageRow
              variant="dialog"
              modifier
              state="included"
              label={
                choice.modifier === "any"
                  ? message(intl, "criterion_modifier_values.any", "Any")
                  : message(intl, "criterion_modifier_values.none", "None")
              }
              onClick={() => {
                props.onChoice(withoutModifier(choice));
              }}
            />
          ) : null}
          {chosen.map((o) => (
            <LanguageRow
              key={"in-" + o.value}
              variant="dialog"
              state="included"
              label={o.label}
              {...field.rowMark(o)}
              onClick={() => {
                props.onChoice(toggleIncluded(choice, o.value));
              }}
            />
          ))}
          {excludedChosen.map((o) => (
            <li key={"ex-" + o.value} className="excluded-object">
              <LanguageRow
                variant="dialog"
                state="excluded"
                label={o.label}
                {...field.rowMark(o)}
                onClick={() => {
                  props.onChoice(toggleExcluded(choice, o.value));
                }}
              />
            </li>
          ))}
          {showModifiers ? (
            <LanguageRow
              variant="dialog"
              modifier
              state="candidate"
              canExclude={false}
              label={message(intl, "criterion_modifier_values.any", "Any")}
              onClick={() => {
                props.onChoice(withModifier(choice, "any"));
              }}
            />
          ) : null}
          {showModifiers ? (
            <LanguageRow
              variant="dialog"
              modifier
              state="candidate"
              canExclude={false}
              label={message(intl, "criterion_modifier_values.none", "None")}
              onClick={() => {
                props.onChoice(withModifier(choice, "none"));
              }}
            />
          ) : null}
          {candidates.map((o) => (
            <LanguageRow
              key={o.value}
              variant="dialog"
              state="candidate"
              label={o.label}
              {...field.rowMark(o)}
              canExclude
              onClick={() => {
                pick(o.value);
              }}
              onExclude={() => {
                exclude(o.value);
              }}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** One presence field's card: the two values, the chosen one first */
function PresenceDialogCard(props: {
  choice: MangaToolsMangaState;
  onChoice: (next: MangaToolsMangaState) => void;
}) {
  const intl = PluginApi.libraries.Intl.useIntl();
  const options = presenceFilterOptions(intl);
  const chosen = options.filter((o) => o.value === props.choice);
  const candidates = options.filter((o) => o.value !== props.choice);

  function choose(value: MangaToolsMangaState): void {
    props.onChoice(props.choice === value ? "" : value);
  }

  return (
    <div className="manga-tools-dialog-card">
      <div className="selectable-filter">
        <ul>
          {chosen.map((o) => (
            <LanguageRow
              key={o.value}
              variant="dialog"
              state="included"
              label={o.label}
              onClick={() => {
                choose(o.value);
              }}
            />
          ))}
          {candidates.map((o) => (
            <LanguageRow
              key={o.value}
              variant="dialog"
              state="candidate"
              label={o.label}
              singleValue
              canExclude={false}
              onClick={() => {
                choose(o.value);
              }}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * All of the plugin's cards in Stash's "edit filters" dialog.
 *
 * One component for every field, because the dialog has one Apply and the cards'
 * changes have to merge in one write — and one component so the dialog's tag row
 * and card state have one owner.
 */
export function DialogFilterCards(props: { filter: MangaToolsFilterModel }) {
  const intl = PluginApi.libraries.Intl.useIntl();
  const history = PluginApi.libraries.ReactRouterDOM.useHistory();

  const bumpState = React.useState(0);
  const bump = bumpState[1];

  // What is applied right now, read from the model on every render rather than
  // snapshotted once: Apply replaces the model, and a snapshot taken at mount
  // would go on describing the filter as it was before.
  const applied = readChoices(props.filter);

  // What the reader has chosen in the cards, which is what Apply writes.
  const choicesState = React.useState<Choices>(applied);
  const choices = choicesState[0];
  const setChoices = choicesState[1];

  // One search string per searchable field; the card owns nothing of its own
  // beyond its choice.
  const queriesState = React.useState<{ [name: string]: string }>({});
  const queries = queriesState[0];
  const setQueries = queriesState[1];
  const clearQuery = React.useCallback((name: string) => {
    setQueries((previous) =>
      previous[name] ? { ...previous, [name]: "" } : previous
    );
  }, []);

  /**
   * Set when Apply is pressed, cleared once the merge has run.
   *
   * Deliberately not "the model changed": a filter changed from the sidebar
   * while this dialog happens to be open would otherwise have the cards'
   * unapplied selections merged into it, which is not what pressing nothing
   * means.
   */
  const applyPending = React.useRef(false);
  /** The bounded wait that merges a card-only edit; see the Apply click. */
  const applyTimer = React.useRef<number | null>(null);
  /** The latest working copy, for the timer and the render effect to read. */
  const choicesRef = React.useRef(choices);
  choicesRef.current = choices;
  /** The list's model as of the last render; see the merge effect. */
  const lastModel = React.useRef<MangaToolsFilterModel | null>(null);

  /**
   * Writes the cards' edits into a filter model and back to the URL.
   *
   * The URL is the route in: Stash reads it on every navigation, so this is the
   * same path the sidebar takes. Only fields whose card differs from the model
   * are written; a field left as it was is not touched, so a criterion Stash's
   * own controls changed on Apply stays changed.
   */
  const merge = React.useCallback(
    (model: MangaToolsFilterModel, current: Choices) => {
      const updates: {
        field: string;
        conditions: MangaToolsCustomFieldCondition[];
      }[] = [];

      for (const field of DIALOG_FIELDS) {
        if (field.kind === "valued") {
          const choice = current.valued[field.name];
          if (sameSelection(choice, field.read(model))) continue;
          updates.push({
            field: field.key,
            conditions: valuedConditions(field.key, choice),
          });
        } else {
          const choice = current.presence[field.name];
          if (choice === field.read(model)) continue;
          updates.push({
            field: field.key,
            conditions: presenceConditions(field.key, choice),
          });
        }
      }
      if (!updates.length) return;

      const search = fieldConditionsQuery(
        model,
        updates,
        updates.some((update) => update.field === NS.FIELD_NAME)
      );
      if (search === null) {
        console.error(
          "[mangaTools] this list has no custom-fields criterion, so the filter could not be applied"
        );
        return;
      }

      replaceSearch(history, search);
    },
    [history]
  );

  /**
   * What this component draws depends on DOM Stash owns and React never reports:
   * the dialog, the card's body, and the dialog's tag row. Watching for clicks
   * is not enough — the card can open in the same commit as the dialog itself —
   * so the mount points are watched rather than predicted. A mutation callback
   * is a microtask, which is before the browser paints, and React renders a
   * state change made outside an event handler synchronously.
   */
  const dialogDom = React.useRef("");
  React.useEffect(() => {
    if (typeof MutationObserver !== "function") return;

    const observer = new MutationObserver(() => {
      const state = dialogDomState();
      if (state === dialogDom.current) return;

      dialogDom.current = state;
      bump((v) => v + 1);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, []);

  /** Apply, and the ways Stash itself takes one of our conditions away */
  React.useEffect(() => {
    function onClick(event: Event) {
      const clicked = event.target as Element | null;
      if (!clicked || typeof clicked.closest !== "function") return;
      if (!clicked.closest(".edit-filter-dialog")) return;

      // Apply, as Stash draws it: the one primary button in the dialog's footer.
      //
      // On the *capture* phase, deliberately, so this runs before React's own
      // handler and therefore before the render that follows it. The flag only
      // has to be standing by the time the merge effect runs, and capture is the
      // ordering that guarantees it — on the bubble phase it is set after React
      // has already re-rendered, and the effect may well have run by then, in
      // which case it sees nothing pending and the merge never happens again.
      if (clicked.closest(".modal-footer button.btn-primary")) {
        applyPending.current = true;
        if (applyTimer.current !== null)
          window.clearTimeout(applyTimer.current);

        // When Apply committed other criteria too, the list's model prop becomes
        // the committed copy a commit later and the render effect below merges
        // then. When only our cards changed, Stash's filter did not change at
        // all and there is no new model to wait for — so this is a bounded wait.
        applyTimer.current = window.setTimeout(() => {
          applyTimer.current = null;
          if (!applyPending.current) return;
          applyPending.current = false;
          const model = lastModel.current;
          if (model) merge(model, choicesRef.current);
        }, APPLY_SETTLE_MS);
      }

      // Every way Stash itself takes a condition away — "clear all" — empties
      // the dialog's working copy, which our cards are not part of: clearing all
      // means clearing the cards too.
      if (clicked.closest(".clear-all-button")) {
        setChoices(emptyChoices());
        setQueries({});
        return;
      }

      // The ✗ on one of our tags in the dialog's row removes that condition
      // from Stash's copy; the card it stands for has to follow.
      const target = tagRemoveTarget(clicked);
      if (target) {
        setChoices((previous) =>
          removeConditionFromChoices(previous, target.name, target.index)
        );
        clearQuery(target.name);
        return;
      }

      // A card's own remove button in Stash's header removes the criterion it
      // keys on: our card's type is the field, and the generic custom-fields
      // card carries every field condition at once.
      const removeButton = clicked.closest(
        ".criterion-list .remove-criterion-button"
      );
      if (removeButton) {
        const card = removeButton.closest("[data-type]");
        const type = card?.getAttribute("data-type") || "";
        if (type === "custom_fields") {
          setChoices(emptyChoices());
          setQueries({});
        } else {
          const field = DIALOG_FIELDS.find(
            (candidate) => fieldType(candidate) === type
          );
          if (field) {
            setChoices((previous) => clearFieldInChoices(previous, field.name));
            clearQuery(field.name);
          }
        }
      }
    }

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
  }, [merge, clearQuery]);

  /**
   * The merge when Apply committed other criteria too.
   *
   * Apply commits the dialog's *copy*, and the filter this component is rendered
   * with is the list's, which becomes that copy a commit later, when Stash's own
   * hook re-reads the URL Apply wrote. That new model is the one to merge into,
   * and it comes with everything else the dialog did — a criterion removed there
   * stays removed. Merging before it arrives would write a third filter —
   * neither the committed one nor the one in hand — and Stash's URL
   * reconciliation cannot tell a different filter from a correction, so the URL
   * and the filter state would go on rewriting each other.
   *
   * If the model never changes (only our cards were edited), the bounded timer
   * set on the Apply click does the merge instead.
   */
  React.useEffect(() => {
    const model = props.filter;
    const previous = lastModel.current;
    lastModel.current = model;

    if (!applyPending.current) return;

    // Still waiting: the filter has not become what Apply committed yet. This is
    // checked on every render rather than once, because how many renders the wait
    // lasts is Stash's business — a fresh page has more of them, which is why the
    // first Apply after a reload is the one that used to miss.
    if (!previous || previous === model) return;

    applyPending.current = false;
    if (applyTimer.current !== null) {
      window.clearTimeout(applyTimer.current);
      applyTimer.current = null;
    }
    merge(model, choicesRef.current);
  });

  // A dialog closed with an Apply still settling takes its timer with it.
  React.useEffect(() => {
    return () => {
      if (applyTimer.current !== null) window.clearTimeout(applyTimer.current);
    };
  }, []);

  const dialog = document.querySelector(".edit-filter-dialog");

  // What each field's tags should say, from the card's working copy rather than
  // from the applied filter: the dialog's row reports the working copy. Nothing
  // is read or written while the dialog is closed, which is most of the page's
  // life — this component is mounted for as long as the gallery list is.
  const fieldLabels: { [name: string]: string[] } = {};
  const fieldTags: { [name: string]: HTMLElement[] } = {};
  const ownTags: { name: string; index: number; label: string }[] = [];
  const hosts = dialog ? dialogHosts(dialog) : {};
  let ownTagsRow: Element | null = null;

  if (dialog) {
    const rowTags = dialogRowTags(dialog);
    for (const field of DIALOG_FIELDS) {
      const conditions = choiceConditions(field, choices);
      const labels = conditions.length
        ? tagLabels(intl, { value: conditions }) || []
        : [];
      fieldLabels[field.name] = labels;

      // The tags already in Stash's row for this field, once per render: the
      // labels that outnumber them need tags of this plugin's own, and the
      // layout effect below words the same nodes.
      const tags = rowTags.filter((tag) => isTagOf(field.name, tag));
      fieldTags[field.name] = tags;
      for (let i = tags.length; i < labels.length; i++) {
        ownTags.push({ name: field.name, index: i, label: labels[i] });
      }
    }
    if (ownTags.length) ownTagsRow = dialogTagsRow(dialog);
  }

  /**
   * The dialog's tags, worded from the cards — and Stash's row taken away again
   * when there is nothing of ours left to say in it.
   *
   * A layout effect rather than the render body because it writes to DOM React
   * owns; it runs on every commit, and every write in it is guarded on the value
   * actually changing — so a commit that has nothing to do leaves the DOM alone.
   */
  React.useLayoutEffect(() => {
    if (!dialog) {
      dropFallbackRow();
      return;
    }
    for (const field of DIALOG_FIELDS) {
      manageDialogFieldTags(
        field.name,
        fieldLabels[field.name] || [],
        fieldTags[field.name] || []
      );
    }
    if (!ownTagsRow) dropFallbackRow();
  });

  /**
   * What the cards start from, re-read from the filter each time the dialog
   * opens.
   *
   * Stash snapshots the filter when its dialog mounts — `cloneDeep` in
   * EditFilterDialog, and a fresh dialog is mounted for every open — so its cards
   * always describe the filter as it stands. This component is mounted for as
   * long as the gallery list is, so its state would otherwise go on describing
   * whichever filter was in place when the page first loaded.
   *
   * Once per dialog, counted rather than flagged, so opening a card, closing it
   * and opening it again cannot discard a choice that has not been applied yet.
   * A layout effect so the card's first paint already shows the right rows.
   */
  const sessionRef = React.useRef(0);
  const syncedRef = React.useRef(-1);
  React.useLayoutEffect(() => {
    if (!dialog) {
      sessionRef.current += 1;
      syncedRef.current = -1;
      return;
    }

    if (syncedRef.current === sessionRef.current) return;
    syncedRef.current = sessionRef.current;

    const next = readChoices(props.filter);
    setChoices((previous) => (sameChoices(previous, next) ? previous : next));
    setQueries({});
  });

  if (!dialog) return null;

  const portals: ReactNode[] = [];
  for (const field of DIALOG_FIELDS) {
    const type = fieldType(field);
    const host = hosts[type];
    if (!host) continue;

    if (field.kind === "valued") {
      portals.push(
        PluginApi.ReactDOM.createPortal(
          <ValuedDialogCard
            key={field.name}
            field={field}
            choice={choices.valued[field.name]}
            onChoice={(next) => {
              setChoices((previous) => ({
                ...previous,
                valued: { ...previous.valued, [field.name]: next },
              }));
            }}
            query={queries[field.name] || ""}
            onQuery={(next) => {
              setQueries((previous) => ({ ...previous, [field.name]: next }));
            }}
          />,
          host,
          type
        )
      );
    } else {
      portals.push(
        PluginApi.ReactDOM.createPortal(
          <PresenceDialogCard
            key={field.name}
            choice={choices.presence[field.name]}
            onChoice={(next) => {
              setChoices((previous) => ({
                ...previous,
                presence: { ...previous.presence, [field.name]: next },
              }));
            }}
          />,
          host,
          type
        )
      );
    }
  }

  const ownTagButton = (entry: {
    name: string;
    index: number;
    label: string;
  }) => (
    <EmptyTag
      key={entry.name + ":" + entry.index}
      label={entry.label}
      onRemove={() => {
        setChoices((previous) =>
          removeConditionFromChoices(previous, entry.name, entry.index)
        );
        clearQuery(entry.name);
      }}
    />
  );

  return (
    <>
      {portals}
      {ownTagsRow
        ? PluginApi.ReactDOM.createPortal(ownTags.map(ownTagButton), ownTagsRow)
        : null}
    </>
  );
}

// Published on the namespace so the smoke tests can exercise the dialog's tag
// machinery without mounting the cards themselves.
NS.manageDialogTags = manageDialogTags;
NS.ownTagLabels = ownTagLabels;
NS.clickedTagRemove = clickedTagRemove;
