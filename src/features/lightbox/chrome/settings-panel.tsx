/**
 * The reader's options panel: a React view of the reading settings.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { cx, FormSwitch, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { Tip } from "@/ui/tip";
import { withWheelAction } from "@/features/lightbox/input/wheel";
import {
  ANIMATION_MAX_MS,
  ANIMATION_MIN_MS,
  ANIMATION_STEP_MS,
  ANIMATIONS,
  AUTO_PLAY_INTERVAL_MAX_MS,
  AUTO_PLAY_INTERVAL_MIN_MS,
  AUTO_PLAY_INTERVAL_STEP_MS,
  AUTO_SCROLL_SPEED_MAX,
  AUTO_SCROLL_SPEED_MIN,
  AUTO_SCROLL_SPEED_STEP,
  FIT_MODES,
  HEADER_MODES,
  PROGRESS_IDLE_MAX_MS,
  PROGRESS_NEVER,
  readerAutoPlayInterval,
  readerAutoScrollSpeed,
  readerDuration,
  readerFit,
  READING_MODES,
  WHEEL_ACTIONS,
  WHEEL_GESTURES,
  type MangaReaderAnimation,
  type MangaReaderDirection,
  type MangaReaderReadingMode,
  type MangaReaderSettings,
  type MangaReaderWheelGesture,
} from "@/core/settings/reader";
import type { ChromeHandlers } from "./types";

const READING_OPTIONS: Record<
  MangaReaderReadingMode,
  { id: string; textId: string }
> = {
  single: {
    id: "manga-reader-single-page",
    textId: "mangaTools.reader.options.reading.single",
  },
  double: {
    id: "manga-reader-double-page",
    textId: "mangaTools.reader.options.reading.double",
  },
  scroll: {
    id: "manga-reader-scroll",
    textId: "mangaTools.reader.options.reading.scroll",
  },
};

const READING_SEGMENTS = READING_MODES.map((mode) => ({
  ...READING_OPTIONS[mode],
  value: mode,
}));

const DIRECTION_OPTIONS: {
  value: MangaReaderDirection;
  textId: string;
}[] = [
  {
    value: "rtl",
    textId: "mangaTools.reader.options.reading.direction.rtl",
  },
  {
    value: "ltr",
    textId: "mangaTools.reader.options.reading.direction.ltr",
  },
];

const ANIMATION_OPTIONS: Record<
  MangaReaderAnimation,
  { id: string; textId: string }
> = {
  none: {
    id: "manga-reader-animation-off",
    textId: "mangaTools.reader.options.animation.off",
  },
  fade: {
    id: "manga-reader-animation-fade",
    textId: "mangaTools.reader.options.animation.fade",
  },
  slide: {
    id: "manga-reader-animation-slide",
    textId: "mangaTools.reader.options.animation.slide",
  },
  flip: {
    id: "manga-reader-animation-flip",
    textId: "mangaTools.reader.options.animation.flip",
  },
};

const ANIMATION_SEGMENTS = ANIMATIONS.map((animation) => ({
  ...ANIMATION_OPTIONS[animation],
  value: animation,
}));

const WHEEL_CHORD_OPTIONS: Record<
  MangaReaderWheelGesture,
  { id: string; textId: string }
> = {
  plain: {
    id: "manga-reader-wheel",
    textId: "mangaTools.reader.options.wheel",
  },
  shift: {
    id: "manga-reader-shift-wheel",
    textId: "mangaTools.reader.options.wheel.shift",
  },
  ctrl: {
    id: "manga-reader-ctrl-wheel",
    textId: "mangaTools.reader.options.wheel.ctrl",
  },
};

const WHEEL_CHORDS = WHEEL_GESTURES.map((gesture) => ({
  ...WHEEL_CHORD_OPTIONS[gesture],
  gesture,
}));

const WHEEL_WORDS = {
  off: "mangaTools.reader.options.wheel.off",
  turn: "mangaTools.reader.options.wheel.turn",
  zoom: "mangaTools.reader.options.wheel.zoom",
  scroll: "mangaTools.reader.options.wheel.scroll",
} as const;

const CHROME_MODE_WORDS = {
  always: "mangaTools.reader.options.chrome.always",
  reserve: "mangaTools.reader.options.chrome.reserve",
  overlay: "mangaTools.reader.options.chrome.overlay",
  hidden: "mangaTools.reader.options.chrome.hidden",
} as const;

const HEADER_MODE_OPTIONS = HEADER_MODES.map((value) => ({
  value,
  textId: CHROME_MODE_WORDS[value],
}));

const FOOTER_MODE_OPTIONS = [
  ...HEADER_MODE_OPTIONS,
  { value: "hidden" as const, textId: CHROME_MODE_WORDS.hidden },
];

const WHEEL_OPTIONS = WHEEL_ACTIONS.map((action) => ({
  value: action,
  textId: WHEEL_WORDS[action],
}));

const FIT_WORDS = {
  screen: "mangaTools.reader.options.reading.fit.screen",
  width: "mangaTools.reader.options.reading.fit.width",
  original: "mangaTools.reader.options.reading.fit.original",
} as const;

const FIT_OPTIONS = FIT_MODES.map((value) => ({
  value,
  textId: FIT_WORDS[value],
}));

const SECOND_MS = 1000;
const IDLE_STEP_MS = 500;
const IDLE_TOP_STEP = PROGRESS_IDLE_MAX_MS / IDLE_STEP_MS;
const IDLE_NEVER_STEP = IDLE_TOP_STEP + 1;

const idleStepOf = (ms: number): number =>
  ms === PROGRESS_NEVER ? IDLE_NEVER_STEP : Math.round(ms / IDLE_STEP_MS);

const idleMsOf = (step: number): number =>
  step > IDLE_TOP_STEP ? PROGRESS_NEVER : step * IDLE_STEP_MS;

function Row(props: {
  id: string;
  textId: string;
  control: React.ReactNode;
  params?: { name: string };
}) {
  return (
    <div className="manga-reader-row">
      <label className="manga-reader-row-label" htmlFor={props.id}>
        {t(props.textId, props.params)}
      </label>
      {props.control}
    </div>
  );
}

function SwitchRow(props: {
  id: string;
  textId: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Row
      id={props.id}
      textId={props.textId}
      control={
        <FormSwitch
          id={props.id}
          checked={props.checked}
          onChange={() => props.onChange(!props.checked)}
        />
      }
    />
  );
}

function SelectRow<T extends string>(props: {
  id: string;
  textId: string;
  value: T | undefined;
  options: { value: T; textId: string }[];
  wide?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <Row
      id={props.id}
      textId={props.textId}
      control={
        <select
          className={cx(
            "form-control btn-secondary manga-reader-select",
            props.wide && "is-wide"
          )}
          id={props.id}
          value={props.value}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const value = e.currentTarget.value;
            const option = props.options.find((item) => item.value === value);
            if (option) props.onChange(option.value);
          }}
        >
          {props.options.map((option) => (
            <option key={option.value} value={option.value}>
              {t(option.textId)}
            </option>
          ))}
        </select>
      }
    />
  );
}

function SliderRow(props: {
  id: string;
  textId: string;
  params?: { name: string };
  readout: React.ReactNode;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="manga-reader-field">
      <Row
        id={props.id}
        textId={props.textId}
        params={props.params}
        control={<span className="manga-reader-readout">{props.readout}</span>}
      />
      <input
        type="range"
        className="custom-range"
        id={props.id}
        min={String(props.min)}
        max={String(props.max)}
        step={String(props.step)}
        value={String(props.value)}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          props.onChange(Number(e.currentTarget.value))
        }
      />
    </div>
  );
}

function OptionsHelp() {
  const icon = solidGlyph("faQuestionCircle");
  const label = t("mangaTools.reader.options.perMode");
  return (
    <Tip label={label}>
      <button
        type="button"
        className="manga-reader-help-button"
        aria-label={label}
      >
        {icon ? <Icon icon={icon} /> : "?"}
      </button>
    </Tip>
  );
}

function Pair<T>(props: {
  halves: { id: string; textId: string; value: T }[];
  current: T;
  choose: (value: T) => void;
}) {
  return (
    <div className="manga-reader-pages">
      {props.halves.map((half) => {
        const on = props.current === half.value;
        return (
          <button
            key={half.id}
            type="button"
            id={half.id}
            className={cx("btn minimal manga-reader-segment", { "is-on": on })}
            onClick={() => {
              if (on) return;
              props.choose(half.value);
            }}
          >
            {t(half.textId)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Renders the reader options panel.
 *
 * @param props - The panel's settings, handlers, open state and element ref
 * @returns The options panel element
 */
export function SettingsPanel(props: {
  settings: MangaReaderSettings;
  handlers: ChromeHandlers;
  open: boolean;
  panelRef: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const settings = props.settings;
  const handlers = props.handlers;
  const paired = settings.readingMode === "double";
  const screenMode = settings.readingMode !== "scroll";
  const fit = paired ? null : readerFit(settings);
  const duration = readerDuration(settings);
  const autoPlayInterval = readerAutoPlayInterval(settings);
  const autoScrollSpeed = readerAutoScrollSpeed(settings);
  const activeAnimation =
    settings.animation && settings.animation !== "none"
      ? settings.animation
      : null;

  return (
    <div
      ref={props.panelRef}
      className={cx(
        "popover",
        "manga-reader-menu-panel",
        "manga-reader-menu-settings",
        "manga-reader-settings",
        { show: props.open }
      )}
      data-menu="settings"
    >
      <div className="popover-header">
        {t("mangaTools.reader.options")}
        <OptionsHelp />
      </div>
      <div className="popover-body">
        <div className="manga-reader-group">
          <span className="manga-reader-group-label">
            {t("mangaTools.reader.options.reading")}
          </span>
          <Pair
            halves={READING_SEGMENTS}
            current={settings.readingMode}
            choose={(readingMode) => handlers.onSetting({ readingMode })}
          />
          {screenMode ? (
            <SelectRow
              id="manga-reader-direction"
              textId="mangaTools.reader.options.reading.direction"
              value={settings.direction}
              options={DIRECTION_OPTIONS}
              onChange={(direction) => handlers.onSetting({ direction })}
            />
          ) : null}
          {fit ? (
            <>
              <SelectRow
                id="manga-reader-fit-mode"
                textId="mangaTools.reader.options.reading.fit"
                value={fit.mode}
                options={FIT_OPTIONS}
                onChange={(fitMode) => handlers.onSetting({ fitMode })}
              />
              {fit.mode !== "original" ? (
                <SwitchRow
                  id="manga-reader-scale-up"
                  textId="mangaTools.reader.options.reading.scaleUp"
                  checked={Boolean(settings.scaleUp)}
                  onChange={(scaleUp) => handlers.onSetting({ scaleUp })}
                />
              ) : null}
            </>
          ) : null}
          {paired ? (
            <>
              <SwitchRow
                id="manga-reader-cover-alone"
                textId="mangaTools.reader.options.reading.double.coverAlone"
                checked={Boolean(settings.coverAlone)}
                onChange={(coverAlone) => handlers.onSetting({ coverAlone })}
              />
              <SwitchRow
                id="manga-reader-detect-spreads"
                textId="mangaTools.reader.options.reading.double.detectSpreads"
                checked={Boolean(settings.detectSpreads)}
                onChange={(detectSpreads) =>
                  handlers.onSetting({ detectSpreads })
                }
              />
            </>
          ) : null}
        </div>

        {screenMode ? (
          <>
            <hr className="manga-reader-divider" />
            <div className="manga-reader-group">
              <span className="manga-reader-group-label">
                {t("mangaTools.reader.options.animation")}
              </span>
              <Pair
                halves={ANIMATION_SEGMENTS}
                current={settings.animation}
                choose={(animation) => handlers.onSetting({ animation })}
              />
              {activeAnimation ? (
                <SliderRow
                  id={`manga-reader-${activeAnimation}-duration`}
                  textId="mangaTools.reader.options.animation.duration"
                  params={{
                    name: t(ANIMATION_OPTIONS[activeAnimation].textId),
                  }}
                  readout={t(
                    "mangaTools.reader.options.animation.milliseconds",
                    { n: duration[activeAnimation] }
                  )}
                  min={ANIMATION_MIN_MS}
                  max={ANIMATION_MAX_MS}
                  step={ANIMATION_STEP_MS}
                  value={duration[activeAnimation]}
                  onChange={(value) =>
                    handlers.onSetting({
                      duration: { ...duration, [activeAnimation]: value },
                    })
                  }
                />
              ) : null}
            </div>
          </>
        ) : null}

        <hr className="manga-reader-divider" />
        <div className="manga-reader-group">
          <span className="manga-reader-group-label">
            {t("mangaTools.reader.options.autoplay")}
          </span>
          {screenMode ? (
            <SliderRow
              id="manga-reader-autoplay-interval"
              textId="mangaTools.reader.options.autoplay.interval"
              readout={t("mangaTools.reader.options.progress.seconds", {
                n: autoPlayInterval / SECOND_MS,
              })}
              min={AUTO_PLAY_INTERVAL_MIN_MS / SECOND_MS}
              max={AUTO_PLAY_INTERVAL_MAX_MS / SECOND_MS}
              step={AUTO_PLAY_INTERVAL_STEP_MS / SECOND_MS}
              value={autoPlayInterval / SECOND_MS}
              onChange={(seconds) =>
                handlers.onSetting({ autoPlayIntervalMs: seconds * SECOND_MS })
              }
            />
          ) : (
            <SliderRow
              id="manga-reader-autoscroll-speed"
              textId="mangaTools.reader.options.autoplay.speed"
              readout={t("mangaTools.reader.options.autoplay.pxPerSecond", {
                n: autoScrollSpeed,
              })}
              min={AUTO_SCROLL_SPEED_MIN}
              max={AUTO_SCROLL_SPEED_MAX}
              step={AUTO_SCROLL_SPEED_STEP}
              value={autoScrollSpeed}
              onChange={(speed) =>
                handlers.onSetting({ autoScrollSpeed: speed })
              }
            />
          )}
          <SwitchRow
            id="manga-reader-pause-on-interaction"
            textId="mangaTools.reader.options.autoplay.pauseOnInteraction"
            checked={settings.pauseOnInteraction}
            onChange={(pauseOnInteraction) =>
              handlers.onSetting({ pauseOnInteraction })
            }
          />
        </div>

        <hr className="manga-reader-divider" />
        <div className="manga-reader-group">
          <SwitchRow
            id="manga-reader-show-progress"
            textId="mangaTools.reader.options.progress.show"
            checked={settings.showProgress}
            onChange={(showProgress) => handlers.onSetting({ showProgress })}
          />
          {settings.showProgress ? (
            <>
              <SwitchRow
                id="manga-reader-show-marks"
                textId="mangaTools.reader.options.progress.marks"
                checked={settings.showChapterMarks}
                onChange={(showChapterMarks) =>
                  handlers.onSetting({ showChapterMarks })
                }
              />
              <SliderRow
                id="manga-reader-idle"
                textId="mangaTools.reader.options.progress.hideAfter"
                readout={
                  settings.progressIdleMs === PROGRESS_NEVER
                    ? t("mangaTools.reader.options.progress.never")
                    : t("mangaTools.reader.options.progress.seconds", {
                        n: settings.progressIdleMs / SECOND_MS,
                      })
                }
                min={0}
                max={IDLE_NEVER_STEP}
                step={1}
                value={idleStepOf(settings.progressIdleMs)}
                onChange={(step) =>
                  handlers.onSetting({ progressIdleMs: idleMsOf(step) })
                }
              />
            </>
          ) : null}
        </div>

        <hr className="manga-reader-divider" />
        <div className="manga-reader-group">
          <SwitchRow
            id="manga-reader-show-arrows"
            textId="mangaTools.reader.options.chrome.arrows"
            checked={settings.showArrows}
            onChange={(showArrows) => handlers.onSetting({ showArrows })}
          />
          <SelectRow
            id="manga-reader-header-mode"
            textId="mangaTools.reader.options.chrome.header"
            value={settings.headerMode}
            options={HEADER_MODE_OPTIONS}
            wide
            onChange={(headerMode) => handlers.onSetting({ headerMode })}
          />
          <SelectRow
            id="manga-reader-footer-mode"
            textId="mangaTools.reader.options.chrome.footer"
            value={settings.footerMode}
            options={FOOTER_MODE_OPTIONS}
            wide
            onChange={(footerMode) => handlers.onSetting({ footerMode })}
          />
        </div>

        <hr className="manga-reader-divider" />
        <div className="manga-reader-group">
          {WHEEL_CHORDS.map((chord) => (
            <SelectRow
              key={chord.id}
              id={chord.id}
              textId={chord.textId}
              value={settings.wheel[chord.gesture]}
              options={WHEEL_OPTIONS}
              onChange={(action) =>
                handlers.onSetting({
                  wheel: withWheelAction(settings.wheel, chord.gesture, action),
                })
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
