/**
 * The manga block on Stash's gallery edit form.
 *
 * Stash's edit form is the only place a mark can be put on a gallery that is not
 * manga yet, so this block is the way in: it replaces the plugin's own field rows
 * with one fold holding the language, the censorship, the translation group and the
 * original-text mark, and it writes every one of them through the plugin's own
 * custom fields — never through Stash's.
 *
 * It is kept whole here rather than split: the block, the group-priority memory it
 * owns, and the option it offers are one feature; the shared language and group
 * presentation lives under features/fields/, and the native class-name reader
 * in native-field.ts.
 *
 * See manage.tsx for the CustomFieldsInput patch that renders it, and for why that
 * patch is what publishes the open form rather than this block.
 */
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { useHost } from "@/ui/use-host";
import { useDefaultOpen } from "@/ui/use-default-open";
import {
  type MangaToolsGroupOption,
  buildGroupOptions,
  formatGroupOption,
} from "@/features/fields/group";
import {
  Flag,
  enabledLanguageOptions,
  formatLanguageOption,
  languageOptionFor,
  offeredUsualLanguage,
  suggestedLanguageTitle,
} from "@/features/fields/language";
import {
  censorshipOptions,
  formatCensorshipOption,
} from "@/features/fields/censorship";
import { readNativeFieldClasses } from "./native-field";
import { fieldLabel } from "@/features/filters/filter-labels";
import { SteakIcon } from "@/features/icons/icons";
import { EDIT_ANCHOR, ensureFieldHost } from "./hosts";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  censorshipOf,
  currentGalleryId,
  isGalleryContext,
  knownTranslationGroups,
  knownTranslationGroupsByUse,
  pickLanguage,
  refreshForSuggestions,
  store,
  useGlobalVersion,
} from "@/core/store";
import { Icon, resolveSelect, solidGlyph, useIntl } from "@/native/stash";
import { MangaPanelHeader } from "./panel-header";
import type { CustomFieldsMap } from "@/core/store";
import type { MangaToolsOption } from "@/core/plugin-api";
import { settings } from "@/core/settings";
import {
  ORIGINAL_VALUE,
  anyFieldShowing,
  fieldShowing,
  groupKey,
  isRaw,
  pickField,
  setField,
  translationGroupOf,
  usualLanguagesOf,
} from "@/core/fields";
import { describe, isNoLanguage } from "@/core/languages";

/**
 * The translation group the original-text mark took away, so that a mis-click can
 * be undone by clicking the same button again.
 *
 * Held here rather than left in the gallery, which is the tempting way to do it:
 * a raw gallery carrying a group would be answering "who translated this" twice,
 * and the answer would travel — Stash's own custom-field filters would match it,
 * and so would this plugin's rule about the language a group's galleries carry.
 * The value waits until the mark comes off, and is never written anywhere.
 *
 * One shot, and only for the gallery it was taken from: un-marking puts it back
 * once, and the memory is dropped either way, so a later mark starts from nothing
 * rather than from a name somebody has already given up on. It does not survive a
 * reload, which is the price of not keeping a second copy of the name in the data.
 */
let originalGroupTaken: { galleryId: string; group: string } | null = null;

/**
 * The edit page's language field, rendered through a portal into the row
 * **right after the studio field**.
 *
 * Why an always-present field rather than replacing the existing language
 * input row: CustomFieldsInput only renders input rows for fields that already
 * exist, and a new gallery has no language row to replace. Typing the field
 * name and code by hand for every gallery would defeat the point of the
 * dropdown. The existing language row is suppressed by the CustomFieldInput
 * patch below, so there is never a duplicate.
 *
 * The structure mirrors Stash's renderField (utils/form.tsx) — see
 * readNativeFieldClasses for how the column widths are matched.
 */
export function MangaFieldBlock(props: {
  values?: CustomFieldsMap;
  onChange?: (values: CustomFieldsMap) => void;
}) {
  useGlobalVersion();

  const intl = useIntl();
  const Select = resolveSelect();
  const [open, toggleOpen] = useDefaultOpen(settings.openEditBlock);

  // The mount point is found and placed after React has committed the form:
  // CustomFieldsInput sits at the end of the edit form, so on first mount its
  // anchor has not reached the DOM during render.
  const galleryPage = isGalleryContext();
  const fieldsShowing = anyFieldShowing();
  const host = useHost(() => {
    if (!galleryPage) return null;
    return ensureFieldHost();
  }, galleryPage);

  // A manga gallery rarely has performers, so Stash's performer row steps aside
  // when the setting asks and this block is actually drawn. Hidden rather than
  // not rendered: the value stays in Stash's form. The class lives on this
  // plugin's own host node and is removed whenever that host or the block goes.
  React.useEffect(() => {
    if (!host) return;
    const hide = fieldsShowing && settings.hidePerformers;
    host.classList.toggle("hide-performers", hide);
    return () => host.classList.remove("hide-performers");
  }, [host, fieldsShowing, settings.hidePerformers]);

  // No fields drawn means no block. An empty fold whose heading opens onto nothing
  // is worse than no fold at all, and the edit page is then Stash's own — which is
  // exactly what a reader who turned all four off asked for.
  if (!galleryPage || !Select || !host || !fieldsShowing) {
    return null;
  }

  // One writer for both rows: Stash's form owns the values map, so each row
  // hands it a new map rather than writing anything itself. That is what makes
  // Save persist the language and the mark together, and Cancel discard both.
  const write = (name: string, value: string) => {
    if (props.onChange) {
      props.onChange(setField(props.values, name, value));
    }
  };

  // Writing a group is two edits in one, and they have to leave in one onChange:
  // declaring a group ends "this is the original", which is the other answer to
  // the same question. Two calls to write would each be computed from the props
  // the other has just made stale, so the map is folded once and handed over.
  const writeGroup = (value: string) => {
    let next = setField(props.values, TRANSLATION_GROUP_FIELD_NAME, value);
    if (value) next = setField(next, ORIGINAL_FIELD_NAME, "");
    if (props.onChange) props.onChange(next);
  };

  // The other answer, declared rather than picked from the menu — see
  // ORIGINAL_FIELD_NAME for why it is not a value of the group field. Toggling it
  // on clears whatever group was set, for the same reason writing a group clears
  // it: a gallery holding both has answered one question twice.
  //
  // What it takes away it holds on to, because a button that destroys a name
  // somebody typed is a button that gets destroyed by a mis-click — see
  // originalGroupTaken for why it is held outside the gallery rather than in it.
  // Whether the language in hand is the one that is not a language. Read from the
  // form's own values rather than from the stored field, which is what lets the rows
  // below react to the dropdown the moment it is used — the same way Cancel discards
  // both.
  const noLanguage = isNoLanguage(pickLanguage(props.values));

  // The raw mark, which a language that is not one implies — see isRaw.
  const isOriginal = isRaw(props.values);
  const toggleOriginal = () => {
    // Disabled below, and said again here: "no language" is the one state in which
    // this is not a question, and a control that cannot be reached is still worth
    // being unable to fire.
    if (noLanguage) return;

    const galleryId = currentGalleryId();
    let next = props.values;

    if (isOriginal) {
      // Put the name back, if this is the gallery it was taken from — and drop it
      // either way, so a mark that found nothing to take does not restore
      // something else's.
      const taken = originalGroupTaken;
      originalGroupTaken = null;
      next = setField(next, ORIGINAL_FIELD_NAME, "");
      if (taken && taken.galleryId === galleryId && taken.group) {
        next = setField(next, TRANSLATION_GROUP_FIELD_NAME, taken.group);
      }
    } else {
      const group = translationGroupOf(props.values);
      originalGroupTaken = group
        ? { galleryId: galleryId, group: group }
        : null;
      next = setField(next, ORIGINAL_FIELD_NAME, ORIGINAL_VALUE);
      next = setField(next, TRANSLATION_GROUP_FIELD_NAME, "");
    }

    if (props.onChange) props.onChange(next);
  };

  // Choosing "no language" is three edits in one, for the same reason writing a group
  // is two: a work with no language of its own was not translated either, so it is
  // declared the original and any group goes. One onChange, or the two calls would
  // each be computed from props the other has just made stale.
  const writeLanguage = (value: string) => {
    let next = setField(props.values, FIELD_NAME, value);
    if (isNoLanguage(value)) {
      next = setField(next, ORIGINAL_FIELD_NAME, ORIGINAL_VALUE);
      next = setField(next, TRANSLATION_GROUP_FIELD_NAME, "");
    }
    if (props.onChange) props.onChange(next);
  };

  // Whether this click would put a name back, which the tooltip says — the undo is
  // worth having, and worth being visible rather than a surprise.
  const restoresGroup =
    !!originalGroupTaken &&
    originalGroupTaken.galleryId === currentGalleryId() &&
    !!originalGroupTaken.group;
  const originalTitle = t(
    noLanguage
      ? "mangaTools.translationGroup.originalNoLanguage"
      : isOriginal
        ? restoresGroup
          ? "mangaTools.translationGroup.originalOffRestore"
          : "mangaTools.translationGroup.originalOff"
        : "mangaTools.translationGroup.originalOn"
  );

  const currentLanguage = describe(pickLanguage(props.values), intl.locale);
  let options: MangaToolsOption[] = enabledLanguageOptions(intl.locale);

  // Keep an unrecognised current value in the list, otherwise picking
  // something else would make it unreachable.
  if (currentLanguage && !currentLanguage.known) {
    options = [languageOptionFor(currentLanguage), ...options];
  }

  const selectedLanguage = currentLanguage
    ? languageOptionFor(currentLanguage)
    : null;

  // The language every group's galleries usually carry, in one walk of the store.
  const usualLanguages = usualLanguagesOf(store);
  const usual = usualLanguages[groupKey(translationGroupOf(props.values))];
  const offered = offeredUsualLanguage(usual, currentLanguage?.code);
  const offeredInfo = offered ? describe(offered.code, intl.locale) : null;

  const chipIcon = solidGlyph("faWandMagicSparkles", "faMagic", "faLanguage");
  const chipTitle =
    offered && offeredInfo
      ? suggestedLanguageTitle(offeredInfo.name, offered.count)
      : "";
  const suggestionButton =
    offered && offeredInfo ? (
      <button
        type="button"
        className="btn btn-secondary manga-tools-chip"
        aria-label={chipTitle}
        title={chipTitle}
        onClick={() => writeLanguage(offered.code)}
      >
        {settings.showFlags && offeredInfo.flag ? (
          <Flag flag={offeredInfo.flag} className="manga-tools-flag" />
        ) : chipIcon ? (
          <Icon icon={chipIcon} />
        ) : (
          <span>{offeredInfo.name}</span>
        )}
      </button>
    ) : null;

  // Column widths come from the native field; this is the fallback.
  const cls = readNativeFieldClasses(document.querySelector(EDIT_ANCHOR)) || {
    group: "form-group row",
    label: "form-label col-form-label col-sm-3",
    control: "col-sm-9",
  };

  const languageField = (
    // Plain div/label carrying the copied class names, rather than
    // Form.Group/Form.Label/Col: those components regenerate the width classes
    // from their own defaults, which is what broke the alignment before.
    <div className={cls.group} data-field="manga_tools_language">
      <label className={cls.label} htmlFor="manga_tools_language">
        {fieldLabel()}
      </label>
      <div
        className={
          cls.control + (suggestionButton ? " manga-tools-chip-row" : "")
        }
      >
        <Select
          className="manga-tools-select"
          classNamePrefix="react-select"
          inputId="manga_tools_language"
          isClearable
          isSearchable={false}
          placeholder={t("mangaTools.select.placeholder")}
          value={selectedLanguage}
          options={options}
          // react-select draws a vertical rule between the clear and expand
          // icons by default, and none of Stash's own dropdowns have it — its
          // Select.tsx sets components: { IndicatorSeparator: () => null } in
          // its default props, and CountrySelect and FilterSelect each strip it
          // too. Follow suit, so this field wears the same furniture as the row
          // above it and the one below.
          components={{ IndicatorSeparator: () => null }}
          // Flags are drawn with CSS and cannot live inside a plain-text label,
          // so the option has to be rendered here.
          formatOptionLabel={formatLanguageOption}
          // An empty value deletes the field, matching the native
          // onChange("", "") semantics.
          onChange={(opt: MangaToolsOption | null) => {
            writeLanguage(opt ? opt.value : "");
          }}
        />
        {suggestionButton}
      </div>
    </div>
  );

  // The censorship mark, as a two-option selector: not marked is no selection.
  const censorship = censorshipOf(props.values);
  const censorshipChoices = censorshipOptions();
  const censorshipSelected =
    censorshipChoices.find((option) => option.value === censorship) || null;

  const censorshipField = (
    <div className={cls.group} data-field="manga_tools_censorship">
      <label className={cls.label} htmlFor="manga_tools_censorship">
        {t("mangaTools.censorship.heading")}
      </label>
      <div className={cls.control}>
        <Select
          className="manga-tools-select"
          classNamePrefix="react-select"
          inputId="manga_tools_censorship"
          isClearable
          isSearchable={false}
          placeholder={t("mangaTools.censorship.unset")}
          value={censorshipSelected}
          options={censorshipChoices}
          components={{ IndicatorSeparator: () => null }}
          formatOptionLabel={formatCensorshipOption}
          onChange={(opt: { value: string } | null) => {
            write(CENSORSHIP_FIELD_NAME, opt ? opt.value : "");
          }}
        />
      </div>
    </div>
  );

  // The translation group, wearing the same Select as the two fields above it —
  // which is a costume, because react-select cannot be typed into. What makes it
  // work is that **the text in the box is the field's value**: every keystroke is
  // written to the map as it is typed, exactly as the plain text box did, and the
  // menu is then built from the value rather than from any state of react-select's.
  //
  // That is what keeps it honest. react-select is a control for choosing from a
  // list, and the usual way to make it accept new text is to keep the search text
  // in state, offer it as an extra option, and hope the reader selects it — where
  // typing and then leaving throws the text away. Here there is nothing to throw
  // away: the value is already saved, and the "create" entry is a way of saying
  // "this text, yes" rather than the only way of keeping it.
  //
  // Two of react-select's behaviours have to be worked with rather than around,
  // and both are visible in its source (Select.js, "renderPlaceholderOrValue" and
  // "setValue"):
  //
  //   - The value area draws **nothing** while the input has text in it, because
  //     the input is then assumed to be showing that text; and choosing an option
  //     hides the input (`opacity: 0`) for a single select. So `inputValue` is left
  //     to react-select: it holds what is being typed, the box shows that while
  //     typing and the chosen name as plain text afterwards, and the field ends up
  //     behaving exactly like the two above it. Controlling `inputValue` to the
  //     value instead blanks the box — text hidden and no label drawn.
  //   - `onInputChange` fires for reasons other than typing — selecting, closing
  //     the menu — and its text is then the option's label or nothing at all.
  //     Taking it would put the search text back over the value just chosen, or
  //     clear the field as the menu closed. Only "input-change" is written.
  const groupRaw = pickField(props.values, TRANSLATION_GROUP_FIELD_NAME);
  const groupName = translationGroupOf(props.values);

  // **The order the list is offered in, and the one place the setting applies.**
  // By name is what every list has always used; by use puts the groups this library
  // holds most galleries of first, so a two-book circle that happens to start early
  // in the collation is not the first thing under every menu. The bulk row and the
  // sidebar's candidates keep the name order: both are about finding a name in a
  // list, not picking one for the gallery in front of the reader.
  const known =
    settings.groupOrder === "use"
      ? knownTranslationGroupsByUse(intl.locale)
      : knownTranslationGroups(intl.locale);
  const groupOptions: MangaToolsGroupOption[] = buildGroupOptions({
    known,
    groupName,
    usualLanguages,
    currentLanguage: currentLanguage?.code || "",
    locale: intl.locale,
  });

  // The other answer to "who translated this", as a pressed-state button beside
  // the field it belongs to — always drawn, because a control that vanishes when
  // it is on is a control nobody can turn off.
  //
  // It draws a steak rather than a word: raw by default, cooked once the gallery is
  // declared the original. A picture rather than a name is the point — the fandom's
  // words for the two states are slang, and slang that only reads in one language.
  //
  // `manga-tools-chip` is the same hook the language row's button carries: it is
  // what the stylesheet stretches to the field's height. `active` is Bootstrap's
  // own pressed look, so the state needs no styling of its own beyond the shape.
  // aria-pressed is what says "toggle" to a screen reader, and the name and tooltip
  // are where the words go, since the button has none of its own.
  // The two fields the row below is built from, asked once. Raw and the
  // translation group are two answers to one question, which is why the chip that
  // declares one of them rides on the other's row rather than having a row of its
  // own — and that is only true while both are drawn. With the group turned off,
  // raw is a field like any other and gets what every other field on this form
  // has: a switch, on a row of its own.
  const showGroup = fieldShowing("translationGroup");
  const showOriginal = fieldShowing("original");

  // Whether the *group row* is disabled by the raw mark, which is a different
  // question from whether the gallery is raw: with the raw field turned off there is
  // no switch anywhere to turn it back on, and a box greyed out with no way out of
  // it is worse than one the reader can type into. The value itself is untouched
  // either way — it simply stops steering a row it no longer belongs to.
  const rawShown = showOriginal && isOriginal;

  const originalLabel = t("mangaTools.translationGroup.original");
  const originalChip = (
    <button
      type="button"
      className={
        "btn btn-secondary manga-tools-chip manga-tools-original" +
        (isOriginal ? " active" : "")
      }
      aria-pressed={isOriginal}
      aria-label={originalLabel}
      title={originalTitle}
      disabled={noLanguage}
      onClick={toggleOriginal}
    >
      <SteakIcon raw={isOriginal} />
    </button>
  );

  // Raw on its own, for the one arrangement where the chip above has no row to sit
  // on. It is the same control every other field of this plugin has on Stash's edit
  // page — a switch in the control column, with the label in the column the two
  // selects beside it use — because on its own it *is* just another boolean field,
  // and the chip was only ever there to say "this is the other answer to the
  // question the box next to it asks".
  //
  // Markup rather than react-bootstrap's Form.Check, like the rows around it: the
  // classes are Bootstrap's own switch (`form-check form-switch` + a checkbox with
  // `role="switch"`), which is exactly what Form.Check with type="switch" renders.
  const originalRow = (
    <div className={cls.group} data-field="manga_tools_original">
      <label className={cls.label} htmlFor="manga_tools_original">
        {originalLabel}
      </label>
      <div className={cls.control}>
        <div className="form-check form-switch">
          <input
            className="form-check-input"
            type="checkbox"
            role="switch"
            id="manga_tools_original"
            checked={isOriginal}
            disabled={noLanguage}
            title={originalTitle}
            onChange={toggleOriginal}
          />
        </div>
      </div>
    </div>
  );

  const groupField = (
    <div className={cls.group} data-field="manga_tools_translation_group">
      <label className={cls.label} htmlFor="manga_tools_translation_group">
        {t("mangaTools.translationGroup.heading")}
      </label>
      <div
        className={cls.control + (showOriginal ? " manga-tools-chip-row" : "")}
      >
        <Select
          className="manga-tools-select manga-tools-group-select"
          classNamePrefix="react-select"
          inputId="manga_tools_translation_group"
          isClearable
          // Disabled while the gallery is the original, because there is no group
          // to enter and a live box would invite one. This is not the same state as
          // an empty field: empty means "nobody has said", and raw means "not
          // applicable" — so the box says which one it is rather than looking
          // unfilled.
          //
          // The field keeps its shape: the control stays where it is, greyed, and
          // the button beside it is what turns this back on. Replacing the box with
          // a line of text would say the same thing and leave the row a different
          // shape from the two above it, which is the property the column widths
          // here took the most work to get right.
          isDisabled={rawShown || noLanguage}
          placeholder={t(
            noLanguage
              ? "mangaTools.translationGroup.noLanguageDetail"
              : rawShown
                ? "mangaTools.translationGroup.originalDetail"
                : "mangaTools.translationGroup.placeholder"
          )}
          value={groupRaw ? { value: groupRaw, label: groupName } : null}
          options={groupOptions}
          formatOptionLabel={formatGroupOption}
          // react-select draws a vertical rule between the clear button and the
          // arrow, and none of Stash's own dropdowns have it — its Select.tsx sets
          // this in its default props and strips it too. Follow suit, so this field
          // has the same furniture as the two above it.
          components={{ IndicatorSeparator: () => null }}
          // What is in the menu is the groups that exist *now*, and a save is the
          // moment that changes — the value just written becomes one of them, and
          // a name that was only ever used by this gallery stops being one. This
          // plugin's store is otherwise only refetched on a timer (a minute), so
          // without this the menu goes on offering to create the name the gallery
          // already carries.
          onMenuOpen={() => refreshForSuggestions()}
          onInputChange={(text: string, meta: { action?: string }) => {
            if (meta?.action !== "input-change") return;
            // A box holding only spaces means nothing, and nothing removes the
            // key rather than storing whitespace that reads as empty everywhere
            // else.
            writeGroup(text.trim() ? text : "");
          }}
          onChange={(opt: MangaToolsGroupOption | null) => {
            // A group picked from the list is written in *its* spelling, which is
            // how a name typed in another case is put right; the create entry
            // carries the text back unchanged.
            writeGroup(opt ? opt.value : "");
          }}
        />
        {showOriginal ? originalChip : null}
      </div>
    </div>
  );

  // The field row is not wrapped in the disclosure, it is *shown or not shown* by
  // it, and that is deliberate: wrapping it would put a box between the row and
  // the padded column its negative margins cancel against, which is the whole
  // reason the mount point above is `display: contents`. Folding this way costs
  // the height animation — the fold is instant — and keeps the columns lined up
  // with the native fields, which is the property that took the work.
  //
  // The header does need a row of its own, or it would sit outside the form's
  // column grid; it borrows the same column classes as the rows around it.
  return createPortal(
    <div className="manga-tools-panel">
      <div className={cls.group}>
        <div className="col-12">
          <MangaPanelHeader open={open} onToggle={toggleOpen} />
        </div>
      </div>
      {open && fieldShowing("censorship") ? censorshipField : null}
      {open && fieldShowing("language") ? languageField : null}
      {open && showGroup ? groupField : null}
      {/* Raw, as a row of its own, only where the group's row is not there to
          carry the chip. With both drawn the chip above is the whole of it, and
          with the field turned off there is nothing to draw. */}
      {open && showOriginal && !showGroup ? originalRow : null}
    </div>,
    host
  );
}
