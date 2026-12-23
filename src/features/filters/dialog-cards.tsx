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
 * dialog opens. Closing with Cancel discards the copy because it dies with the
 * dialog; Apply merges changed fields into the filter Stash committed, in one
 * URL write (see merge).
 *
 * The dialog's tag row reports the dialog's working copy, not the applied
 * filter, so Stash's tags for our fields are re-worded and hidden as the copy
 * shrinks, and tags the copy has no element for yet are drawn beside them.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { requirePluginApi } from "@/core/plugin-api";
import { replaceSearch } from "@/core/location";
import {
  fieldConditionsQuery,
  isEmptySelection,
  presenceConditions,
  sameSelection,
  toggleExcluded,
  toggleIncluded,
  valuedConditions,
  withModifier,
  withoutModifier,
} from "./filter-query";
import {
  EmptyTag,
  dialogDomState,
  dialogMounts,
  dialogRowTags,
  dialogTagsRow,
  dropFallbackRow,
  manageDialogFieldTags,
  tagRemoveTarget,
} from "./dialog-tags";
import {
  DIALOG_FIELDS,
  type Choices,
  type ValuedField,
  clearFieldInChoices,
  emptyChoices,
  fieldByName,
  fieldConditionOrder,
  fieldTagDisplay,
  fieldType,
  readChoices,
  removeConditionPart,
  sameChoices,
} from "./dialog-fields";
import { useLocale } from "@/ui/use-locale";
import { ClearableInput } from "@/native/components/Shared/ClearableInput";
import { MangaIcon } from "@/features/icons/icons";
import { modifierValueLabel } from "./filter-labels";
import {
  FilterRow,
  isTagOf,
  matchesQuery,
  presenceFilterOptions,
  selectableOptions,
} from "./filter-ui";
import type { ReactNode } from "react";
import { FIELD_NAME } from "@/core/fields";
import type {
  MangaToolsCustomFieldCondition,
  MangaToolsFilterModel,
  MangaToolsLanguageSelection,
  MangaToolsMangaState,
} from "@/core/plugin-api";

const PluginApi = requirePluginApi();

/** How long a changed Apply URL waits for Stash's model before merging as-is. */
const APPLY_POLL_MS = 10;
const APPLY_POLL_TRIES = 30;
const SAVE_POLL_MS = 50;
const SAVE_POLL_TRIES = 200;
const SAVE_DIALOG = ".save-filter-dialog";
const SAVE_DIALOG_PRIMARY =
  SAVE_DIALOG +
  " .modal-footer button.btn-primary, " +
  SAVE_DIALOG +
  " .modal-footer button:last-child";

/** One valued field's card: include/exclude over the field's options. */
function ValuedDialogCard(props: {
  field: ValuedField;
  choice: MangaToolsLanguageSelection;
  onChoice: (next: MangaToolsLanguageSelection) => void;
  query: string;
  onQuery: (next: string) => void;
}) {
  useLocale();
  const field = props.field;
  const choice = props.choice;
  const query = props.query;

  const options = React.useMemo(() => field.options(choice), [field, choice]);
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
            value={query}
            setValue={props.onQuery}
            placeholder={t("native.actions.search") + "…"}
            onEnter={() => {
              // Enter takes the one value left, as Stash's own list does.
              if (candidates.length !== 1) return;
              pick(candidates[0].value);
            }}
          />
        ) : null}
        <ul>
          {choice.modifier ? (
            <FilterRow
              modifier
              state="included"
              label={modifierValueLabel(choice.modifier)}
              onClick={() => {
                props.onChoice(withoutModifier(choice));
              }}
            />
          ) : null}
          {chosen.map((o) => (
            <FilterRow
              key={"in-" + o.value}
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
              <FilterRow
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
            <FilterRow
              modifier
              state="candidate"
              canExclude={false}
              label={modifierValueLabel("any")}
              onClick={() => {
                props.onChoice(withModifier(choice, "any"));
              }}
            />
          ) : null}
          {showModifiers ? (
            <FilterRow
              modifier
              state="candidate"
              canExclude={false}
              label={modifierValueLabel("none")}
              onClick={() => {
                props.onChoice(withModifier(choice, "none"));
              }}
            />
          ) : null}
          {candidates.map((o) => (
            <FilterRow
              key={o.value}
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
  useLocale();
  const options = presenceFilterOptions();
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
            <FilterRow
              key={o.value}
              state="included"
              label={o.label}
              onClick={() => {
                choose(o.value);
              }}
            />
          ))}
          {candidates.map((o) => (
            <FilterRow
              key={o.value}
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

/** Whether two host maps point at the same elements */
function sameElements(
  a: { [type: string]: Element },
  b: { [type: string]: Element }
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
}

/**
 * All of the plugin's cards in Stash's "edit filters" dialog.
 *
 * One component for every field, because the dialog has one Apply and the cards'
 * changes have to merge in one write — and one component so the dialog's tag row
 * and card state have one owner.
 *
 * @param props - The Stash filter model the cards edit.
 * @returns The portals for the dialog, or null when it is closed
 */
export function DialogFilterCards(props: { filter: MangaToolsFilterModel }) {
  useLocale();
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
  const saveWaiting = React.useRef(false);
  const applyTimer = React.useRef<number | null>(null);
  const applyAttempts = React.useRef(0);
  const applyBase = React.useRef<MangaToolsFilterModel | null>(null);
  const applySearch = React.useRef("");
  /** The latest working copy, for the merge paths to read. */
  const choicesRef = React.useRef(choices);
  choicesRef.current = choices;
  /** The choices as the dialog opened; only fields changed from these merge. */
  const baselineChoices = React.useRef<Choices | null>(null);
  /** Each field's condition modifiers in Stash's dialog copy, in tag order. */
  const tagOrders = React.useRef<{ [name: string]: (string | null)[] }>({});
  /** The list's model as of the last render; see the merge effect. */
  const lastModel = React.useRef<MangaToolsFilterModel | null>(null);

  const clearApplyTimer = React.useCallback(() => {
    if (applyTimer.current !== null) {
      window.clearTimeout(applyTimer.current);
      applyTimer.current = null;
    }
  }, []);

  /**
   * Writes the cards' edits into a filter model and back to the URL.
   *
   * The URL is the route in: Stash reads it on every navigation, so this is the
   * same path the sidebar takes. Only fields changed in our cards are written;
   * fields left alone keep whatever Stash's own controls committed on Apply.
   */
  const merge = React.useCallback(
    (model: MangaToolsFilterModel, current: Choices) => {
      const baseline = baselineChoices.current;
      if (!baseline) return;
      const updates: {
        field: string;
        conditions: MangaToolsCustomFieldCondition[];
      }[] = [];

      for (const field of DIALOG_FIELDS) {
        if (field.kind === "valued") {
          const choice = current.valued[field.name];
          if (sameSelection(choice, baseline.valued[field.name])) continue;
          updates.push({
            field: field.key,
            conditions: valuedConditions(field.key, choice),
          });
        } else {
          const choice = current.presence[field.name];
          if (choice === baseline.presence[field.name]) continue;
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
        updates.some((update) => update.field === FIELD_NAME)
      );
      if (search === null) {
        console.error(
          "[mangaTools] this list has no custom-fields criterion, so the filter could not be applied"
        );
        return;
      }

      replaceSearch(history, search);
      baselineChoices.current = current;
    },
    [history]
  );

  /**
   * Waits for the model Apply committed, then merges the card edits.
   *
   * A changed URL does not always mean Stash's model identity changes: Apply
   * can canonicalise the URL while the parsed filter is deep-equal, in which
   * case the list keeps its previous model object. Polling for a short bounded
   * time covers the delayed update when there is one, and the fallback merges
   * into the current model instead of waiting forever.
   */
  const flushApply = React.useCallback(
    function flush() {
      applyTimer.current = null;
      if (!applyPending.current) return;
      const base = applyBase.current;
      const model = lastModel.current;
      const sameURL = (history.location.search || "") === applySearch.current;
      const modelChanged = !!model && model !== base;
      const retry = (delayMs: number): void => {
        applyAttempts.current += 1;
        applyTimer.current = window.setTimeout(flush, delayMs);
      };
      if (saveWaiting.current) {
        if (document.querySelector(SAVE_DIALOG)) {
          if (applyAttempts.current < SAVE_POLL_TRIES) {
            retry(SAVE_POLL_MS);
            return;
          }
          applyPending.current = false;
          saveWaiting.current = false;
          return;
        }
        applyPending.current = false;
        saveWaiting.current = false;
        if ((modelChanged || !sameURL) && model) {
          merge(model, choicesRef.current);
        }
        return;
      }
      // A task of its own lets Stash's Apply handler run first. If it left the
      // URL alone, only our card changed and there is no model update to wait
      // for; otherwise poll for the committed model, with a bounded fallback.
      const settled =
        (applyAttempts.current === 0 && sameURL) || !base || modelChanged;
      if (!settled && applyAttempts.current < APPLY_POLL_TRIES) {
        retry(APPLY_POLL_MS);
        return;
      }
      applyPending.current = false;
      if (model) merge(model, choicesRef.current);
    },
    [merge, history]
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
    function armApply(delayMs: number, waitingForSave: boolean): void {
      clearApplyTimer();
      applyPending.current = true;
      saveWaiting.current = waitingForSave;
      applyBase.current = lastModel.current;
      applyAttempts.current = 0;
      applySearch.current = history.location.search || "";
      applyTimer.current = window.setTimeout(flushApply, delayMs);
    }

    function onClick(event: Event) {
      const clicked = event.target as Element | null;
      if (!clicked || typeof clicked.closest !== "function") return;
      if (clicked.closest(SAVE_DIALOG_PRIMARY)) {
        armApply(SAVE_POLL_MS, true);
        return;
      }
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
        // A task, not a microtask: Chrome runs capture-listener microtasks
        // before React's bubble handler, so a microtask here would merge
        // before Stash's Apply and let its URL write overwrite ours.
        armApply(0, false);
      }

      // Every way Stash itself takes a condition away — "clear all" — empties
      // the dialog's working copy, which our cards are not part of: clearing all
      // means clearing the cards too.
      if (clicked.closest(".clear-all-button")) {
        tagOrders.current = {};
        setChoices(emptyChoices());
        setQueries({});
        return;
      }

      // The ✗ on one of our tags in the dialog's row removes that condition
      // from Stash's copy; the card it stands for has to follow. The index is
      // a DOM tag index, so map it through the copy's condition order first.
      const target = tagRemoveTarget(clicked);
      if (target) {
        const order = tagOrders.current[target.name];
        let part: string | null = null;
        if (order && target.index < order.length) {
          part = order.splice(target.index, 1)[0];
        } else {
          const field = fieldByName(target.name);
          const modelOrder =
            field && lastModel.current
              ? fieldConditionOrder(lastModel.current, field.key)
              : [];
          part = modelOrder[target.index] ?? null;
        }
        setChoices((previous) =>
          removeConditionPart(previous, target.name, part)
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
          tagOrders.current = {};
          setChoices(emptyChoices());
          setQueries({});
        } else {
          const field = DIALOG_FIELDS.find(
            (candidate) => fieldType(candidate) === type
          );
          if (field) {
            tagOrders.current[field.name] = [];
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
  }, [merge, clearQuery, history, flushApply, clearApplyTimer]);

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
   * If the model never changes (only our cards were edited), the microtask
   * scheduled on the Apply click does the merge instead.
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
    clearApplyTimer();
    merge(model, choicesRef.current);
  });

  React.useEffect(() => clearApplyTimer, [clearApplyTimer]);

  const dialog = document.querySelector(".edit-filter-dialog");
  const dialogOpen =
    !!dialog || !!document.querySelector(`${SAVE_DIALOG}, .load-filter-dialog`);
  const preparedState = React.useState<{
    dialog: Element | null;
    hosts: { [type: string]: Element };
    marks: { [type: string]: Element };
    row: Element | null;
  }>({ dialog: null, hosts: {}, marks: {}, row: null });
  const prepared = preparedState[0];
  const setPrepared = preparedState[1];
  const hosts = dialog && prepared.dialog === dialog ? prepared.hosts : {};
  const marks = dialog && prepared.dialog === dialog ? prepared.marks : {};

  // What each field's tags should say, from the card's working copy rather than
  // from the applied filter: the dialog's row reports the working copy. Nothing
  // is written while rendering; the layout effect below creates missing hosts
  // and the fallback row, then words the tags.
  const fieldLabels: { [name: string]: (string | null)[] } = {};
  const fieldTags: { [name: string]: HTMLElement[] } = {};
  const ownTags: { name: string; part: string; label: string }[] = [];

  if (dialog) {
    const rowTags = dialogRowTags(dialog);
    for (const field of DIALOG_FIELDS) {
      const tags = rowTags.filter((tag) => isTagOf(field.name, tag));
      fieldTags[field.name] = tags;
      const display = fieldTagDisplay(
        field,
        choices,
        tagOrders.current[field.name] || [],
        tags.length
      );
      fieldLabels[field.name] = display.labels;
      for (const tag of display.own) {
        ownTags.push({ name: field.name, part: tag.part, label: tag.label });
      }
    }
  }
  const ownTagsRow =
    ownTags.length && prepared.dialog === dialog ? prepared.row : null;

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
      if (prepared.dialog !== null || prepared.row !== null) {
        setPrepared({ dialog: null, hosts: {}, marks: {}, row: null });
      }
      return;
    }

    const { hosts: nextHosts, marks: nextMarks } = dialogMounts(dialog);
    const nextRow = ownTags.length ? dialogTagsRow(dialog) : null;
    if (!ownTags.length) dropFallbackRow();

    const changed =
      prepared.dialog !== dialog ||
      prepared.row !== nextRow ||
      !sameElements(prepared.hosts, nextHosts) ||
      !sameElements(prepared.marks, nextMarks);
    if (changed) {
      setPrepared({
        dialog,
        hosts: nextHosts,
        marks: nextMarks,
        row: nextRow,
      });
    }

    for (const field of DIALOG_FIELDS) {
      manageDialogFieldTags(
        field.name,
        fieldLabels[field.name] || [],
        fieldTags[field.name] || []
      );
    }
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
    if (!dialogOpen) {
      sessionRef.current += 1;
      syncedRef.current = -1;
      saveWaiting.current = false;
      return;
    }

    if (syncedRef.current === sessionRef.current) return;
    syncedRef.current = sessionRef.current;

    const next = readChoices(props.filter);
    applyPending.current = false;
    clearApplyTimer();
    baselineChoices.current = next;
    tagOrders.current = Object.fromEntries(
      DIALOG_FIELDS.map((field) => [
        field.name,
        fieldConditionOrder(props.filter, field.key),
      ])
    );
    setChoices((previous) => (sameChoices(previous, next) ? previous : next));
    setQueries({});
  });

  if (!dialog) return null;

  const portals: ReactNode[] = [];
  for (const field of DIALOG_FIELDS) {
    const type = fieldType(field);
    const host = hosts[type];
    if (host) {
      if (field.kind === "valued") {
        portals.push(
          createPortal(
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
                setQueries((previous) => ({
                  ...previous,
                  [field.name]: next,
                }));
              }}
            />,
            host,
            type
          )
        );
      } else {
        portals.push(
          createPortal(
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

    const markHost = marks[type];
    if (markHost) {
      portals.push(
        createPortal(
          <MangaIcon className="manga-tools-dialog-mark" />,
          markHost,
          type + "-mark"
        )
      );
    }
  }

  const ownTagButton = (entry: {
    name: string;
    part: string;
    label: string;
  }) => (
    <EmptyTag
      key={entry.name + ":" + entry.part}
      label={entry.label}
      onRemove={() => {
        setChoices((previous) =>
          removeConditionPart(previous, entry.name, entry.part)
        );
        clearQuery(entry.name);
      }}
    />
  );

  return (
    <>
      {portals}
      {ownTagsRow ? createPortal(ownTags.map(ownTagButton), ownTagsRow) : null}
    </>
  );
}
