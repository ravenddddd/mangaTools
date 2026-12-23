/**
 * Shared filter presentation: option lists, dialog rows, and the DOM primitives
 * that recognise Stash's tags for our criteria.
 *
 * The tag recognisers are deliberately in one place. `TAGGED_FIELDS` carries each
 * field's key and mark attribute, and `tagPosition` / `writeTagLabels` /
 * `isTagOf` are what both the sidebar and the dialog build on, so the two cannot
 * stop recognising each other's tags.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import { Flag, noLanguageMark } from "@/features/fields/language";
import { keyboardClickHandler } from "@/native/utils/keyboard";
import { getLocale, t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import type { ReactElement } from "react";
import { settings } from "@/core/settings";
import { describe, languageOptions } from "@/core/fields/languages";
import { translationGroups } from "@/core/store";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
} from "@/core/fields";
import { CensorshipIcon } from "@/features/fields/censorship";
import type {
  MangaToolsFieldName,
  MangaToolsLanguageSelection,
  MangaToolsMangaState,
  MangaToolsOption,
} from "@/core/plugin-api";

const PluginApi = requirePluginApi();

/**
 * The languages a surface offers.
 *
 * The enabled-languages setting limits the choices, and a value the selection
 * already holds stays visible even if it has since been disabled — otherwise the
 * list would be filtered by something the reader cannot see.
 *
 * Shared rather than written out per surface: the sidebar section and the dialog's
 * card must offer the same choices, or a filter set in one is not the filter the
 * other shows.
 *
 * @param selection - The current language filter selection
 * @returns The options to offer, including any values the selection already holds
 */
export function visibleOptions(
  selection: MangaToolsLanguageSelection
): MangaToolsOption[] {
  const locale = getLocale();
  const options = languageOptions(locale).filter(
    (o) =>
      !settings.enabledLanguages ||
      settings.enabledLanguages.has(o.value) ||
      isChosen(selection, o.value)
  );
  const known = new Set(options.map((option) => option.value));
  selection.included.concat(selection.excluded).forEach((value) => {
    if (known.has(value)) return;
    known.add(value);
    const info = describe(value, locale);
    options.push({
      value,
      label: info?.name ?? value,
      flag: info?.flag ?? null,
    });
  });
  return options;
}

/**
 * Whether a selection already carries this value, included or excluded.
 *
 * @param selection - The current language filter selection
 * @param value - The language code to look for
 * @returns True when the value is included or excluded in the selection
 */
export function isChosen(
  selection: MangaToolsLanguageSelection,
  value: string
): boolean {
  return (
    selection.included.indexOf(value) !== -1 ||
    selection.excluded.indexOf(value) !== -1
  );
}

/**
 * Narrows a list to the values the current filter's galleries carry, keeping
 * whatever the surface must still show — a chosen value, or the current state.
 *
 * @param options - Candidate options to narrow
 * @param available - Values the filter's galleries carry, or null for no narrowing
 * @param keep - Predicate for options that must stay regardless
 * @returns The options kept, or the original list when no narrowing applies
 * @typeParam T - Option type with a string `value` compared against `available`
 */
export function narrowOptions<
  T extends {
    /** Option value compared against the available set */
    value: string;
  },
>(
  options: T[],
  available: Set<string> | null,
  keep: (option: T) => boolean
): T[] {
  if (!available) return options;
  return options.filter(
    (option) => available.has(option.value) || keep(option)
  );
}

/**
 * Nothing is selectable while (Any) or (None) is set: there is no particular value
 * to pick in those states. That is Stash's own rule — its `useCandidates` returns
 * an empty list for IsNull and NotNull — and it is why choosing (None) in the
 * studio filter makes the studio list disappear. The search box stays, standing
 * over nothing, exactly as it does there.
 *
 * @param selection - The current language filter selection
 * @param options - The options to offer
 * @returns The options, or an empty list while a modifier is set
 */
export function selectableOptions(
  selection: MangaToolsLanguageSelection,
  options: MangaToolsOption[]
): MangaToolsOption[] {
  return selection.modifier ? [] : options;
}

/**
 * Does an option match what the reader typed? Against the name and the code both.
 *
 * @param option - The option to test
 * @param query - The text the reader typed
 * @returns True when the option's label or value contains the query
 */
export function matchesQuery(option: MangaToolsOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    option.label.toLowerCase().indexOf(needle) !== -1 ||
    option.value.toLowerCase().indexOf(needle) !== -1
  );
}

/**
 * The flag to draw for an option, or null when flags are turned off.
 *
 * @param option - The option whose flag is wanted
 * @returns The flag code, or null when flags are off or the option has none
 */
export function flagOf(option: MangaToolsOption): string | null {
  return settings.showFlags ? option.flag : null;
}

/**
 * What a language row draws before its label: its flag, or — for the one value that
 * is not a place — this plugin's own mark.
 *
 * Spread onto a FilterRow, so it says `flag` for every language and `leading` for
 * the one that has none; a value the table cannot name gets neither, which is what
 * such a value has always got. See noLanguageMark in fields/language.tsx.
 *
 * @param option - The option whose mark is wanted
 * @returns Either a `leading` mark or a `flag` for the row
 */
export function languageMark(option: MangaToolsOption): {
  /** Flag code for the language, or null when there is none or flags are off */
  flag?: string | null;
  /** Plugin mark for a value that is not a place, drawn where the flag would go */
  leading?: ReactElement | null;
} {
  const mark = noLanguageMark(option.value);
  return mark ? { leading: mark } : { flag: flagOf(option) };
}

/**
 * The censorship icon for a value, drawn where a language row draws its flag.
 *
 * @param value - The stored censorship value
 * @returns The censorship icon element
 */
export function censorshipLeading(value: string): ReactElement | null {
  return <CensorshipIcon value={value} />;
}

/**
 * The translation group's options: the names the library holds, and nothing else.
 *
 * **No flags**, unlike the language list beside it: the flag a group could carry is
 * its galleries' usual language, which is a *suggestion* about a different field —
 * it belongs where it is a suggestion, which is the edit page's menu and the bulk
 * dialog's row, and in a list whose job is "which group" it is one more thing to
 * read past. The names are the whole of the answer here.
 *
 * A name the filter already asks for is kept even when no gallery carries it any
 * more, for the reason the language list keeps a disabled code (see
 * visibleOptions): a filter showing a value that is not in its own list is a filter
 * nobody can read.
 *
 * @param selection - The current translation group filter selection
 * @returns The translation group names, including any the selection already holds
 */
export function translationGroupOptions(
  selection: MangaToolsLanguageSelection
): MangaToolsOption[] {
  // Name order, in the reader's collation — the same order the bulk row uses. The
  // edit form can be ordered by use instead (`settings.groupOrder`); a filter is a list to
  // scan and search, so it stays where the last look left it.
  const options: MangaToolsOption[] = translationGroups(getLocale()).map(
    (name) => ({
      value: name,
      label: name,
      flag: null,
    })
  );

  const known = new Set(options.map((option) => option.value));

  const asked = selection.included.concat(selection.excluded);
  asked.forEach((name) => {
    if (known.has(name)) return;
    known.add(name);
    options.push({ value: name, label: name, flag: null });
  });

  return options;
}

/**
 * The two values a presence field offers, from the synced native messages
 *
 * @returns The marked and unmarked options, labelled from the native messages
 */
export function presenceFilterOptions(): {
  /** Presence state the option selects */
  value: MangaToolsMangaState;
  /** Localised label shown for the option */
  label: string;
}[] {
  return [
    { value: "marked", label: t("native.true") },
    { value: "unmarked", label: t("native.false") },
  ];
}

/**
 * The leading flag element for a filter row, or null when there is none.
 *
 * @param flag - The flag code to draw
 * @returns The flag element, or null when there is no flag
 */
export function flagElement(
  flag: string | null | undefined
): ReactElement | null {
  return flag ? (
    <Flag flag={flag} className="manga-tools-flag manga-tools-row-flag" />
  ) : null;
}

/**
 * One row of a dialog field card.
 *
 * @param props - The component props
 * @returns The row element
 */
export function FilterRow(props: {
  label: string;
  state: "candidate" | "included" | "excluded";
  flag?: string | null;
  /** A leading element drawn where a flag would go — the censorship chess icon. */
  leading?: ReactElement | null;
  modifier?: boolean;
  canExclude?: boolean;
  /**
   * A row whose criterion holds one value at a time, so there is nothing for the
   * plus to add. Stash hides it with a class rather than by not drawing it —
   * `visibility: hidden` in its list styles — which is what keeps a single-value
   * row's label lined up with a multi-value one's. Only ever passed for a
   * *candidate*: Stash's own selected row has no such class, and neither should
   * this one, or the tick would be hidden with the plus.
   */
  singleValue?: boolean;
  onClick: () => void;
  onExclude?: () => void;
}) {
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Regular = PluginApi.libraries.FontAwesomeRegular || {};
  const Icon = PluginApi.components.Icon;
  const Bootstrap = PluginApi.libraries.Bootstrap;
  useLocale();

  const hover = React.useState(false);
  const hovered = hover[0];
  const setHovered = hover[1];

  const selected = props.state !== "candidate";
  const excluded = props.state === "excluded";

  function setHover(next: boolean) {
    return () => {
      setHovered(next);
    };
  }

  // A plus to add, a tick once added, a cross once excluded — and under the
  // cursor the tick or cross becomes a hollow cross, which is how Stash says
  // that clicking takes it away again.
  const icon = !selected
    ? Solid.faPlus
    : hovered
      ? Regular.faTimesCircle || Solid.faTimesCircle
      : excluded
        ? Solid.faTimesCircle
        : Solid.faCheckCircle;

  const labelClass = excluded
    ? "excluded-object-label"
    : selected
      ? "selected-object-label"
      : "unselected-object-label";

  return (
    <li
      className={
        (selected ? "selected-object" : "unselected-object") +
        (props.modifier ? " modifier-object" : "") +
        " manga-tools-row"
      }
    >
      <a
        tabIndex={0}
        onClick={props.onClick}
        onKeyDown={keyboardClickHandler(props.onClick)}
        onMouseEnter={setHover(true)}
        onMouseLeave={setHover(false)}
        onFocus={setHover(true)}
        onBlur={setHover(false)}
      >
        <div>
          <Icon
            className={
              "fa-fw " +
              (excluded ? "exclude-icon" : "include-button") +
              (props.singleValue ? " single-value" : "")
            }
            icon={icon}
          />
          {props.leading != null ? props.leading : flagElement(props.flag)}
          <span className={labelClass}>{props.label}</span>
        </div>
        <div>
          {props.canExclude && !selected && Bootstrap ? (
            <Bootstrap.Button
              // `secondary` keeps the exclude button from rendering as a solid
              // blue Bootstrap block.
              variant="secondary"
              className="minimal exclude-button"
              onClick={(e: { stopPropagation: () => void }) => {
                e.stopPropagation();
                if (props.onExclude) props.onExclude();
              }}
              onKeyDown={(e: { stopPropagation: () => void }) => {
                e.stopPropagation();
              }}
            >
              <span className="exclude-button-text">
                {t("native.actions.exclude_lowercase")}
              </span>
              <Icon className="fa-fw exclude-icon" icon={Solid.faMinus} />
            </Bootstrap.Button>
          ) : null}
        </div>
      </a>
    </li>
  );
}

/** Every tag Stash draws, in both of the rows that show a filter's criteria */
export const TAG_SELECTOR = ".filter-tags .tag-item";

/**
 * Set on a Stash tag this plugin has worded, holding the wording it put there.
 *
 * Needed because a tag that has been re-worded is no longer recognisable by its
 * text — in most UI languages the wording written here does not open with the raw
 * field name — and the dialog's tags have to be found again on later renders: to
 * be shown again when the card falls back into line with the applied filter, and
 * to be hidden again after Stash has re-rendered them.
 *
 * Holding the label rather than being an empty marker is what makes it safe.
 * React can reuse an element for another criterion's tag, where Stash's own tag
 * keys collide; when it does, it rewrites the text and the attribute no longer
 * matches it — so the tag is treated as whatever it now is.
 */
const TAG_MARK = "data-manga-tools-language";

/**
 * Is this tag Stash's tag for a criterion of ours?
 *
 * Recognised by its text, there being no attribute on a tag saying which criterion
 * it came from. Every one of Stash's formats opens with the field name and then a
 * space — "{criterion} (custom field) …" for a criterion's own tag, "{criterion} …"
 * for the pills beside the editor — so that much is matched. The trailing space
 * is what makes a bare prefix safe, since no other field can begin with the same
 * run of characters *and* a space. See TAG_MARK for the tag that has already been
 * re-worded and so no longer says that.
 *
 * @param tag - The tag element to test
 * @param fieldName - The field's name as it appears in the tag text
 * @param mark - Data attribute holding the wording written into the tag
 * @returns True when the tag belongs to the criterion for that field
 */
export function isFieldTag(
  tag: Element,
  fieldName: string,
  mark: string
): boolean {
  // The label is the tag's first child — `{label}` ahead of the ✗ button.
  const text = tag.firstChild;
  if (text?.nodeType !== 3 /* TEXT_NODE */) return false;

  const value = String(text.nodeValue).trim();

  // **Both sides are trimmed, and that is not cosmetic.** A tag for (Any)/(None)
  // is Stash's format string with an empty value, so its label ends with the
  // space before that value — and the mark is written with the same label. The
  // text was compared trimmed and the mark raw, so the two disagreed on exactly
  // the tags the mark exists for: the re-worded tag was not recognised on the
  // next pass, the card drew the label a second time, and its ✗ stopped being
  // ours. An empty mark still matches nothing.
  const stamped = tag.getAttribute(mark);
  if (stamped && stamped.trim() === value) return true;

  const prefix = fieldName.toLowerCase() + " ";
  return value.toLowerCase().indexOf(prefix) === 0;
}

/**
 * The fields whose tags this plugin re-words, and the mark it leaves on each.
 *
 * One mark per field, because a tag Stash drew for our criterion carries the
 * custom field's raw key and nothing that says which of our fields it is. The
 * mark is both how a tag is recognised on a later pass and how one section's
 * tags are told from another's.
 *
 * A table rather than per-field constants and predicates: entries differ only in
 * these three strings and every reader is the same loop.
 */
type TaggedFieldName = MangaToolsFieldName | "manga";

/** One filterable field offered to Stash's tag list. */
export type TaggedField = {
  /** Name the surfaces know the field by. */
  name: TaggedFieldName;
  /** Stored custom field key Stash puts in the tag. */
  key: string;
  /** Data attribute that records the wording written into the tag. */
  mark: string;
};

/** Fields whose active values are shown as tags above the gallery list. */
export const TAGGED_FIELDS: TaggedField[] = [
  { name: "language", key: FIELD_NAME, mark: TAG_MARK },
  {
    name: "censorship",
    key: CENSORSHIP_FIELD_NAME,
    mark: "data-manga-tools-censorship",
  },
  {
    name: "manga",
    key: MANGA_FIELD_NAME,
    mark: "data-manga-tools-manga",
  },
  {
    name: "translationGroup",
    key: TRANSLATION_GROUP_FIELD_NAME,
    mark: "data-manga-tools-group",
  },
  {
    name: "original",
    key: ORIGINAL_FIELD_NAME,
    mark: "data-manga-tools-original",
  },
];

/**
 * One entry above, by the name the surfaces know the field by.
 *
 * @param name - The field name
 * @returns The matching field entry
 */
export function taggedField(name: string): TaggedField {
  const field = TAGGED_FIELDS.find((entry) => entry.name === name);
  if (!field) {
    throw new Error("[mangaTools] unknown tagged filter field: " + name);
  }
  return field;
}

/**
 * One entry above, by its stored field key.
 *
 * @param key - The stored custom field key
 * @returns The matching field entry, or null when the key is not tagged
 */
export function taggedFieldByKey(key: string): TaggedField | null {
  return TAGGED_FIELDS.find((entry) => entry.key === key) ?? null;
}

/**
 * Is this tag Stash's tag for that field?
 *
 * @param name - The field name
 * @param tag - The tag element to test
 * @returns True when the tag belongs to that field's criterion
 */
export function isTagOf(name: string, tag: Element): boolean {
  const field = taggedField(name);
  return isFieldTag(tag, field.key, field.mark);
}

/**
 * The field a tag belongs to, and its place among that field's tags.
 *
 * The tag's place is the condition's place: Stash draws these tags in the
 * criterion's own order, and the relabel passes write one label per tag in that
 * same order. Shared by the list's row and the dialog's so both resolve a click
 * the same way; the caller supplies which row's tags it is looking in.
 *
 * @param tag - The tag element to locate
 * @param tagsOf - Returns the tags of one field in the row being searched
 * @returns The field name, key and tag index, or null when no field matches
 */
export function tagPosition(
  tag: Element,
  tagsOf: (name: string) => Element[]
): {
  /** Name the surfaces know the field by */
  name: string;
  /** Stored custom field key of the field */
  key: string;
  /** Place of the tag among that field's tags */
  index: number;
} | null {
  for (const field of TAGGED_FIELDS) {
    if (!isTagOf(field.name, tag)) continue;
    const index = tagsOf(field.name).indexOf(tag);
    if (index !== -1) return { name: field.name, key: field.key, index };
  }
  return null;
}

/** The text node holding a tag's label */
function tagText(tag: Element): Node {
  return tag.firstChild as Node;
}

/**
 * Writes labels into tags, in order, one per tag, under the given mark.
 *
 * @param tags - The tags to re-word
 * @param labels - The labels to write, in order
 * @param mark - Data attribute to stamp with each label
 */
export function writeTagLabels(
  tags: Element[],
  labels: string[],
  mark: string
): void {
  for (let i = 0; i < tags.length && i < labels.length; i++) {
    const label = labels[i];
    const text = tagText(tags[i]);
    if (text.nodeValue !== label) text.nodeValue = label;
    if (tags[i].getAttribute(mark) !== label) {
      tags[i].setAttribute(mark, label);
    }
  }
}
