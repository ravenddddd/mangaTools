/** The reader's options panel, built once and updated in place. */
import { t } from "@/i18n";
import { PROGRESS_IDLE_MAX_MS, PROGRESS_NEVER } from "./progress";
import {
  WHEEL_ACTIONS,
  isWheelAction,
  withWheelAction,
} from "@/features/lightbox/input/wheel";
import { setIcon, showWhen, text } from "./dom";
import type { ChromeState } from "./types";

/**
 * A group in the options panel, and the little heading over it.
 *
 * Deliberately this plugin's own, and its own look: Stash has no grouped options
 * panel to copy — its own is a flat list of controls — so a heading and a rule
 * between one set and the next is a thing this plugin decides rather than borrows.
 */
export const CLASS_SETTINGS = "manga-reader-settings";

const CLASS_GROUP = "manga-reader-group";
const CLASS_GROUP_LABEL = "manga-reader-group-label";
const CLASS_DIVIDER = "manga-reader-divider";
/** One row of the panel: a label, and the control that belongs to it */
const CLASS_ROW = "manga-reader-row";
const CLASS_ROW_LABEL = "manga-reader-row-label";
/**
 * The one row in this panel whose control is *under* it rather than beside it: the words
 * and the number, and then the line itself. Its own class because its spacing is its own —
 * see the stylesheet, where the two margins that meet at that seam are settled.
 */
const CLASS_ROW_SLIDER = "manga-reader-row-slider";
/**
 * What a slider is currently set to, read off at the far end of its row.
 *
 * In the label's row rather than after the slider, so that the slider keeps the full width
 * of the body: a number sitting after it would shorten the one control in this panel that
 * is dragged rather than pressed. Which is where the fade's own readout used to sit, before
 * that slider became a pair of buttons.
 */
const CLASS_READOUT = "manga-reader-readout";
/**
 * The one dropdown in this panel: what a chord of the wheel is bound to.
 *
 * A `select` rather than another row of segments because of what it holds — three chords
 * that may perfectly well be bound to the same thing, in any combination, which a row of
 * buttons would say with three rows of buttons and this says with three lines.
 */
const CLASS_SELECT = "manga-reader-select";
/**
 * The "?" beside a heading, and the note it opens — the same pair the settings page has, in
 * this panel's clothes. Two classes rather than one because the stylesheet needs the wrapper
 * to be positioned and the button to be told apart from it.
 */
/** A heading and whatever sits beside it, on one line */
const CLASS_HEADING_LINE = "manga-reader-heading-line";
const CLASS_HELP = "manga-reader-help";
const CLASS_HELP_BUTTON = "manga-reader-help-button";
const CLASS_HELP_PANEL = "manga-reader-help-panel";
/**
 * The single-page/double-page pair.
 *
 * A track with two buttons in it — this plugin's own arrangement, out of Stash's
 * own parts: the track is its `$textfield-bg` (what its inputs are filled with) and
 * the chosen half is lifted by the very `rgba(138, 155, 168, .3)` its own toolbar
 * buttons use when they are the chosen one. The alternative was a checkbox, which
 * says "on" rather than "one of these two", and Stash's button *group*, which does
 * not show at all inside a popover: the group's fill is the same colour as the
 * popover's.
 */
const CLASS_PAGES = "manga-reader-pages";
const CLASS_SEGMENT = "manga-reader-segment";

const SINGLE_PAGE_ID = "manga-reader-single-page";
const DOUBLE_PAGE_ID = "manga-reader-double-page";
const SCROLL_ID = "manga-reader-scroll";
const COVER_ID = "manga-reader-cover-alone";
const SPREAD_ID = "manga-reader-detect-spreads";
const OFFSET_ID = "manga-reader-offset";
const FADE_OFF_ID = "manga-reader-fade-off";
const FADE_ON_ID = "manga-reader-fade-on";
const PROGRESS_ID = "manga-reader-show-progress";
const MARKS_ID = "manga-reader-show-marks";
const IDLE_ID = "manga-reader-idle";
const WHEEL_ID = "manga-reader-wheel";
const SHIFT_WHEEL_ID = "manga-reader-shift-wheel";
const CTRL_WHEEL_ID = "manga-reader-ctrl-wheel";

/**
 * The wheel's three chords, in the order the panel draws them: the label, the element, and
 * the gesture each of them is about.
 *
 * The gesture is spelled here rather than derived from the element's id, since the two are
 * named for different things — one for the reader ("Shift + wheel"), one for the settings'
 * own table — and a name assembled out of the other is a name that breaks the first time
 * either changes.
 */
const WHEEL_CHORDS = [
  { id: WHEEL_ID, textId: "mangaReader.wheel", gesture: "plain" },
  { id: SHIFT_WHEEL_ID, textId: "mangaReader.wheelShift", gesture: "shift" },
  { id: CTRL_WHEEL_ID, textId: "mangaReader.wheelCtrl", gesture: "ctrl" },
] as const;

/** Which of the four bindings each of the dropdowns' options is, by name */
const WHEEL_WORDS: { [key: string]: string } = {
  off: "mangaReader.wheelOff",
  turn: "mangaReader.wheelTurn",
  zoom: "mangaReader.wheelZoom",
  scroll: "mangaReader.wheelScroll",
};

/**
 * The slider's own scale, and the two ends of it that are not lengths of time.
 *
 * It counts in half-seconds up to PROGRESS_IDLE_MAX_MS, and its top step is one past that:
 * "never", which is the other setting in this row. The mapping between what the slider says
 * and what the bar is told lives here rather than in progress.ts because it is the
 * *control's* shape — the bar is handed milliseconds and the two sentinels and knows nothing
 * about steps.
 */
const IDLE_STEP_MS = 500;
const IDLE_TOP_STEP = PROGRESS_IDLE_MAX_MS / IDLE_STEP_MS;
const IDLE_NEVER_STEP = IDLE_TOP_STEP + 1;

const idleStepOf = (ms: number): number =>
  ms === PROGRESS_NEVER ? IDLE_NEVER_STEP : Math.round(ms / IDLE_STEP_MS);

const idleMsOf = (step: number): number =>
  step > IDLE_TOP_STEP ? PROGRESS_NEVER : step * IDLE_STEP_MS;

/**
 * The labels, kept by reference.
 *
 * They were looked up by `[for=…]`, which is a selector the tests' DOM stub does not
 * understand — so the lookup returned null, the label was never rewritten, and a
 * section about the wording passed for the wrong reason: nothing was being written
 * either way.
 */
const labels: { [key: string]: HTMLElement } = {};

/**
 * The nodes a pass shows and hides, kept by name.
 *
 * The same reason as `labels`: the panel is built once, so the pass that follows has
 * to reach the boxes it means to put away, and rebuilding them to ask would be a
 * change per pass.
 */
const parts: { [key: string]: HTMLElement } = {};

/**
 * The options panel: the switches, grouped by what they are about.
 *
 * Three groups, because the things in here are not the same kind of thing — how the
 * pages are paired, what is wrong with *this* gallery's pairing, and how long a turn
 * takes to arrive. Stash's own panel is one flat list of controls, so the grouping is
 * this plugin's decision; it is drawn out of Stash's own `form-group`s and its own
 * rule, so the parts are still borrowed even where the arrangement is not.
 *
 * Two of these switches have been stored since the mode was written and have never
 * had a control to reach them: `coverAlone` and `detectSpreads` were read by the
 * pairing and written by nothing. They are here now.
 *
 * Built once and updated after, like the chapter menu and for a sharper reason: a
 * rebuild per input event would replace the element under the pointer, and a slider
 * that is rebuilt mid-drag is a slider that stops following the drag.
 */
export function drawSettings(
  panel: HTMLElement,
  state: ChromeState,
  current: () => ChromeState | null
): void {
  const label = (id: string) => t(id);

  if (panel.getAttribute("data-built") !== "yes") {
    panel.setAttribute("data-built", "yes");
    // Added, not assigned: the class that identifies this panel is how the pass finds
    // it again, and overwriting the class name once meant every later pass failed to
    // find it and gave up before syncing anything.
    panel.classList.add(CLASS_SETTINGS);
    panel.textContent = "";

    const heading = document.createElement("div");
    heading.className = "popover-header";
    labels["mangaReader.options"] = heading;
    panel.appendChild(heading);

    const body = document.createElement("div");
    body.className = "popover-body";
    panel.appendChild(body);

    /**
     * One group: a heading, and then the controls, all in a `form-group` — Stash's
     * own class for exactly this, one control held off the next, so the gap between
     * them comes from its stylesheet rather than from a margin written here.
     */
    const group = (labelId: string): HTMLElement => {
      const node = document.createElement("div");
      node.className = "form-group " + CLASS_GROUP;
      const title = text(CLASS_GROUP_LABEL);
      labels[labelId] = title;
      node.appendChild(title);
      body.appendChild(node);
      return node;
    };

    /** Stash's own rule between one group and the next, edge to edge. */
    const rule = (): HTMLElement => {
      const line = document.createElement("hr");
      line.className = CLASS_DIVIDER;
      body.appendChild(line);
      return line;
    };

    /**
     * One row: the words on the left, the control on the right — which is how Stash
     * lays out the settings on its own settings page.
     *
     * The words are their own label rather than a `form-check`'s, because the control
     * this label is for is not inside it: a hint under the words belongs to them, so
     * the two go in one column and the control in the other.
     */
    const row = (
      id: string,
      textId: string,
      control: HTMLElement
    ): HTMLElement => {
      const node = text(CLASS_ROW, "div");

      const name = document.createElement("label");
      name.className = CLASS_ROW_LABEL;
      name.htmlFor = id;
      labels[textId] = name;
      node.appendChild(name);
      node.appendChild(control);
      return node;
    };

    /**
     * A switch, in Bootstrap's own markup for one.
     *
     * `custom-switch` is what Stash's `Form.Switch` renders — the toggles on its
     * settings page — so this is that control, colours and all. The label is empty
     * because the words are the row's, on the other side: Bootstrap draws the switch
     * as two pseudo-elements of the label, so a label there has to be.
     */
    const switchAt = (
      id: string,
      onChange: (on: boolean) => void
    ): HTMLElement => {
      const wrap = document.createElement("div");
      wrap.className = "custom-control custom-switch";

      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "custom-control-input";
      input.id = id;
      input.addEventListener("change", () => {
        onChange(input.checked);
      });

      const empty = document.createElement("label");
      empty.className = "custom-control-label";
      empty.htmlFor = id;

      wrap.appendChild(input);
      wrap.appendChild(empty);
      return wrap;
    };

    const reading = group("mangaReader.groupReading");

    // The one note in this panel, and the one thing a reader cannot work out from the panel
    // itself: everything below the mode chooser is kept per way of reading, so switching the
    // mode switches which set those rows are showing. See settings.ts.
    // …with the note *beside* the heading's words rather than inside them, which is not a
    // preference: the words are written by `say` on every pass, and writing text into an
    // element takes its children with it — a "?" inside the heading would be wiped out by the
    // next pass that said "Reading".
    const readingTitle = labels["mangaReader.groupReading"];
    if (readingTitle?.parentNode) {
      const line = text(CLASS_HEADING_LINE, "div");
      readingTitle.parentNode.insertBefore(line, readingTitle);
      line.appendChild(readingTitle);
      line.appendChild(helpAt("mangaReader.perMode"));
    }

    /**
     * A pair of buttons: one of two, rather than on or off, so not a switch.
     *
     * See CLASS_PAGES for why it is not Stash's own button group. `choose` is asked
     * which half was pressed, by its id, and says what to write.
     */
    const pair = (
      halves: { id: string; textId: string }[],
      choose: (id: string) => void
    ): HTMLElement => {
      const track = text(CLASS_PAGES, "div");
      for (const half of halves) {
        const button = document.createElement("button");
        button.type = "button";
        button.id = half.id;
        // `minimal` is Stash's own class for a button with nothing behind it — what
        // its lightbox header draws its icons with.
        button.className = "btn minimal " + CLASS_SEGMENT;
        button.addEventListener("click", () => {
          // A press on the half already chosen says nothing: the reader re-lays the
          // pages whenever it hears this setting, and re-laying them for a press that
          // chose what was already true is a screen redrawn for nothing. The class is
          // the state — see the pass below, which is what writes it.
          if (button.classList.contains("is-on")) return;
          choose(half.id);
        });
        labels[half.textId] = button;
        track.appendChild(button);
      }

      return track;
    };

    reading.appendChild(
      pair(
        [
          { id: SINGLE_PAGE_ID, textId: "mangaReader.singlePage" },
          { id: DOUBLE_PAGE_ID, textId: "mangaReader.doublePage" },
          { id: SCROLL_ID, textId: "mangaReader.scrollMode" },
        ],
        (id) =>
          current()?.handlers.onSetting({
            readingMode:
              id === DOUBLE_PAGE_ID
                ? "double"
                : id === SCROLL_ID
                  ? "scroll"
                  : "single",
          })
      )
    );

    // Three settings that are questions about a *pair*, and are put away with the
    // pairing itself — see the pass below. The shift is one of them now: it was its
    // own group, named for a gallery, back when it was remembered per gallery.
    parts.coverRow = row(
      COVER_ID,
      "mangaReader.coverAlone",
      switchAt(COVER_ID, (on) =>
        current()?.handlers.onSetting({ coverAlone: on })
      )
    );
    reading.appendChild(parts.coverRow);

    parts.spreadsRow = row(
      SPREAD_ID,
      "mangaReader.detectSpreads",
      switchAt(SPREAD_ID, (on) =>
        current()?.handlers.onSetting({ detectSpreads: on })
      )
    );
    reading.appendChild(parts.spreadsRow);

    parts.offsetRow = row(
      OFFSET_ID,
      "mangaReader.offset",
      switchAt(OFFSET_ID, (on) => current()?.handlers.onOffset(on))
    );
    reading.appendChild(parts.offsetRow);

    parts.animationRule = rule();

    // A screen, in the two screen modes: the column has nothing that arrives, so this
    // group goes with the pairing's when there is no screen — see the pass below.
    const animation = group("mangaReader.groupAnimation");
    parts.animationGroup = animation;
    animation.appendChild(
      pair(
        [
          { id: FADE_OFF_ID, textId: "mangaReader.fadeOff" },
          { id: FADE_ON_ID, textId: "mangaReader.fade" },
        ],
        (id) => current()?.handlers.onSetting({ fade: id === FADE_ON_ID })
      )
    );

    parts.progressRule = rule();

    // The bar and its ticks: this plugin's own furniture rather than anything about
    // how the pages are put together, so this group is the one that goes with no
    // mode — it is in all three, and the bar is a different bar in one of them (down
    // the side rather than along the bottom) without that being a different switch.
    //
    // The ticks are a row of their own under the bar's switch, and they go when the
    // bar does: a mark on a bar that is not drawn is a setting with nothing to say.
    const progress = group("mangaReader.groupProgress");
    parts.progressGroup = progress;

    parts.progressRow = row(
      PROGRESS_ID,
      "mangaReader.showProgress",
      switchAt(PROGRESS_ID, (on) =>
        current()?.handlers.onSetting({ showProgress: on })
      )
    );
    progress.appendChild(parts.progressRow);

    parts.marksRow = row(
      MARKS_ID,
      "mangaReader.showChapterMarks",
      switchAt(MARKS_ID, (on) =>
        current()?.handlers.onSetting({ showChapterMarks: on })
      )
    );
    progress.appendChild(parts.marksRow);

    // A slider rather than a switch, because the answers in between are ones a reader
    // wants — and its two ends are not lengths of time but settings of their own: gone the
    // moment the pointer leaves it, and never gone at all. See the readout below for which
    // of them the reader is on, in seconds rather than in the half-steps the slider counts.
    parts.idleRow = text(CLASS_ROW + " " + CLASS_ROW_SLIDER, "div");
    const idleLabel = document.createElement("label");
    idleLabel.className = CLASS_ROW_LABEL;
    idleLabel.htmlFor = IDLE_ID;
    labels["mangaReader.progressIdle"] = idleLabel;
    parts.idleReadout = text(CLASS_READOUT);
    parts.idleRow.appendChild(idleLabel);
    parts.idleRow.appendChild(parts.idleReadout);
    progress.appendChild(parts.idleRow);

    const idle = document.createElement("input");
    idle.type = "range";
    // Bootstrap 4's own styled range, which is the class the fade's slider wore while it
    // had one: the version this app is built on, and the same control Stash's settings
    // use where it has a number to offer.
    idle.className = "custom-range";
    idle.id = IDLE_ID;
    idle.min = "0";
    idle.max = String(IDLE_NEVER_STEP);
    idle.step = "1";
    idle.addEventListener("input", () => {
      current()?.handlers.onSetting({
        progressIdleMs: idleMsOf(Number(idle.value)),
      });
    });
    parts.idleSlider = idle;
    progress.appendChild(idle);

    parts.wheelRule = rule();

    // Three chords, each bound to one of three actions or turned off — and any of them may
    // be bound to the same thing, which is what a reader who wants one gesture everywhere
    // would do. The panel shows what each chord does *in this mode*: what an untouched
    // install has stored is "auto", whose meaning is different in each of the three ways of
    // reading, so the row says the action rather than the word. See wheel.ts.
    const wheelGroup = group("mangaReader.groupWheel");
    parts.wheelGroup = wheelGroup;

    for (const chord of WHEEL_CHORDS) {
      parts[chord.id] = row(chord.id, chord.textId, selectAt(chord));
      wheelGroup.appendChild(parts[chord.id]);
    }
  }

  /**
   * A "?" and the note it opens.
   *
   * Hover, and nothing stateful: this panel is drawn from the reader's own state on every
   * change, so a note opened by a *click* would be state held somewhere else — and the note
   * is in the page whether it is shown or not, which is also what the tests can see of it.
   * The same arrangement the settings page's own "?" uses.
   */
  function helpAt(textId: string): HTMLElement {
    const wrap = text(CLASS_HELP, "span");

    const button = document.createElement("button");
    button.type = "button";
    button.className = CLASS_HELP_BUTTON;
    // The glyph, and the same two ways of drawing it the settings page's "?" has: Stash's own
    // icon where the plugin API can draw one, and the character itself where it cannot — which
    // is also what a reader sees for the instant before React has drawn. Drawn once rather
    // than per pass, since a button is built once and an icon is not a word that changes with
    // the language.
    button.textContent = "?";
    setIcon(button, "faQuestionCircle");

    const note = text(CLASS_HELP_PANEL);
    labels[textId] = note;

    wrap.appendChild(button);
    wrap.appendChild(note);
    return wrap;
  }

  /**
   * One chord's dropdown: the four things it can be bound to.
   *
   * The option elements are built once and their words written by the pass below, like
   * every other label in this panel: one message is one element here, and these are the
   * same four words in each of the three dropdowns, so they are not filed away under a
   * message id the way a row's own label is.
   */
  function selectAt(chord: (typeof WHEEL_CHORDS)[number]): HTMLElement {
    const select = document.createElement("select");
    // **The classes Stash's own lightbox select wears**, measured off it rather than invented:
    // `.form-control` for the field, and `.btn-secondary` for the fill (its `$secondary`, which
    // is this panel's own colour — looked at on the page and left alone). Not Bootstrap's
    // `.custom-select`, which is what this used to wear and what made it look like another
    // application's control: Stash's is a plain `<select>` whose chevron comes from its own
    // `select` rule in index.scss, so a select of this panel's gets the same one by being a
    // select.
    select.className = "form-control btn-secondary " + CLASS_SELECT;
    select.id = chord.id;
    for (const action of WHEEL_ACTIONS) {
      const option = document.createElement("option");
      option.value = action;
      select.appendChild(option);
    }
    select.addEventListener("change", () => {
      const value = select.value;
      // A dropdown can only offer the four, so this guards against a DOM that is not the one
      // that was built. The whole table goes with it because that is how the settings are
      // held — one table per way of reading — and the settings' own write merges a table into
      // the set for the mode in hand.
      // `latest` rather than the state this dropdown was built with: the panel is built once
      // and the reader's settings change under it — a chord bound in another mode, a write
      // from somewhere else — and a table merged into a stale one would undo those.
      const wheel = current()?.settings.wheel;
      if (!isWheelAction(value) || !wheel) return;
      current()?.handlers.onSetting({
        wheel: withWheelAction(wheel, chord.gesture, value),
      });
    });
    return select;
  }

  /**
   * One of this plugin's words, written only where it is not already there.
   *
   * The key is the message id itself, which is also how the pass that builds the
   * panel files each label. Two names for one thing is how this went wrong once
   * already: the build filed a label under its message id and the update looked it up
   * under a short name of the same setting, found nothing, and left every label in the
   * language the first pass happened to be drawn in.
   */
  const say = (id: string): void => {
    const node = labels[id];
    const words = label(id);
    if (node && node.textContent !== words) node.textContent = words;
  };

  /** A switch's state, written only where it differs — a write is a change */
  const set = (id: string, on: boolean): void => {
    const box = panel.querySelector("#" + id) as HTMLInputElement | null;
    if (box && box.checked !== on) box.checked = on;
  };

  say("mangaReader.options");
  say("mangaReader.groupReading");
  say("mangaReader.groupAnimation");

  say("mangaReader.singlePage");
  say("mangaReader.doublePage");
  say("mangaReader.scrollMode");
  say("mangaReader.fadeOff");
  say("mangaReader.fade");
  say("mangaReader.groupProgress");
  say("mangaReader.showProgress");
  say("mangaReader.showChapterMarks");
  say("mangaReader.progressIdle");
  say("mangaReader.groupWheel");
  say("mangaReader.perMode");

  // The one attribute in this panel rather than a word: what the "?" is called for a reader
  // who cannot see it. The name is the note itself, which is what it opens — and it is
  // written here rather than at the build for the same reason every other word is, which is
  // that Stash's language can change while the lightbox is open.
  const helpName = label("mangaReader.perMode");
  const helpButton = panel.querySelector("." + CLASS_HELP_BUTTON);
  if (helpButton && helpButton.getAttribute("aria-label") !== helpName) {
    helpButton.setAttribute("aria-label", helpName);
  }
  say("mangaReader.wheel");
  say("mangaReader.wheelShift");
  say("mangaReader.wheelCtrl");

  // Which half of a pair is the chosen one. `is-on` rather than Stash's `active`,
  // which is a solid blue: see drawChapters.
  const chosen = (id: string, on: boolean): void => {
    const half = panel.querySelector("#" + id);
    if (half) half.classList.toggle("is-on", on);
  };

  chosen(SINGLE_PAGE_ID, state.settings.readingMode === "single");
  chosen(DOUBLE_PAGE_ID, state.settings.readingMode === "double");
  chosen(SCROLL_ID, state.settings.readingMode === "scroll");
  chosen(FADE_OFF_ID, !state.settings.fade);
  chosen(FADE_ON_ID, state.settings.fade);

  set(COVER_ID, state.settings.coverAlone);
  set(SPREAD_ID, state.settings.detectSpreads);
  set(OFFSET_ID, state.settings.offset);
  set(PROGRESS_ID, state.settings.showProgress);
  set(MARKS_ID, state.settings.showChapterMarks);

  say("mangaReader.coverAlone");
  say("mangaReader.detectSpreads");
  say("mangaReader.offset");

  // Three of these settings are about a *pair*, and a reader reading one page at a
  // time has no use for any of them: "cover on a page of its own" and "detect
  // spreads" describe how two pages are put together, and the shift moves that
  // pairing by a page. So they go with the pairing — the switches, the group they
  // live in, and the rule that separates it, with the rule above it left in place so
  // the panel still has one between the two groups that remain.
  const paired = state.settings.readingMode === "double";
  showWhen(parts.coverRow, paired);
  showWhen(parts.spreadsRow, paired);
  showWhen(parts.offsetRow, paired);

  // And the fade, which is about a screen arriving: the column has no screen to
  // arrive, so the group goes, and the rule above it goes with it.
  const screening = state.settings.readingMode !== "scroll";
  showWhen(parts.animationGroup, screening);
  showWhen(parts.animationRule, screening);

  // The wheel's three dropdowns: the words of their options, and which one is chosen.
  //
  // Chosen out of the set for the mode being read, which is what the three rows of this group
  // are about — change the way you are reading and these three rows change with it. The note
  // beside the Reading group is where that is explained to the reader; see drawSettings.
  for (const chord of WHEEL_CHORDS) {
    const select = panel.querySelector(
      "#" + chord.id
    ) as HTMLSelectElement | null;
    if (!select) continue;

    WHEEL_ACTIONS.forEach((action, at) => {
      const option = select.children?.[at] as HTMLElement | undefined;
      if (!option) return;
      const words = label(WHEEL_WORDS[action]);
      if (option.textContent !== words) option.textContent = words;
    });

    const chosen = state.settings.wheel[chord.gesture];
    if (select.value !== chosen) select.value = chosen;
  }

  // The ticks go with the bar they are marks *on*, and only they do: the chapter menu
  // in the header and the name the drag's bubble says are about the chapters rather
  // than about the bar, and a reader who does not want ticks has not asked for either
  // of those to change. The fifth group is the only one that is in every mode — the
  // bar is drawn in all three — so nothing here asks what the mode is.
  showWhen(parts.marksRow, state.settings.showProgress);
  showWhen(parts.idleRow, state.settings.showProgress);
  // The slider is the row's control but not inside it — the words take their own line
  // above it — so it is hidden with the row rather than by it.
  showWhen(parts.idleSlider, state.settings.showProgress);

  // Where the slider is, and what it is saying. Both written only where they differ, like
  // every other write in this pass: a value assigned to a range input is a change to it
  // even when it is the same value, and a change is another pass.
  const slider = panel.querySelector("#" + IDLE_ID) as HTMLInputElement | null;
  const step = String(idleStepOf(state.settings.progressIdleMs));
  if (slider && slider.value !== step) slider.value = step;

  const idleWords =
    state.settings.progressIdleMs === PROGRESS_NEVER
      ? t("mangaReader.never")
      : t("mangaReader.seconds", {
          n: state.settings.progressIdleMs / 1000,
        });
  if (parts.idleReadout.textContent !== idleWords) {
    parts.idleReadout.textContent = idleWords;
  }
}
