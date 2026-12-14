/**
 * The bulk edit dialog's manga rows.
 *
 * Another plugin cannot add a field to Stash's bulk dialog, so these rows are
 * *its* rows: they are drawn by a patch that mounts them beside the dialog's own
 * rating row, they read their values from the selected galleries rather than from
 * the dialog, and their values reach the mutation through installBulkLink, which
 * rewrites the dialog's own update as it goes past. Nothing about the dialog's
 * behaviour is changed from outside that.
 *
 * What the rows are about, and the reason the whole module exists: a bulk edit
 * that sets a language on forty galleries is worth having, and Stash's dialog has
 * nowhere to put it. Everything here is about answering one question honestly —
 * what do the selected galleries *currently* carry — because a control cannot show
 * one value for a selection that holds three. Those are the `selected*Aggregate`
 * functions, and the pending state beside them, which is what the user has chosen
 * so far and nothing to do with any gallery.
 *
 * The translation group and the original-text mark are the two that are not plain
 * selectors: choosing the mark takes the group away (see bulkGroupBeforeRaw), and
 * a group can be typed rather than picked. Both behave the way the edit page's
 * field does, which is the point.
 */
import { t } from "@/i18n";
import { formatCensorshipOption } from "@/features/fields/censorship";
import {
  formatGroupOption,
  formatLanguageOption,
  readNativeFieldClasses,
  resolveSelect,
} from "@/features/fields/fields-ui";
import { fieldLabel } from "@/features/filters/filter-model";
import { SteakIcon } from "@/features/icons/icons";
import {
  emit,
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
import { requirePluginApi } from "@/core/plugin-api";
import {
  installBulkLink,
  selectedCensorshipAggregate,
  selectedGroupAggregate,
  selectedLanguageAggregate,
  selectedMangaAggregate,
  selectedOriginalAggregate,
} from "./bulk-link";
export { captureSelection } from "./bulk-link";
import { bulk } from "./bulk-state";
import { useIntl } from "@/native/stash";
import type { MangaToolsGroupOption } from "@/features/fields/fields-ui";
import { settings } from "@/core/settings";
import {
  fieldShowing,
  groupKey,
  sameTranslationGroup,
  usualLanguagesOf,
} from "@/core/fields";
import { describe, isNoLanguage, languageOptions } from "@/core/languages";
import { censorshipLabel } from "@/features/fields/censorship";
import type { MangaToolsOption } from "@/core/plugin-api";

const PluginApi = requirePluginApi();

// Must stay: the classic JSX transform compiles every element to
// React.createElement, which resolves to this binding.
const React = PluginApi.React;

/** The "remove" option's value — cannot collide with a language code or a censorship value */
const BULK_REMOVE_VALUE = "__manga_tools_remove__";

/**
 * The bulk edit dialog's manga rows, rendered through a portal into a mount
 * point inserted between Stash's "studio" and "performers" rows.
 *
 * Three rows, gated by the first. The mark is a tri-state checkbox — the same
 * shape Stash's own "organized" field takes — because a selection can be all,
 * none, or a mix, and a checkbox is the one control that says all three. The
 * language and censorship selects are only drawn while the selection is being
 * kept or made manga: the mark is what makes a gallery this plugin's at all, so
 * offering those fields over a selection that is not manga would be writing
 * values onto galleries that would then not display them. Unchecking a mark
 * that exists shows a warning instead, and Apply is what actually removes it.
 *
 * The values are deliberately **not** applied as they are picked: they are
 * merged into the dialog's own bulk update when Apply is pressed, so Cancel
 * discards them exactly like every other field in that dialog.
 */
export function BulkFieldsRow() {
  useGlobalVersion();

  const intl = useIntl();
  const Select = resolveSelect();
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;

  const host = isGalleryContext() ? ensureBulkFieldHost() : null;
  const bump = React.useState(0)[1];

  // Same first-render problem as LanguageRow: the dialog mounts this component
  // from its rating row, which renders **before** the studio row it has to
  // anchor on has been committed to the DOM. The effect runs after the commit,
  // and one extra render is all it takes.
  // As in LanguageRow: before paint, so this pass adds no step of its own.
  React.useLayoutEffect(() => {
    if (!isGalleryContext()) return;

    installBulkLink();

    if (ensureBulkFieldHost() !== host) {
      bump((v) => v + 1);
    } else if (!host && bulkDialogUp()) {
      // **After the commit, and only when there is a dialog to place rows in.**
      // Both readings have settled by now: the dialog's rows are in the DOM, and
      // the anchor has either been found or has not. A mount point that cannot be
      // placed at this point, with the dialog up, is the failure this line exists
      // for — the one where the dialog is on screen, the rows are not, and nothing
      // else on the console says why. Two things would make it cry wolf instead:
      // asking during the render (the studio row is not committed yet on the first
      // one — the same reason this effect exists at all), and asking without the
      // dialog being up (`BulkFieldsRow` renders wherever a RatingSystem does, and
      // most of those pages have no bulk dialog and are not broken).
      noteOnce(
        "bulk-no-host",
        "the bulk edit dialog's mount point could not be placed — " +
          BULK_ANCHOR +
          " was not found inside the dialog's own form."
      );
    }
  });

  // Losing the row means the dialog closed, so the pending values are no longer
  // wanted. Checked against the DOM rather than unconditionally, so an
  // unrelated re-render cannot throw them away while the dialog is open.
  React.useEffect(
    () => () => {
      if (!bulkAnchor()) {
        bulk.language = null;
        bulk.censorship = null;
        bulk.group = null;
        bulk.original = null;
        bulk.groupBeforeRaw = null;
        bulk.manga = null;
      }
    },
    []
  );

  // Drawing nothing is silent, and **nothing is said from here**. Both of the ways
  // this render can come up empty have a better place to be reported from:
  //
  //   - "not a gallery route" is the ordinary case, not a failure. The rating row
  //     this component is mounted from belongs to *a* bulk dialog, and galleries,
  //     images, scenes and groups all draw that same row — images and scenes down
  //     to `scene_code` and `photographer`. So `/images` with its dialog open looks
  //     exactly like a gallery page whose route the plugin got wrong, and a line
  //     here would cry wolf on every one of them.
  //   - "the mount point could not be placed" is only answerable *after* the commit:
  //     the dialog's studio row is not in the DOM yet on this first render, by
  //     design (see the layout effect above). Reported from here it would fire once
  //     on every dialog that opens perfectly well. It is reported from the effect,
  //     which is the first moment the question has a true answer — and where the
  //     bug it exists for would still be caught, because a mount point that cannot
  //     be placed cannot be placed then either.
  //
  // So this guard is quiet, and the two lines that were here are gone: one cried
  // wolf, one was said twice (resolveSelect already names a missing react-select).
  if (!isGalleryContext() || !Select || !host) {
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
  const tri =
    bulk.manga === "mark"
      ? true
      : bulk.manga === "unmark"
        ? false
        : aggregate === "all"
          ? true
          : aggregate === "none"
            ? false
            : undefined;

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
    if (aggregate === "all") {
      bulk.manga = bulk.manga === "unmark" ? null : "unmark";
    } else if (aggregate === "none") {
      bulk.manga = bulk.manga === "mark" ? null : "mark";
    } else {
      bulk.manga =
        bulk.manga === null ? "mark" : bulk.manga === "mark" ? "unmark" : null;
    }
    emit();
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
          onChange={cycleManga}
        />
        <label className="form-check-label" htmlFor="manga_tools_manga">
          {t("mangaTools.manga.isManga")}
        </label>
      </div>
    </div>
  );

  // The one option both selects share, and the way each draws it. It is a real
  // option rather than the clear button, because clearing already means "leave
  // this field alone" — the two must both be reachable, and they are opposites.
  const removeOption: MangaToolsOption = {
    value: BULK_REMOVE_VALUE,
    label: t("mangaTools.bulk.remove"),
    flag: null,
  };
  const banIcon = Solid.faBan || null;
  const removeLabel = (
    <span className="manga-tools-option">
      {banIcon ? <Icon icon={banIcon} /> : null}
      {removeOption.label}
    </span>
  );
  const formatLanguageWithRemove = (opt: MangaToolsOption) =>
    opt.value === BULK_REMOVE_VALUE ? removeLabel : formatLanguageOption(opt);
  const formatCensorshipWithRemove = (opt: { value: string; label: string }) =>
    opt.value === BULK_REMOVE_VALUE ? removeLabel : formatCensorshipOption(opt);

  let options: MangaToolsOption[] = languageOptions(intl.locale).filter(
    (o) => !settings.enabledLanguages || settings.enabledLanguages.has(o.value)
  );

  // Show exactly what is about to happen: what the user picked, otherwise the
  // selection's shared language. A mixed selection shows the placeholder — the
  // same way the studio field behaves — and the remove option is its own state
  // rather than an empty box, because an empty box means "leave alone".
  const langShown =
    bulk.language?.kind === "set"
      ? bulk.language.value
      : bulk.language?.kind === "remove"
        ? BULK_REMOVE_VALUE
        : selectedLanguageAggregate() || "";

  const current =
    langShown && langShown !== BULK_REMOVE_VALUE
      ? describe(langShown, intl.locale)
      : null;

  // A code that is not in the enabled list still has to be shown while it is
  // sitting in the row, or the selection would look like it was ignored.
  const currentCode = current ? current.code : "";
  if (current && !options.some((o) => o.value === currentCode)) {
    options = [
      { value: current.code, label: current.name, flag: current.flag },
      ...options,
    ];
  }

  const selected =
    langShown === BULK_REMOVE_VALUE
      ? removeOption
      : current
        ? { value: current.code, label: current.name, flag: current.flag }
        : null;

  // The group this dialog is about to write — the pending one if there is one, the
  // selection's if they agree, otherwise none. It is what the suggestion below is
  // read from, and why the suggestion follows what you picked rather than what the
  // galleries still say.
  const groupNow =
    bulk.group?.kind === "set"
      ? bulk.group.value
      : bulk.group?.kind === "remove"
        ? ""
        : selectedGroupAggregate() || "";

  // The language that group's galleries usually carry, offered the way the edit
  // page offers it: only when it is a language this field's own menu can show, and
  // only when it is not already what the row says. Same three conditions as there,
  // for the same three reasons — see the edit page's `offered`.
  const usualForGroup = usualLanguagesOf(store)[groupKey(groupNow)];
  const offered =
    usualForGroup &&
    (!settings.enabledLanguages ||
      settings.enabledLanguages.has(usualForGroup.code)) &&
    (!current || current.code !== usualForGroup.code)
      ? usualForGroup
      : null;
  const offeredInfo = offered ? describe(offered.code, intl.locale) : null;

  // The wand the edit page draws beside its group field, doing the same thing here:
  // this is a suggestion, and the glyph says so rather than naming a language the
  // field beside it already names. The chain of spellings is the same one — `Icon`
  // throws inside a render on an undefined icon, and an empty button is the one
  // outcome a missing glyph may not have.
  const wandIcon =
    Solid.faWandMagicSparkles || Solid.faMagic || Solid.faLanguage || null;
  const languageChip =
    offered && offeredInfo ? (
      <button
        type="button"
        className="btn btn-secondary manga-tools-chip"
        aria-label={offeredInfo.name}
        title={
          t("mangaTools.translationGroup.fill") +
          " " +
          offeredInfo.name +
          " — " +
          t("mangaTools.translationGroup.suggestedLanguage") +
          " (" +
          offered.count +
          ")"
        }
        onClick={() => {
          bulk.language = { kind: "set", value: offered.code };
          emit();
        }}
      >
        {wandIcon ? <Icon icon={wandIcon} /> : null}
      </button>
    ) : null;

  const languageRow = (
    <div className={cls.group} data-field="manga_tools_language">
      <label className={cls.label} htmlFor="manga_tools_language">
        {fieldLabel()}
      </label>
      <div
        className={cls.control + (languageChip ? " manga-tools-chip-row" : "")}
      >
        <Select
          className="manga-tools-select"
          classNamePrefix="react-select"
          inputId="manga_tools_language"
          isClearable
          isSearchable={false}
          // The dialog is a scrolling modal, so the menu has to escape it.
          menuPortalTarget={document.body}
          placeholder={t("mangaTools.select.placeholder")}
          value={selected}
          options={[...options, removeOption]}
          formatOptionLabel={formatLanguageWithRemove}
          components={{ IndicatorSeparator: () => null }}
          // Clearing means "leave the language alone", exactly as clearing the
          // studio field means "leave the studio alone" — neither sends a value.
          onChange={(opt: MangaToolsOption | null) => {
            if (!opt) {
              bulk.language = null;
            } else if (opt.value === BULK_REMOVE_VALUE) {
              bulk.language = { kind: "remove" };
            } else {
              bulk.language = { kind: "set", value: opt.value };
            }
            emit();
          }}
        />
        {languageChip}
      </div>
    </div>
  );

  const censorshipOptions = [
    { value: "censored", label: t("mangaTools.censorship.censored") },
    {
      value: "uncensored",
      label: t("mangaTools.censorship.uncensored"),
    },
  ];

  const censoredShown =
    bulk.censorship?.kind === "set"
      ? bulk.censorship.value
      : bulk.censorship?.kind === "remove"
        ? BULK_REMOVE_VALUE
        : selectedCensorshipAggregate() || "";

  const censoredSelected =
    censoredShown === BULK_REMOVE_VALUE
      ? removeOption
      : censoredShown
        ? {
            value: censoredShown,
            label: censorshipLabel(censoredShown),
          }
        : null;

  const censorshipRow = (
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
          menuPortalTarget={document.body}
          placeholder={t("mangaTools.censorship.unset")}
          value={censoredSelected}
          options={[...censorshipOptions, removeOption]}
          formatOptionLabel={formatCensorshipWithRemove}
          components={{ IndicatorSeparator: () => null }}
          onChange={(opt: { value: string } | null) => {
            if (!opt) {
              bulk.censorship = null;
            } else if (opt.value === BULK_REMOVE_VALUE) {
              bulk.censorship = { kind: "remove" };
            } else {
              bulk.censorship = { kind: "set", value: opt.value };
            }
            emit();
          }}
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

  const groupShown =
    bulk.group?.kind === "set"
      ? bulk.group.value
      : bulk.group?.kind === "remove"
        ? BULK_REMOVE_VALUE
        : selectedGroupAggregate() || "";

  // Raw is the reason there is no group to enter, so the box says which of the two
  // emptinesses this is — the edit page's `rawShown`, asked of what this dialog is
  // about to write rather than of one gallery's value.
  const rawState: "raw" | "notRaw" | "mixed" =
    bulk.original === "raw"
      ? "raw"
      : bulk.original === "notRaw"
        ? "notRaw"
        : selectedOriginalAggregate() === "all"
          ? "raw"
          : selectedOriginalAggregate() === "none"
            ? "notRaw"
            : "mixed";
  const rawShown = showOriginal && rawState === "raw";

  // Whether the language this dialog is about to write is the one that is not a
  // language. Read from the pending value, which is what makes the two rows below
  // react to the dropdown above them before Save.
  const noLanguage =
    bulk.language?.kind === "set" && isNoLanguage(bulk.language.value);

  // Whether pressing again would put a group back — which the tooltip says, and it
  // is a question about *what would come back* rather than about whether raw took
  // something: a selection with no group of its own has nothing to restore, and
  // saying it would be a promise the click does not keep.
  const restoresGroup =
    !!bulk.groupBeforeRaw &&
    (bulk.groupBeforeRaw.pending
      ? bulk.groupBeforeRaw.pending.kind === "set"
      : !!selectedGroupAggregate());

  // The cycle, and **what it is keyed on is the whole of getting this right**: the
  // selection's own state, not the pending value's. Keyed on the pending value, a
  // selection where nothing is raw sat at "not raw", and the first press moved the
  // pending value to "no view" — which the aggregate then answered identically, so
  // the button did not change, and read as broken. The mark's checkbox was keyed on
  // its aggregate from the start and has the property this does now: **every press
  // changes what is drawn**, whichever state the selection is in.
  //
  // So: every gallery raw toggles raw↔not-raw, none raw toggles the other way, and a
  // mix walks keep → raw → not raw → keep. Pressing raw takes the group away, which
  // is what the field means — and remembering it is what makes the next press an
  // undo rather than a second guess, exactly as the edit page remembers the name it
  // took.
  const cycleOriginal = () => {
    // Disabled above, and said again here: with no language there is nothing that
    // could have been translated, so this is not a question the reader may answer.
    if (noLanguage) return;

    const aggregate = selectedOriginalAggregate();
    const next: "raw" | "notRaw" | null =
      aggregate === "all"
        ? bulk.original === "notRaw"
          ? null
          : "notRaw"
        : aggregate === "none"
          ? bulk.original === "raw"
            ? null
            : "raw"
          : bulk.original === null
            ? "raw"
            : bulk.original === "raw"
              ? "notRaw"
              : null;

    if (next === "raw") {
      bulk.groupBeforeRaw = { pending: bulk.group };
      bulk.group = { kind: "remove" };
    } else if (bulk.groupBeforeRaw) {
      // Whatever raw took comes back exactly as it was — which for a selection with
      // no group of its own is "nothing pending", not a name this dialog would have
      // had to invent.
      bulk.group = bulk.groupBeforeRaw.pending;
      bulk.groupBeforeRaw = null;
    }

    bulk.original = next;
    emit();
  };

  const groupValue = groupShown === BULK_REMOVE_VALUE ? "" : groupShown;
  // **Name order, always.** The edit form's list can be ordered by use
  // (`settings.groupOrder`); this one is not, because a bulk row is about finding the name
  // you mean across a selection, and an order that moves with the library would make
  // the list different every time it is opened. The language grouping below still
  // puts the selection's agreed language first.
  const known = knownTranslationGroups(intl.locale);
  // The create entry, by the edit page's rule: only while the typed text is not a
  // group this Stash already knows, so the menu never spells one name twice.
  const namesANewGroup =
    !!groupValue &&
    !known.some((name) => sameTranslationGroup(name, groupValue));

  // The grouping the edit page uses, applied to the selection's agreed language:
  // the groups whose galleries usually carry that language come first, the rest
  // keep their name order behind them. With no agreed language there is nothing to
  // sort by, and name order is what is left.
  const agreedLanguage =
    bulk.language?.kind === "set"
      ? bulk.language.value
      : bulk.language?.kind === "remove"
        ? ""
        : selectedLanguageAggregate() || "";
  const usualLanguages = usualLanguagesOf(store);
  const usualOf = (name: string) => usualLanguages[groupKey(name)];
  const matchesAgreed = (name: string) => {
    const usualHere = usualOf(name);
    return !!agreedLanguage && !!usualHere && usualHere.code === agreedLanguage;
  };
  const ordered = known
    .filter(matchesAgreed)
    .concat(known.filter((name) => !matchesAgreed(name)));

  const groupOptions: MangaToolsGroupOption[] = [
    ...(namesANewGroup
      ? [
          {
            value: groupValue,
            label: groupValue,
            createLabel:
              t("mangaTools.translationGroup.create") + ' "' + groupValue + '"',
          },
        ]
      : []),
    ...ordered.map((name): MangaToolsGroupOption => {
      const usualHere = usualOf(name);
      const described = usualHere
        ? describe(usualHere.code, intl.locale)
        : null;
      return {
        value: name,
        label: name,
        hint: described ? { flag: described.flag, name: described.name } : null,
      };
    }),
  ];

  // The remove entry is this plugin's four-valued answer rather than the clear
  // button: clearing means "leave the group alone", and taking it off a gallery is
  // a different thing that has to be reachable — the two are opposites, exactly as
  // in the two rows above.
  const groupRemoveOption: MangaToolsGroupOption = {
    value: BULK_REMOVE_VALUE,
    label: t("mangaTools.bulk.remove"),
  };
  // The remove entry is drawn by this row, everything else by the edit page's own
  // formatter — `meta` is passed straight through, because which context a label is
  // being drawn in (the menu, or the box holding the chosen value) is what decides
  // whether the hint is there, and react-select is what knows it.
  const formatGroupWithRemove = (
    opt: MangaToolsGroupOption,
    meta?: { context?: string }
  ) =>
    opt.value === BULK_REMOVE_VALUE
      ? removeLabel
      : formatGroupOption(opt, meta);

  const steakIcon = <SteakIcon raw={rawState === "raw"} />;
  const originalChip = (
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
        noLanguage ? true : rawState === "mixed" ? "mixed" : rawState === "raw"
      }
      aria-label={t("mangaTools.translationGroup.original")}
      title={t(
        noLanguage
          ? "mangaTools.translationGroup.originalNoLanguage"
          : rawState === "raw"
            ? restoresGroup
              ? "mangaTools.translationGroup.originalOffRestore"
              : "mangaTools.translationGroup.originalOff"
            : rawState === "mixed"
              ? "mangaTools.translationGroup.originalMixed"
              : "mangaTools.translationGroup.originalOn"
      )}
      disabled={noLanguage}
      onClick={cycleOriginal}
    >
      {steakIcon}
    </button>
  );

  const groupRow = (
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
          isDisabled={rawShown || noLanguage}
          menuPortalTarget={document.body}
          placeholder={t(
            noLanguage
              ? "mangaTools.translationGroup.noLanguageDetail"
              : rawShown
                ? "mangaTools.translationGroup.originalDetail"
                : "mangaTools.translationGroup.placeholder"
          )}
          value={
            groupShown === BULK_REMOVE_VALUE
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
            bulk.group = typed ? { kind: "set", value: typed } : null;
            emit();
          }}
          onChange={(opt: MangaToolsGroupOption | null) => {
            if (!opt) {
              bulk.group = null;
            } else if (opt.value === BULK_REMOVE_VALUE) {
              // **Only the group.** The chip beside this box is how raw is said, and
              // taking a group off a gallery says nothing about whether it is one.
              bulk.group = { kind: "remove" };
            } else {
              // A group picked is a gallery that was translated, which is the edit
              // page's rule: choosing a name is the other answer to "is this raw".
              bulk.group = { kind: "set", value: opt.value };
              if (showOriginal) bulk.original = "notRaw";
            }
            emit();
          }}
        />
        {showOriginal ? originalChip : null}
      </div>
    </div>
  );

  // The gate in order: a warning while the reader is unmarking, the mark itself,
  // and only then the fields it guards — each of which is drawn only while its
  // own switch says so, and none of which takes another down with it. The mark
  // is not one of the four fields and is never gated on them: it is what makes a
  // gallery this plugin's at all, and a dialog that could not set it would leave
  // every gallery unmarked.
  return PluginApi.ReactDOM.createPortal(
    <>
      {tri === false && aggregate !== "none" ? (
        <div className="alert alert-warning" role="alert">
          {/* What an unmark will actually do, which is a question the settings
              answer — and the two answers are far enough apart to need two
              sentences rather than one that hedges. */}
          {t(
            settings.deleteOnUnmark
              ? "mangaTools.bulk.unmarkWarning"
              : "mangaTools.bulk.unmarkWarningKeep"
          )}
        </div>
      ) : null}
      {mangaRow}
      {tri === true && fieldShowing("language") ? languageRow : null}
      {tri === true && fieldShowing("censorship") ? censorshipRow : null}
      {tri === true && fieldShowing("translationGroup") ? groupRow : null}
    </>,
    host
  );
}
