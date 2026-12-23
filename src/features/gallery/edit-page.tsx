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
 * See manage.tsx for the CustomFieldsInput patch that renders it and passes the
 * pending-field overlay for display.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { useHost } from "@/ui/use-host";
import { useDefaultOpen } from "@/ui/use-default-open";
import { Tip } from "@/ui/tip";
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
import { forgetPendingFields } from "@/core/fields/pending-fields";
import {
  ORIGINAL_VALUE,
  OWN_FIELD_NAMES,
  anyFieldShowing,
  fieldShowing,
  groupKey,
  isRaw,
  pickField,
  setField,
  translationGroupOf,
  usualLanguagesOf,
} from "@/core/fields";
import { describe, isNoLanguage } from "@/core/fields/languages";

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
 *
 * @param props - Current custom-field values and the change handler
 * @returns The portal drawing the block into its host, or null when no fields show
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
  if (!galleryPage || !host || !fieldsShowing) {
    return null;
  }

  // Every write ends here: a manual edit is newer than any quiet write still
  // waiting to be merged into Save, so the changed fields leave the pending record.
  const commit = (next: CustomFieldsMap) => {
    const names = OWN_FIELD_NAMES.filter(
      (name) => pickField(props.values, name) !== pickField(next, name)
    );
    if (names.length) forgetPendingFields(currentGalleryId(), names);
    if (props.onChange) props.onChange(next);
  };

  // One writer for both rows: Stash's form owns the values map, so each row
  // hands it a new map rather than writing anything itself. That is what makes
  // Save persist the language and the mark together, and Cancel discard both.
  const write = (name: string, value: string) => {
    commit(setField(props.values, name, value));
  };

  // Writing a group is two edits in one, and they have to leave in one onChange:
  // declaring a group ends "this is the original", which is the other answer to
  // the same question. Two calls to write would each be computed from the props
  // the other has just made stale, so the map is folded once and handed over.
  const writeGroup = (value: string) => {
    let next = setField(props.values, TRANSLATION_GROUP_FIELD_NAME, value);
    if (value) next = setField(next, ORIGINAL_FIELD_NAME, "");
    commit(next);
  };

  // Read from the form's values so the rows react to the dropdown immediately.
  const noLanguage = isNoLanguage(pickLanguage(props.values));

  const isOriginal = isRaw(props.values);

  // Original is a declared state, not a group value; turning it on takes the
  // group away and remembers it for the next toggle as a one-shot undo.
  const toggleOriginal = () => {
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

    commit(next);
  };

  // No language also means original and clears any group, in one onChange.
  const writeLanguage = (value: string) => {
    let next = setField(props.values, FIELD_NAME, value);
    if (isNoLanguage(value)) {
      next = setField(next, ORIGINAL_FIELD_NAME, ORIGINAL_VALUE);
      next = setField(next, TRANSLATION_GROUP_FIELD_NAME, "");
    }
    commit(next);
  };

  // Whether this click would put a name back, which the tooltip says — the undo is
  // worth having, and worth being visible rather than a surprise.
  const restoresGroup =
    !!originalGroupTaken &&
    originalGroupTaken.galleryId === currentGalleryId() &&
    !!originalGroupTaken.group;
  const originalTitle = t(
    noLanguage
      ? "mangaTools.fields.original.noLanguage"
      : isOriginal
        ? restoresGroup
          ? "mangaTools.fields.original.offRestore"
          : "mangaTools.fields.original.off"
        : "mangaTools.fields.original.on"
  );

  const showGroup = fieldShowing("translationGroup");
  const showOriginal = fieldShowing("original");
  const currentLanguage = describe(pickLanguage(props.values), intl.locale);
  const languageOpen = open && fieldShowing("language");
  let options: MangaToolsOption[] = languageOpen
    ? enabledLanguageOptions(intl.locale)
    : [];

  // Keep an unrecognised current value in the list, otherwise picking
  // something else would make it unreachable.
  if (languageOpen && currentLanguage && !currentLanguage.known) {
    options = [languageOptionFor(currentLanguage), ...options];
  }

  const selectedLanguage = currentLanguage
    ? languageOptionFor(currentLanguage)
    : null;

  // The language every group's galleries usually carry, in one walk of the store.
  const usualLanguages =
    open && (fieldShowing("language") || showGroup)
      ? usualLanguagesOf(store)
      : {};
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
      <Tip label={chipTitle}>
        <button
          type="button"
          className="btn btn-secondary manga-tools-chip"
          aria-label={chipTitle}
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
      </Tip>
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
          placeholder={t("mangaTools.fields.language.placeholder")}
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
        {t("mangaTools.fields.censorship")}
      </label>
      <div className={cls.control}>
        <Select
          className="manga-tools-select"
          classNamePrefix="react-select"
          inputId="manga_tools_censorship"
          isClearable
          isSearchable={false}
          placeholder={t("mangaTools.fields.censorship.unset")}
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

  // The group box is a react-select whose typed text is the field's value: every
  // keystroke writes the map, and only `input-change` is written because the
  // select also reports selection and blur as input changes. `inputValue` stays
  // uncontrolled so the box displays typing and then the chosen name normally.
  const groupRaw = pickField(props.values, TRANSLATION_GROUP_FIELD_NAME);
  const groupName = translationGroupOf(props.values);

  // Only this field honours settings.groupOrder; bulk and sidebar keep name order.
  const groupOptions: MangaToolsGroupOption[] =
    open && showGroup
      ? buildGroupOptions({
          known:
            settings.groupOrder === "use"
              ? knownTranslationGroupsByUse(intl.locale)
              : knownTranslationGroups(intl.locale),
          groupName,
          usualLanguages,
          currentLanguage: currentLanguage?.code || "",
          locale: intl.locale,
        })
      : [];

  // Raw and group are two answers to one question, so the raw toggle sits on the
  // group row while both are shown; with the group field off it gets its own
  // switch row. The group box is disabled only while raw is visible, since a
  // hidden raw switch would leave no way out.
  const rawShown = showOriginal && isOriginal;

  const originalLabel = t("mangaTools.fields.original.raw");
  const originalChip = (
    <Tip label={originalTitle}>
      <button
        type="button"
        className={
          "btn btn-secondary manga-tools-chip manga-tools-original" +
          (isOriginal ? " active" : "")
        }
        aria-pressed={isOriginal}
        aria-label={originalLabel}
        disabled={noLanguage}
        onClick={toggleOriginal}
      >
        <SteakIcon raw={isOriginal} />
      </button>
    </Tip>
  );

  // Standalone raw switch, used when the group field is off. Raw markup matches
  // Bootstrap's form-switch markup so column alignment and styling stay native.
  const originalRow = (
    <div className={cls.group} data-field="manga_tools_original">
      <label className={cls.label} htmlFor="manga_tools_original">
        {originalLabel}
      </label>
      <div className={cls.control}>
        <div className="form-check form-switch">
          <Tip label={originalTitle}>
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="manga_tools_original"
              checked={isOriginal}
              disabled={noLanguage}
              onChange={toggleOriginal}
            />
          </Tip>
        </div>
      </div>
    </div>
  );

  const groupField = (
    <div className={cls.group} data-field="manga_tools_translation_group">
      <label className={cls.label} htmlFor="manga_tools_translation_group">
        {t("mangaTools.fields.translationGroup")}
      </label>
      <div
        className={cls.control + (showOriginal ? " manga-tools-chip-row" : "")}
      >
        <Select
          className="manga-tools-select manga-tools-group-select"
          classNamePrefix="react-select"
          inputId="manga_tools_translation_group"
          isClearable
          // Disabled for raw or no-language, with the box kept in place so the
          // row shape matches the two selects above.
          isDisabled={rawShown || noLanguage}
          placeholder={t(
            noLanguage
              ? "mangaTools.fields.translationGroup.noLanguageDetail"
              : rawShown
                ? "mangaTools.fields.original.detail"
                : "mangaTools.fields.translationGroup.placeholder"
          )}
          value={groupRaw ? { value: groupRaw, label: groupName } : null}
          options={groupOptions}
          formatOptionLabel={formatGroupOption}
          components={{ IndicatorSeparator: () => null }}
          // Refresh suggestions when the menu opens so names from the latest save
          // are included without waiting for the next navigation.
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

  // Rows are shown/hidden rather than wrapped in a Collapse box, keeping the
  // mount point at `display: contents` so columns align with native fields.
  // The header gets its own grid row to stay inside the form's columns.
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
