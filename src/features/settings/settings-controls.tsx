/**
 * The reusable rows of the plugin's settings page.
 *
 * @packageDocumentation
 */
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
 *
 * @param props - The component props, with the rows to wrap
 * @returns The fold-state provider element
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

/**
 * A muted note under a setting's description; its icon is decorative.
 *
 * @param props - The note's content
 * @returns The muted note element
 */
export function SettingNote(props: { children: ReactNode }) {
  return (
    <span className="d-block text-muted mt-1">
      <Icon icon={solidGlyph("faInfoCircle")} />
      {props.children}
    </span>
  );
}

/** One row's label and control cells, in Stash's `.setting` layout. */
function SettingRow(props: {
  heading: ReactNode;
  headingId?: string;
  subHeading?: ReactNode;
  controls: ReactNode;
}) {
  return (
    <div className="setting manga-tools-setting">
      <div>
        <h3 id={props.headingId}>{props.heading}</h3>
        {props.subHeading ? (
          <div className="sub-heading">{props.subHeading}</div>
        ) : null}
      </div>
      <div className="manga-tools-setting-controls">{props.controls}</div>
    </div>
  );
}

type Fold = {
  rowsId: string;
  open: boolean;
  toggle: () => void;
  setOpen: (open: boolean) => void;
};

function useFold(id: string): Fold {
  const folds = React.useContext(FoldContext);
  if (!folds) {
    throw new Error(
      "[mangaTools] foldable settings require SettingFoldProvider"
    );
  }
  return {
    rowsId: id + "-rows",
    open: folds.opened.has(id),
    toggle: () => folds.toggle(id),
    setOpen: (open: boolean) => folds.setOpened(id, open),
  };
}

/** The caret that folds a row's children; shared by switches and groups. */
function FoldButton(props: { fold: Fold; heading: string }) {
  return (
    <Button
      className="minimal setting-group-collapse-button"
      aria-expanded={props.fold.open}
      aria-controls={props.fold.rowsId}
      aria-label={props.heading}
      onClick={props.fold.toggle}
    >
      <Icon
        className="fa-fw"
        icon={solidGlyph(props.fold.open ? "faChevronUp" : "faChevronDown")}
      />
    </Button>
  );
}

/** The foldable children under a switch or group. */
function FoldRows(props: { fold: Fold; open: boolean; children?: ReactNode }) {
  if (!props.children) return null;
  return (
    <Collapse in={props.open} mountOnEnter unmountOnExit>
      <div id={props.fold.rowsId}>{props.children}</div>
    </Collapse>
  );
}

/**
 * One on/off setting, in Stash's `.setting` row layout.
 *
 * @param props - The switch row's id, text, value, change handler and optional extras
 * @returns The switch row element
 */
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
    <SettingRow
      heading={heading}
      subHeading={props.subHeading}
      controls={
        <>
          {props.leading}
          <FormSwitch
            id={props.id}
            checked={props.checked}
            disabled={props.disabled}
            onChange={() => {
              props.onChange(!props.checked);
            }}
          />
          <span className="manga-tools-setting-fold-slot">
            {props.trailing}
          </span>
        </>
      }
    />
  );
}

/**
 * A plain row that folds the rows under it. Like a switch's children, the
 * rows start folded and the caret toggles them.
 *
 * @param props - The group's id, heading and folded rows
 * @returns The foldable group element
 */
export function SettingGroup(props: {
  id: string;
  heading: string;
  children: ReactNode;
}) {
  const fold = useFold(props.id);

  return (
    <>
      <SettingRow
        headingId={props.id}
        heading={props.heading}
        controls={
          <span className="manga-tools-setting-fold-slot">
            <FoldButton fold={fold} heading={props.heading} />
          </span>
        }
      />
      <FoldRows fold={fold} open={fold.open}>
        {props.children}
      </FoldRows>
    </>
  );
}

/**
 * One single-choice setting: a `<select>` using Stash's `input-control` class,
 * matching the controls on Stash's own settings page. When the select owns rows
 * underneath it, `"off"` hides them and the caret folds them while another value
 * is active, matching a setting switch's children.
 *
 * @param props - The select row's id, text, value, options, change handler and optional child rows
 * @returns The select row element
 */
export function SelectSetting(props: {
  id: string;
  heading: string;
  subHeading?: ReactNode;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
  children?: ReactNode;
  /** Whether the rows under the select are active; defaults to true */
  active?: boolean;
}) {
  const fold = useFold(props.id);
  const hasChildren = !!props.children;
  const active = props.active ?? true;
  const rowsOpen = hasChildren && active && fold.open;

  const control = (
    <FormControl
      id={props.id}
      className="input-control"
      as="select"
      value={props.value}
      onChange={(e: { currentTarget: { value: string } }) => {
        fold.setOpen(true);
        props.onChange(e.currentTarget.value);
      }}
    >
      {props.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </FormControl>
  );

  const controls = hasChildren ? (
    <div className="manga-tools-setting-controls">
      {control}
      <span className="manga-tools-setting-fold-slot">
        {active ? <FoldButton fold={fold} heading={props.heading} /> : null}
      </span>
    </div>
  ) : (
    control
  );

  return (
    <>
      <SettingRow
        heading={props.heading}
        subHeading={props.subHeading}
        controls={controls}
      />
      <FoldRows fold={fold} open={rowsOpen}>
        {props.children}
      </FoldRows>
    </>
  );
}

/**
 * One multi-choice setting over Stash's react-select.
 *
 * @param props - The multi-select row's text, value, options and change handler
 * @returns The multi-select row element
 */
export function MultiSelectSetting(props: {
  inputId?: string;
  heading: string;
  subHeading?: string;
  placeholder: string;
  value: MangaToolsOption[];
  options: MangaToolsOption[];
  /**
   * Formats one option's label for display.
   *
   * @returns The node shown for the option
   */
  formatOptionLabel?: (option: MangaToolsOption) => ReactNode;
  onChange: (selected: MangaToolsOption[] | null) => void;
}) {
  const Select = resolveSelect();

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
 *
 * @param props - The switch row's id, text, value, change handler and folded children
 * @returns The switch row element with its foldable rows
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
  const fold = useFold(props.id);
  const rowsOpen = props.checked && fold.open;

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
          if (next) fold.setOpen(true);
          props.onChange(next);
        }}
        leading={props.leading}
        trailing={
          props.children && props.checked ? (
            <FoldButton fold={fold} heading={props.heading} />
          ) : null
        }
      />
      <FoldRows fold={fold} open={rowsOpen}>
        {props.children}
      </FoldRows>
    </>
  );
}

/**
 * One section of the page: an `h1` heading and a `.card` of rows, matching
 * Stash's settings sections. `.mk-settings-page` styles it in `settings.css`.
 *
 * @param props - The section's heading and rows
 * @returns The settings section element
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
