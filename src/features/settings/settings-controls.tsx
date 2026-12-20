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
import { HelpIcon } from "./settings-help";
import type { HelpExample } from "./settings-help";

const SELECT_COMPONENTS = { IndicatorSeparator: () => null };

type FoldContextValue = {
  /** Ids whose rows are unfolded; every switch starts folded. */
  opened: Set<string>;
  setOpened: (id: string, opened: boolean) => void;
  toggle: (id: string) => void;
};

const FoldContext = React.createContext<FoldContextValue | null>(null);

/**
 * Remembers each switch's fold state for as long as the settings page is open.
 * Every switch starts folded, and a collapsed parent unmounts its child
 * switches, so remembered choices must survive until the page unmounts.
 */
export function SettingFoldProvider(props: { children: ReactNode }) {
  const [opened, setOpenedState] = React.useState(() => new Set<string>());

  function setOpened(id: string, open: boolean) {
    setOpenedState((current) => {
      if (current.has(id) === open) return current;
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggle(id: string) {
    setOpenedState((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <FoldContext.Provider value={{ opened, setOpened, toggle }}>
      {props.children}
    </FoldContext.Provider>
  );
}

/** A muted note under a setting's description; its icon is decorative. */
export function SettingNote(props: { children: ReactNode }) {
  return (
    <span className="d-block text-muted mt-1">
      <Icon icon={solidGlyph("faInfoCircle")} />
      {props.children}
    </span>
  );
}

/** One on/off setting, in Stash's `.setting` row layout. */
export function BooleanSetting(props: {
  id: string;
  heading: string;
  /** The description — a string, or a string with a note set off inside it */
  subHeading?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** The "?" help button's wording and example to open */
  help?: { text: string; example: HelpExample };
  /** A control before the switch in the same cell */
  leading?: ReactNode;
  /** A control after the switch in the same cell; the slot always occupies space */
  trailing?: ReactNode;
}) {
  // A plain string when no help icon is attached, so the h3 text stays a string.
  const heading = props.help ? (
    <>
      {props.heading}
      <HelpIcon text={props.help.text} example={props.help.example} />
    </>
  ) : (
    props.heading
  );

  return (
    <div className="setting manga-tools-setting">
      <div>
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
 * One single-choice setting: a `<select>` using Stash's `input-control` class,
 * matching the controls on Stash's own settings page.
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
 * A switch with rows rendered only while it is on. The rows start folded, keep
 * their values while hidden, and the caret folds them while the switch stays
 * on. They are siblings rather than `.setting-group`, so every row stays flush
 * with the switch row.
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

  const folds = React.useContext(FoldContext);
  if (!folds) {
    throw new Error("[mangaTools] SettingSwitch requires SettingFoldProvider");
  }

  const rowsOpen = props.checked && folds.opened.has(props.id);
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
        onChange={(next) => {
          if (next) folds.setOpened(props.id, true);
          props.onChange(next);
        }}
        leading={props.leading}
        trailing={
          caret ? (
            <Button
              className="minimal setting-group-collapse-button"
              aria-expanded={rowsOpen}
              aria-controls={rowsId}
              aria-label={props.heading}
              onClick={() => folds.toggle(props.id)}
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
 * One section of the page: an `h1` heading and a `.card` of rows, matching
 * Stash's settings sections. `.mk-settings-page` styles it in `settings.css`.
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
