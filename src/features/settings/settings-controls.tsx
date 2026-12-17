/** The reusable rows of the plugin's settings page. */
import { React } from "@/ui/react";
import type { ReactNode } from "react";
import {
  Button,
  Collapse,
  FormControl,
  FormSwitch,
  Icon,
  resolveSelect,
  solidGlyph,
} from "@/native/stash";
import type { MangaToolsOption } from "@/core/plugin-api";

const SELECT_COMPONENTS = { IndicatorSeparator: () => null };
import { HelpIcon } from "./settings-help";
import type { HelpExample } from "./settings-help";

/**
 * A remark under a setting's description: the next line of Stash's own
 * sub-heading, muted with Bootstrap's text utility. Stash's settings page has no
 * callout of its own, so the note stays in the native description's typography
 * and lets the active theme colour it instead of carrying colours of its own.
 *
 * The icon is decorative, so when the library has no glyph for it the line is
 * drawn without one rather than with a stand-in letter — unlike the "?" that
 * opens a help panel, where the glyph *is* the affordance.
 */
export function SettingNote(props: { children: ReactNode }) {
  return (
    <span className="d-block text-muted mt-1">
      <Icon icon={solidGlyph("faInfoCircle")} />
      {props.children}
    </span>
  );
}

/**
 * One on/off setting, laid out exactly like Stash's own BooleanSetting
 * (Settings/Inputs.tsx): a `.setting` row with the heading on the left and the
 * switch pushed to the right by Stash's own CSS.
 */
export function BooleanSetting(props: {
  id: string;
  heading: string;
  /** The description — a string, or a string with a note set off inside it */
  subHeading?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /**
   * The "?" beside the heading: the wording it is named by, and which part of the
   * example card it opens. One prop rather than two, so that a help icon cannot
   * be drawn with nothing to show.
   */
  help?: { text: string; example: HelpExample };
  /**
   * A control before the switch in the same cell (a dialog button, as
   * discoverLite puts its provider settings button beside the select).
   */
  leading?: ReactNode;
  /**
   * A control after the switch in the same cell (the fold caret of a switch
   * whose rows can be folded while the switch is on). The slot is drawn whether
   * or not this is present, so every switch lines up across rows.
   */
  trailing?: ReactNode;
}) {
  // A plain string when nothing hangs off it — see the note on the h3 below.
  const heading = props.help ? (
    <>
      {props.heading}
      <HelpIcon text={props.help.text} example={props.help.example} />
    </>
  ) : (
    props.heading
  );

  return (
    // `manga-tools-setting` marks the plugin's own two-column rows; the Stash
    // baseline shapes them, and the plugin adds the discoverLite-style label and
    // control columns and the shared switch/fold cell.
    <div className="setting manga-tools-setting">
      <div>
        {/* The heading is a plain string when nothing hangs off it — a heading that
            is an array with a null in it is a different shape to every other one on
            the page, and to anything reading the text of one. */}
        <h3>{heading}</h3>
        {props.subHeading ? (
          <div className="sub-heading">{props.subHeading}</div>
        ) : null}
      </div>
      <div className="manga-tools-setting-controls">
        {props.leading}
        <FormSwitch
          id={props.id}
          checked={props.checked}
          disabled={props.disabled}
          onChange={() => {
            props.onChange(!props.checked);
          }}
        />
        <span className="manga-tools-setting-fold-slot">{props.trailing}</span>
      </div>
    </div>
  );
}

/**
 * One single-choice setting, laid out exactly like a BooleanSetting: the heading on
 * the left, and the control where the switch sits in the row beside it.
 *
 * A `<select>` rather than a pair of buttons: Stash's own single-choice settings are
 * drawn this way (`SelectSetting` in Settings/Inputs.tsx), with the same
 * `input-control` class, and the row's right-hand column is already where a control
 * goes — so this reads as one more row of the page rather than as a control bolted
 * onto it. The class is Stash's, not this plugin's: the box has to look like every
 * other control on the page, including its focus ring.
 */
export function SelectSetting(props: {
  id: string;
  heading: string;
  subHeading?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="setting manga-tools-setting">
      <div>
        <h3>{props.heading}</h3>
        {props.subHeading ? (
          <div className="sub-heading">{props.subHeading}</div>
        ) : null}
      </div>
      <div>
        <FormControl
          id={props.id}
          className="input-control"
          as="select"
          value={props.value}
          onChange={(e: { currentTarget: { value: string } }) => {
            props.onChange(e.currentTarget.value);
          }}
        >
          {props.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FormControl>
      </div>
    </div>
  );
}

/** One multi-choice setting over Stash's react-select. */
export function MultiSelectSetting(props: {
  inputId?: string;
  heading: string;
  subHeading?: string;
  placeholder: string;
  value: MangaToolsOption[];
  options: MangaToolsOption[];
  formatOptionLabel?: (option: MangaToolsOption) => ReactNode;
  onChange: (selected: MangaToolsOption[] | null) => void;
}) {
  const Select = resolveSelect();
  if (!Select) return null;

  return (
    <div className="setting manga-tools-settings">
      <div className="manga-tools-settings-block">
        <h3>{props.heading}</h3>
        <div className="sub-heading">{props.subHeading}</div>
        <div className="manga-tools-settings-control">
          <Select
            className="manga-tools-settings-select"
            classNamePrefix="react-select"
            inputId={props.inputId}
            isMulti
            isClearable
            menuPlacement="auto"
            placeholder={props.placeholder}
            value={props.value}
            options={props.options}
            formatOptionLabel={props.formatOptionLabel}
            components={SELECT_COMPONENTS}
            onChange={props.onChange}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * A switch and the rows that only mean anything under it.
 *
 * The rows are *rendered* only while the switch is on — what a reader has not
 * turned on is not on the page — and that is deliberately the only thing the
 * switch does to them. Nothing here writes their values: a feature turned off and
 * on again comes back with the settings it had, which is the same promise the four
 * field switches make about the field values. The fold itself is Bootstrap's
 * `Collapse`, the component Stash's own settings and discoverLite's settings
 * folds use, so the transition is the host library's rather than a plugin
 * animation.
 *
 * The rows are drawn as siblings of the switch, **not** wrapped in Stash's
 * `.setting-group`: that class indents everything after its first row, and this
 * page draws one flat list — a row under a switch is its own row, at the same
 * left edge and in the same size as the switch above it. The caret in the
 * switch's cell folds them while the switch stays on; turning the switch off
 * hides them whatever the fold was, and turning it on again opens them.
 */
export function SettingSwitch(props: {
  id: string;
  heading: string;
  subHeading?: ReactNode;
  help?: { text: string; example: HelpExample };
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** A control before the switch in the same cell */
  leading?: ReactNode;
  /** The rows under it, drawn only while `checked` */
  children?: ReactNode;
}) {
  const rowsId = props.id + "-rows";

  // Folding is a view choice while the switch is on; turning it off hides the
  // rows whatever the fold was, and turning it on again opens them.
  const [folded, setFolded] = React.useState(false);
  React.useEffect(() => {
    if (props.checked) setFolded(false);
  }, [props.checked]);

  const rowsOpen = props.checked && !folded;
  const caret =
    props.children && props.checked
      ? solidGlyph(rowsOpen ? "faChevronUp" : "faChevronDown")
      : null;

  return (
    <>
      <BooleanSetting
        id={props.id}
        heading={props.heading}
        subHeading={props.subHeading}
        help={props.help}
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onChange}
        leading={props.leading}
        trailing={
          caret ? (
            <Button
              className="minimal setting-group-collapse-button"
              aria-expanded={rowsOpen}
              aria-controls={rowsId}
              aria-label={props.heading}
              onClick={() => setFolded((value) => !value)}
            >
              <Icon className="fa-fw" icon={caret} />
            </Button>
          ) : null
        }
      />
      {props.children ? (
        <Collapse in={rowsOpen} mountOnEnter unmountOnExit>
          <div id={rowsId}>{props.children}</div>
        </Collapse>
      ) : null}
    </>
  );
}

/**
 * One section of the page: a heading, and Stash's own Card of rows under it.
 *
 * The shape is Stash's Settings page — `setting-section` > `Card` > `setting`
 * rows — copied the way the sibling plugin copies it, because a plugin's own
 * page does not load the settings route's stylesheet (`Settings/styles.scss`).
 * The rules that shape the rows travel in this plugin's stylesheet under
 * `.mk-settings-page`; see the top of `settings.css`.
 *
 * The heading is an `h1`, at the 2rem the stylesheet gives it, because that is
 * what a section heading is on that page and this page is nothing but sections.
 *
 * Pattern from stashDiscoverLite's `features/settings/fields/setting-section.tsx`.
 */
export function SettingSection(props: {
  heading: string;
  children: ReactNode;
}) {
  return (
    <div className="setting-section">
      <h1>{props.heading}</h1>
      <div className="card">{props.children}</div>
    </div>
  );
}
