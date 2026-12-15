/** The reader's options panel: a React view of the reading settings. */
import { t } from "@/i18n";
import { cx, FormSwitch, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import {
  READING_MODES,
  WHEEL_ACTIONS,
  WHEEL_GESTURES,
  isWheelAction,
  withWheelAction,
} from "@/features/lightbox/input/wheel";
import type { MangaReaderSettings } from "@/features/lightbox/types";
import { PROGRESS_IDLE_MAX_MS, PROGRESS_NEVER } from "./progress";
import type { ChromeHandlers } from "./types";

type ReadingMode = (typeof READING_MODES)[number];
type WheelGesture = (typeof WHEEL_GESTURES)[number];

const READING_OPTIONS: Record<ReadingMode, { id: string; textId: string }> = {
  single: { id: "manga-reader-single-page", textId: "mangaReader.singlePage" },
  double: { id: "manga-reader-double-page", textId: "mangaReader.doublePage" },
  scroll: { id: "manga-reader-scroll", textId: "mangaReader.scrollMode" },
};

const READING_CHOICES = READING_MODES.map((mode) => ({
  ...READING_OPTIONS[mode],
  value: mode,
}));

const FADE_OPTIONS = [
  { id: "manga-reader-fade-off", textId: "mangaReader.fadeOff", value: false },
  { id: "manga-reader-fade-on", textId: "mangaReader.fade", value: true },
];

const WHEEL_CHORD_OPTIONS: Record<
  WheelGesture,
  { id: string; textId: string }
> = {
  plain: { id: "manga-reader-wheel", textId: "mangaReader.wheel" },
  shift: { id: "manga-reader-shift-wheel", textId: "mangaReader.wheelShift" },
  ctrl: { id: "manga-reader-ctrl-wheel", textId: "mangaReader.wheelCtrl" },
};

const WHEEL_CHORDS = WHEEL_GESTURES.map((gesture) => ({
  ...WHEEL_CHORD_OPTIONS[gesture],
  gesture,
}));

const WHEEL_WORDS = {
  off: "mangaReader.wheelOff",
  turn: "mangaReader.wheelTurn",
  zoom: "mangaReader.wheelZoom",
  scroll: "mangaReader.wheelScroll",
} as const;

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
  slider?: boolean;
}) {
  return (
    <div
      className={cx("manga-reader-row", {
        "manga-reader-row-slider": props.slider,
      })}
    >
      <label className="manga-reader-row-label" htmlFor={props.id}>
        {t(props.textId)}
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

function Help() {
  const icon = solidGlyph("faQuestionCircle");
  return (
    <span className="manga-reader-help">
      <button
        type="button"
        className="manga-reader-help-button"
        aria-label={t("mangaReader.perMode")}
      >
        {icon ? <Icon icon={icon} /> : "?"}
      </button>
      <span className="manga-reader-help-panel">
        {t("mangaReader.perMode")}
      </span>
    </span>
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

export function SettingsPanel(props: {
  settings: MangaReaderSettings;
  handlers: ChromeHandlers;
  open: boolean;
  panelRef: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const settings = props.settings;
  const handlers = props.handlers;
  const paired = settings.readingMode === "double";
  const screening = settings.readingMode !== "scroll";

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
      <div className="popover-header">{t("mangaReader.options")}</div>
      <div className="popover-body">
        <div className="form-group manga-reader-group">
          <div className="manga-reader-heading-line">
            <span className="manga-reader-group-label">
              {t("mangaReader.groupReading")}
            </span>
            <Help />
          </div>
          <Pair
            halves={READING_CHOICES}
            current={settings.readingMode}
            choose={(readingMode) => handlers.onSetting({ readingMode })}
          />
          {paired ? (
            <>
              <SwitchRow
                id="manga-reader-cover-alone"
                textId="mangaReader.coverAlone"
                checked={settings.coverAlone}
                onChange={(coverAlone) => handlers.onSetting({ coverAlone })}
              />
              <SwitchRow
                id="manga-reader-detect-spreads"
                textId="mangaReader.detectSpreads"
                checked={settings.detectSpreads}
                onChange={(detectSpreads) =>
                  handlers.onSetting({ detectSpreads })
                }
              />
              <SwitchRow
                id="manga-reader-offset"
                textId="mangaReader.offset"
                checked={settings.offset}
                onChange={(offset) => handlers.onOffset(offset)}
              />
            </>
          ) : null}
        </div>

        {screening ? (
          <>
            <hr className="manga-reader-divider" />
            <div className="form-group manga-reader-group">
              <span className="manga-reader-group-label">
                {t("mangaReader.groupAnimation")}
              </span>
              <Pair
                halves={FADE_OPTIONS}
                current={settings.fade}
                choose={(fade) => handlers.onSetting({ fade })}
              />
            </div>
          </>
        ) : null}

        <hr className="manga-reader-divider" />
        <div className="form-group manga-reader-group">
          <span className="manga-reader-group-label">
            {t("mangaReader.groupProgress")}
          </span>
          <SwitchRow
            id="manga-reader-show-progress"
            textId="mangaReader.showProgress"
            checked={settings.showProgress}
            onChange={(showProgress) => handlers.onSetting({ showProgress })}
          />
          {settings.showProgress ? (
            <>
              <SwitchRow
                id="manga-reader-show-marks"
                textId="mangaReader.showChapterMarks"
                checked={settings.showChapterMarks}
                onChange={(showChapterMarks) =>
                  handlers.onSetting({ showChapterMarks })
                }
              />
              <Row
                id="manga-reader-idle"
                textId="mangaReader.progressIdle"
                slider
                control={
                  <span className="manga-reader-readout">
                    {settings.progressIdleMs === PROGRESS_NEVER
                      ? t("mangaReader.never")
                      : t("mangaReader.seconds", {
                          n: settings.progressIdleMs / 1000,
                        })}
                  </span>
                }
              />
              <input
                type="range"
                className="custom-range"
                id="manga-reader-idle"
                min="0"
                max={String(IDLE_NEVER_STEP)}
                step="1"
                value={String(idleStepOf(settings.progressIdleMs))}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  handlers.onSetting({
                    progressIdleMs: idleMsOf(Number(e.currentTarget.value)),
                  })
                }
              />
            </>
          ) : null}
        </div>

        <hr className="manga-reader-divider" />
        <div className="form-group manga-reader-group">
          <span className="manga-reader-group-label">
            {t("mangaReader.groupWheel")}
          </span>
          {WHEEL_CHORDS.map((chord) => (
            <Row
              key={chord.id}
              id={chord.id}
              textId={chord.textId}
              control={
                <select
                  className="form-control btn-secondary manga-reader-select"
                  id={chord.id}
                  value={settings.wheel[chord.gesture]}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    const value = e.currentTarget.value;
                    if (!isWheelAction(value)) return;
                    handlers.onSetting({
                      wheel: withWheelAction(
                        settings.wheel,
                        chord.gesture,
                        value
                      ),
                    });
                  }}
                >
                  {WHEEL_ACTIONS.map((action) => (
                    <option key={action} value={action}>
                      {t(WHEEL_WORDS[action])}
                    </option>
                  ))}
                </select>
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
