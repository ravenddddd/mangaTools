/**
 * The bulk edit dialog's manga rows.
 *
 * Mounted beside the dialog's rating row by a patch, they aggregate the
 * selected galleries' values and merge pending choices into the dialog's own
 * mutation through installBulkLink when Apply is pressed.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { useHost } from "@/ui/use-host";
import { Tip } from "@/ui/tip";
import {
  censorshipOptions,
  formatCensorshipOption,
} from "@/features/fields/censorship";
import {
  type MangaToolsGroupOption,
  buildGroupOptions,
  formatGroupOption,
} from "@/features/fields/group";
import {
  enabledLanguageOptions,
  formatLanguageOption,
  languageOptionFor,
  offeredUsualLanguage,
  suggestedLanguageTitle,
} from "@/features/fields/language";
import { readNativeFieldClasses } from "./native-field";
import { fieldLabel } from "@/features/filters/filter-labels";
import { SteakIcon } from "@/features/icons/icons";
import {
  isGalleryContext,
  knownTranslationGroups,
  store,
  useGlobalVersion,
} from "@/core/store";
import {
  BULK_ANCHOR,
  bulkAnchor,
  bulkDialogUp,
  ensureBulkFieldHost,
} from "./hosts";
import { noteOnce } from "@/core/patches";
import {
  installBulkLink,
  selectedCensorshipAggregate,
  selectedGroupAggregate,
  selectedLanguageAggregate,
  selectedMangaAggregate,
  selectedOriginalAggregate,
} from "./bulk-link";
export { captureSelection } from "./bulk-link";
import {
  bulkFieldsActive,
  bulkRevision,
  bulkState,
  notifyBulk,
  resetBulkPending,
  subscribeBulk,
} from "./bulk-state";
import { Icon, resolveSelect, solidGlyph, useIntl } from "@/native/stash";
import { settings } from "@/core/settings";
import { fieldShowing, groupKey, usualLanguagesOf } from "@/core/fields";
import { describe, isNoLanguage } from "@/core/fields/languages";
import { censorshipLabel } from "@/features/fields/censorship";
import type { MangaToolsOption } from "@/core/plugin-api";

/** The "remove" option's value, identified by its marker so free text cannot impersonate it. */
const BULK_REMOVE_VALUE = "__manga_tools_remove__";

type BulkOption = MangaToolsOption & { remove?: true };
type BulkGroupOption = MangaToolsGroupOption & { remove?: true };

const isRemoveOption = (option: { remove?: boolean } | null): boolean =>
  option?.remove === true;

/**
 * The bulk edit dialog's manga rows, rendered through a portal into a mount
 * point inserted between Stash's "studio" and "performers" rows.
 *
 * The mark row, then each enabled field row gated on it. The mark is a tri-state
 * checkbox like Stash's organized field: all, none, or mixed. Fields are offered
 * only while the selection is kept or made manga (the mark is what makes a gallery
 * this plugin's at all). Unchecking shows a warning, and Apply removes the mark.
 *
 * The values are deliberately **not** applied as they are picked: they are
 * merged into the dialog's own bulk update when Apply is pressed, so Cancel
 * discards them exactly like every other field in that dialog.
 *
 * @returns The portalled rows, or null when there is no gallery context or host
 */
export function BulkFieldsRow() {
  useGlobalVersion();
  React.useSyncExternalStore(subscribeBulk, bulkRevision, bulkRevision);

  const applying = bulkState.applying;
  const edit = (change: () => void) => {
    if (applying) return;
    change();
    notifyBulk();
  };
  const intl = useIntl();
  const Select = resolveSelect();

  const galleryPage = isGalleryContext();
  const host = useHost(() => {
    if (!galleryPage) return null;

    installBulkLink();

    const current = ensureBulkFieldHost();
    if (!current && bulkDialogUp()) {
      // Report only after commit and only with a dialog present, since the
      // studio row does not exist on the first render and most RatingSystem
      // pages have no bulk dialog.
      noteOnce(
        "bulk-no-host",
        "the bulk edit dialog's mount point could not be placed — " +
          BULK_ANCHOR +
          " was not found inside the dialog's own form."
      );
    }

    return current;
  }, galleryPage);

  // Losing the row means the dialog closed, so the pending values are no longer
  // wanted. Checked against the DOM rather than unconditionally, so an
  // unrelated re-render cannot throw them away while the dialog is open.
  React.useEffect(
    () => () => {
      if (!bulkAnchor()) resetBulkPending();
    },
    []
  );

  // Silent guard: non-gallery routes are ordinary, and a missing host is
  // reported once from the committed host effect above.
  if (!galleryPage || !host) {
    return null;
  }

  const cls = readNativeFieldClasses(bulkAnchor()) || {
    group: "row",
    label: "col-form-label col-3",
    control: "col-9",
  };

  // The mark, and the third state its checkbox has to express. `tri` is the
  // checkbox's state as a boolean *or* the indeterminate it shows for a mixed
  // selection — which is why it is not just `bulkManga !== "unmark"`.
  const aggregate = selectedMangaAggregate();
  const tri = bulkFieldsActive(aggregate)
    ? true
    : bulkState.manga === "unmark" || aggregate === "none"
      ? false
      : undefined;
  const showGroup = fieldShowing("translationGroup");

  // React has no `indeterminate` prop, so it is set on the DOM node directly —
  // the same thing Stash's IndeterminateCheckbox does with its ref.
  const setIndeterminate = (el: HTMLInputElement | null) => {
    if (el) el.indeterminate = tri === undefined;
  };

  // The cycle depends on what the selection already is, so the "no change" rest
  // state is one click away in every case: all↔unmark, none↔mark, and for a
  // mix, keep→mark→unmark→keep. Marking first matches a checkbox the reader
  // has to confirm before it will ever remove a mark.
  const cycleManga = () => {
    edit(() => {
      if (aggregate === "all") {
        bulkState.manga = bulkState.manga === "unmark" ? null : "unmark";
      } else if (aggregate === "none") {
        bulkState.manga = bulkState.manga === "mark" ? null : "mark";
      } else {
        bulkState.manga =
          bulkState.manga === null
            ? "mark"
            : bulkState.manga === "mark"
              ? "unmark"
              : null;
      }
    });
  };

  // The mark is native organized-style markup — a form-group wrapping a
  // form-check, checkbox then label, no grid columns — so it sits in the dialog
  // exactly like Stash's "organized" field rather than in the label/control
  // column split the selects below use.
  const mangaRow = (
    <div className="form-group" data-field="manga_tools_manga">
      <div className="form-check">
        <input
          type="checkbox"
          className="form-check-input"
          id="manga_tools_manga"
          ref={setIndeterminate}
          checked={tri === true}
          disabled={applying}
          onChange={cycleManga}
        />
        <label className="form-check-label" htmlFor="manga_tools_manga">
          {t("mangaTools.fields.manga.isManga")}
        </label>
      </div>
    </div>
  );

  // The one option both selects share, and the way each draws it. It is a real
  // option rather than the clear button, because clearing already means "leave
  // this field alone" — the two must both be reachable, and they are opposites.
  const removeOption: BulkOption = {
    value: BULK_REMOVE_VALUE,
    label: t("native.actions.remove"),
    flag: null,
    remove: true,
  };
  const banIcon = solidGlyph("faBan");
  const removeLabel = (
    <span className="manga-tools-option">
      {banIcon ? <Icon icon={banIcon} /> : null}
      {removeOption.label}
    </span>
  );
  const formatLanguageWithRemove = (opt: BulkOption) =>
    isRemoveOption(opt) ? removeLabel : formatLanguageOption(opt);
  const formatCensorshipWithRemove = (opt: BulkOption) =>
    isRemoveOption(opt) ? removeLabel : formatCensorshipOption(opt);

  let options: MangaToolsOption[] = enabledLanguageOptions(intl.locale);

  // Show exactly what is about to happen: what the user picked, otherwise the
  // selection's shared language. A mixed selection shows the placeholder — the
  // same way the studio field behaves — and the remove option is its own state
  // rather than an empty box, because an empty box means "leave alone".
  const langShown =
    bulkState.language?.kind === "set"
      ? bulkState.language.value
      : bulkState.language?.kind === "remove"
        ? BULK_REMOVE_VALUE
        : selectedLanguageAggregate() || "";
  const noLanguage = isNoLanguage(langShown);

  const currentLanguage =
    langShown && langShown !== BULK_REMOVE_VALUE
      ? describe(langShown, intl.locale)
      : null;

  // A code that is not in the enabled list still has to be shown while it is
  // sitting in the row, or the selection would look like it was ignored.
  if (
    currentLanguage &&
    !options.some((option) => option.value === currentLanguage.code)
  ) {
    options = [languageOptionFor(currentLanguage), ...options];
  }

  const selectedLanguage =
    langShown === BULK_REMOVE_VALUE
      ? removeOption
      : currentLanguage
        ? languageOptionFor(currentLanguage)
        : null;

  // The group this dialog is about to write — the pending one if there is one, the
  // selection's if they agree, otherwise none. It is what the suggestion below is
  // read from, and why the suggestion follows what you picked rather than what the
  // galleries still say.
  const groupPendingRemove = !noLanguage && bulkState.group?.kind === "remove";
  const groupValue =
    noLanguage || groupPendingRemove
      ? ""
      : bulkState.group?.kind === "set"
        ? bulkState.group.value
        : selectedGroupAggregate() || "";

  const usualLanguages =
    tri === true && (fieldShowing("language") || showGroup)
      ? usualLanguagesOf(store)
      : {};
  const usualForGroup = usualLanguages[groupKey(groupValue)];
  const offered = offeredUsualLanguage(usualForGroup, currentLanguage?.code);
  const offeredInfo = offered ? describe(offered.code, intl.locale) : null;

  const wandIcon = solidGlyph("faWandMagicSparkles", "faMagic", "faLanguage");
  const suggestionTitle =
    offered && offeredInfo
      ? suggestedLanguageTitle(offeredInfo.name, offered.count)
      : "";
  const suggestionButton =
    offered && offeredInfo ? (
      <Tip label={suggestionTitle}>
        <button
          type="button"
          className="btn btn-secondary manga-tools-chip"
          aria-label={offeredInfo.name}
          disabled={applying}
          onClick={() =>
            edit(() => {
              bulkState.language = { kind: "set", value: offered.code };
            })
          }
        >
          {wandIcon ? <Icon icon={wandIcon} /> : null}
        </button>
      </Tip>
    ) : null;

  const languageRow = (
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
          isDisabled={applying}
          isSearchable={false}
          // The dialog is a scrolling modal, so the menu has to escape it.
          menuPortalTarget={document.body}
          placeholder={t("mangaTools.fields.language.placeholder")}
          value={selectedLanguage}
          options={[...options, removeOption]}
          formatOptionLabel={formatLanguageWithRemove}
          components={{ IndicatorSeparator: () => null }}
          // Clearing means "leave the language alone", exactly as clearing the
          // studio field means "leave the studio alone" — neither sends a value.
          onChange={(opt: BulkOption | null) =>
            edit(() => {
              if (!opt) {
                bulkState.language = null;
              } else if (isRemoveOption(opt)) {
                bulkState.language = { kind: "remove" };
              } else {
                bulkState.language = { kind: "set", value: opt.value };
              }
            })
          }
        />
        {suggestionButton}
      </div>
    </div>
  );

  const censorshipChoices = censorshipOptions();

  const censorshipShown =
    bulkState.censorship?.kind === "set"
      ? bulkState.censorship.value
      : bulkState.censorship?.kind === "remove"
        ? BULK_REMOVE_VALUE
        : selectedCensorshipAggregate() || "";

  const censorshipSelected =
    censorshipShown === BULK_REMOVE_VALUE
      ? removeOption
      : censorshipShown
        ? {
            value: censorshipShown,
            label: censorshipLabel(censorshipShown),
          }
        : null;

  const censorshipRow = (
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
          isDisabled={applying}
          isSearchable={false}
          menuPortalTarget={document.body}
          placeholder={t("mangaTools.fields.censorship.unset")}
          value={censorshipSelected}
          options={[...censorshipChoices, removeOption]}
          formatOptionLabel={formatCensorshipWithRemove}
          components={{ IndicatorSeparator: () => null }}
          onChange={(opt: BulkOption | null) =>
            edit(() => {
              if (!opt) {
                bulkState.censorship = null;
              } else if (isRemoveOption(opt)) {
                bulkState.censorship = { kind: "remove" };
              } else {
                bulkState.censorship = { kind: "set", value: opt.value };
              }
            })
          }
        />
      </div>
    </div>
  );

  // The same pair the edit page draws, in the same shape: a select, and the steak
  // beside it. What differs is that a selection can hold more than one answer, so
  // each of the two has a third state the edit page's field never has.
  //
  // `showOriginal` is asked here as the edit page asks it, because it decides two
  // things in both places: whether the chip is drawn at all, and whether the row
  // is a chip row (a select sharing its column with a button) or a plain one.
  const showOriginal = fieldShowing("original");

  const updateGroup = (next: typeof bulkState.group) => {
    edit(() => {
      bulkState.group = next;
      if (next?.kind === "set") bulkState.original = "notRaw";
    });
  };

  // Raw is the reason there is no group to enter, so the box says which of the two
  // emptinesses this is — the edit page's `rawShown`, asked of what this dialog is
  // about to write rather than of one gallery's value.
  const originalAggregate = selectedOriginalAggregate();
  const rawState: "raw" | "notRaw" | "mixed" = noLanguage
    ? "raw"
    : bulkState.original === "raw"
      ? "raw"
      : bulkState.original === "notRaw"
        ? "notRaw"
        : originalAggregate === "all"
          ? "raw"
          : originalAggregate === "none"
            ? "notRaw"
            : "mixed";
  const rawShown = showOriginal && rawState === "raw";

  // Whether pressing again would put a group back — which the tooltip says, and it
  // is a question about *what would come back* rather than about whether raw took
  // something: a selection with no group of its own has nothing to restore, and
  // saying it would be a promise the click does not keep.
  const restoresGroup =
    !!bulkState.groupBeforeRaw &&
    (bulkState.groupBeforeRaw.pending
      ? bulkState.groupBeforeRaw.pending.kind === "set"
      : !!selectedGroupAggregate());

  // Cycle keyed on the selection's aggregate so every press changes what is
  // drawn: all toggles raw/not-raw, none toggles the other way, mixed walks
  // keep -> raw -> not-raw -> keep. Raw removes and remembers the group.
  const cycleOriginal = () => {
    // Disabled above, and said again here: with no language there is nothing that
    // could have been translated, so this is not a question the reader may answer.
    if (noLanguage) return;

    const next: "raw" | "notRaw" | null =
      originalAggregate === "all"
        ? bulkState.original === "notRaw"
          ? null
          : "notRaw"
        : originalAggregate === "none"
          ? bulkState.original === "raw"
            ? null
            : "raw"
          : bulkState.original === null
            ? "raw"
            : bulkState.original === "raw"
              ? "notRaw"
              : null;

    edit(() => {
      if (next === "raw") {
        bulkState.groupBeforeRaw = { pending: bulkState.group };
        bulkState.group = { kind: "remove" };
      } else if (bulkState.groupBeforeRaw) {
        // Whatever raw took comes back exactly as it was — which for a selection with
        // no group of its own is "nothing pending", not a name this dialog would have
        // had to invent.
        bulkState.group = bulkState.groupBeforeRaw.pending;
        bulkState.groupBeforeRaw = null;
      }

      if (next === null && bulkState.group?.kind === "set") {
        // A pending group requires clearing raw, so the chip cannot cancel that
        // removal while the group is still waiting to be written.
        bulkState.original = "notRaw";
        return;
      }

      bulkState.original = next;
    });
  };

  // **Name order, always.** The edit form's list can be ordered by use
  // (`settings.groupOrder`); this one is not, because a bulk row is about finding the name
  // you mean across a selection, and an order that moves with the library would make
  // the list different every time it is opened. The language grouping below still
  // puts the selection's agreed language first.
  const agreedLanguage = langShown === BULK_REMOVE_VALUE ? "" : langShown;
  const groupOptions: BulkGroupOption[] =
    tri === true && showGroup
      ? buildGroupOptions({
          known: knownTranslationGroups(intl.locale),
          groupName: groupValue,
          usualLanguages,
          currentLanguage: agreedLanguage,
          locale: intl.locale,
        })
      : [];

  // The remove entry is this plugin's four-valued answer rather than the clear
  // button: clearing means "leave the group alone", and taking it off a gallery is
  // a different thing that has to be reachable — the two are opposites, exactly as
  // in the two rows above.
  const groupRemoveOption: BulkGroupOption = {
    value: BULK_REMOVE_VALUE,
    label: t("native.actions.remove"),
    remove: true,
  };
  // The remove entry is drawn by this row, everything else by the edit page's own
  // formatter — `meta` is passed straight through, because which context a label is
  // being drawn in (the menu, or the box holding the chosen value) is what decides
  // whether the hint is there, and react-select is what knows it.
  const formatGroupWithRemove = (
    opt: BulkGroupOption,
    meta?: { context?: string }
  ) => (isRemoveOption(opt) ? removeLabel : formatGroupOption(opt, meta));

  const steakIcon = <SteakIcon raw={rawState === "raw"} />;
  const originalTitle = t(
    noLanguage
      ? "mangaTools.fields.original.noLanguage"
      : rawState === "raw"
        ? restoresGroup
          ? "mangaTools.fields.original.offRestore"
          : "mangaTools.fields.original.off"
        : rawState === "mixed"
          ? "mangaTools.fields.original.mixed"
          : "mangaTools.fields.original.on"
  );
  const originalDisabled =
    noLanguage || applying || bulkState.group?.kind === "set";
  const originalChip = (
    <Tip label={originalTitle}>
      <button
        type="button"
        className={
          "btn btn-secondary manga-tools-chip manga-tools-original" +
          (rawState === "raw" ? " active" : "") +
          (rawState === "mixed" ? " mixed" : "")
        }
        // A button's third state has a name in ARIA, and `mixed` is it — the same
        // thing the mark's checkbox says with `indeterminate`.
        aria-pressed={
          noLanguage
            ? true
            : rawState === "mixed"
              ? "mixed"
              : rawState === "raw"
        }
        aria-label={t("mangaTools.fields.original.raw")}
        disabled={originalDisabled}
        onClick={cycleOriginal}
      >
        {steakIcon}
      </button>
    </Tip>
  );

  const groupRow = (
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
          isDisabled={rawShown || noLanguage || applying}
          menuPortalTarget={document.body}
          placeholder={t(
            noLanguage
              ? "mangaTools.fields.translationGroup.noLanguageDetail"
              : rawShown
                ? "mangaTools.fields.original.detail"
                : "mangaTools.fields.translationGroup.placeholder"
          )}
          value={
            groupPendingRemove
              ? groupRemoveOption
              : groupValue
                ? { value: groupValue, label: groupValue }
                : null
          }
          options={[...groupOptions, groupRemoveOption]}
          formatOptionLabel={formatGroupWithRemove}
          components={{ IndicatorSeparator: () => null }}
          onInputChange={(text: string, meta: { action?: string }) => {
            if (meta?.action !== "input-change") return;
            const typed = text.trim();
            updateGroup(typed ? { kind: "set", value: text } : null);
          }}
          onChange={(opt: BulkGroupOption | null) => {
            if (!opt) {
              updateGroup(null);
            } else if (isRemoveOption(opt)) {
              // **Only the group.** The chip beside this box is how raw is said, and
              // taking a group off a gallery says nothing about whether it is one.
              updateGroup({ kind: "remove" });
            } else {
              // A group picked is a gallery that was translated, which is the edit
              // page's rule: choosing a name is the other answer to "is this raw".
              updateGroup({ kind: "set", value: opt.value });
            }
          }}
        />
        {showOriginal ? originalChip : null}
      </div>
    </div>
  );

  const setOriginalIndeterminate = (el: HTMLInputElement | null) => {
    if (el) el.indeterminate = rawState === "mixed";
  };
  const originalRow = (
    <div className={cls.group} data-field="manga_tools_original">
      <label className={cls.label} htmlFor="manga_tools_original">
        {t("mangaTools.fields.original.raw")}
      </label>
      <div className={cls.control}>
        <div className="form-check form-switch">
          <Tip label={originalTitle}>
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="manga_tools_original"
              ref={setOriginalIndeterminate}
              checked={rawState === "raw"}
              disabled={noLanguage || applying}
              onChange={cycleOriginal}
            />
          </Tip>
        </div>
      </div>
    </div>
  );

  // The gate in order: a warning while the reader is unmarking, the mark itself,
  // and only then the fields it guards — each of which is drawn only while its
  // own switch says so, and none of which takes another down with it. The mark
  // is not one of the four fields and is never gated on them: it is what makes a
  // gallery this plugin's at all, and a dialog that could not set it would leave
  // every gallery unmarked.
  return createPortal(
    <>
      {tri === false && aggregate !== "none" ? (
        <div className="alert alert-warning" role="alert">
          {/* What an unmark will actually do, which is a question the settings
              answer — and the two answers are far enough apart to need two
              sentences rather than one that hedges. */}
          {t(
            settings.deleteOnUnmark
              ? "mangaTools.fields.manga.bulk.unmarkWarning"
              : "mangaTools.fields.manga.bulk.unmarkWarningKeep"
          )}
        </div>
      ) : null}
      {mangaRow}
      {tri === true && fieldShowing("language") ? languageRow : null}
      {tri === true && fieldShowing("censorship") ? censorshipRow : null}
      {tri === true && showGroup ? groupRow : null}
      {tri === true && showOriginal && !showGroup ? originalRow : null}
    </>,
    host
  );
}
