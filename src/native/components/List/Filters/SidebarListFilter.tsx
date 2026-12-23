/**
 * Copied from Stash, ui/v2.5/src/components/List/Filters/SidebarListFilter.tsx
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: imports from ../../../stash, ../../Shared/ClearableInput and
 * ../../../utils/keyboard; props are
 * typed plainly; `classnames` calls go through the bridge's `cx`; an option can
 * carry a `leading` element — the plugin's flags, chess pieces and its own mark
 * sit where Stash's rows draw nothing; the label is the inline truncated span
 * Stash draws, without its hover tooltip; the query field filters immediately,
 * with no 250ms debounce, because the plugin's candidates are already in
 * memory; the exclude button reads `actions.exclude_lowercase` through the
 * bridge rather than Stash's literal; and the outer `SidebarListFilter`
 * component is not copied: the plugin has its own section shell (the manga
 * mark in the heading, open state written to Stash's history state). The lists
 * and the rows are Stash's.
 *
 * @packageDocumentation
 */
import type { ReactElement, ReactNode, RefObject } from "react";
import {
  Button,
  Icon,
  React,
  cx,
  regularGlyph,
  solidGlyph,
  useIntl,
} from "@/native/stash";
import { ClearableInput } from "@/native/components/Shared/ClearableInput";
import { keyboardClickHandler } from "@/native/utils/keyboard";

interface ISelectedItem {
  className?: string;
  label: string;
  excluded?: boolean;
  onClick: () => void;
  leading?: ReactNode;
}

function SelectedItem({
  className,
  label,
  excluded = false,
  onClick,
  leading,
}: ISelectedItem): ReactElement {
  const [hovered, setHovered] = React.useState(false);
  const iconClassName = excluded ? "exclude-icon" : "include-button";
  const spanClassName = excluded
    ? "excluded-object-label"
    : "selected-object-label";
  const icon = hovered
    ? (regularGlyph("faTimesCircle") ?? solidGlyph("faTimesCircle"))
    : excluded
      ? solidGlyph("faTimesCircle")
      : solidGlyph("faCheckCircle");

  return (
    <li className={cx("selected-object", className)}>
      <a
        onClick={() => onClick()}
        onKeyDown={keyboardClickHandler(onClick)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        tabIndex={0}
      >
        <div className="label-group">
          <Icon className={`fa-fw ${iconClassName}`} icon={icon} />
          {leading ?? null}
          <span className={`TruncatedText inline ${spanClassName}`}>
            {label}
          </span>
        </div>
      </a>
    </li>
  );
}

function CandidateItem(props: {
  className?: string;
  onSelect: (exclude: boolean) => void;
  label: string;
  canExclude?: boolean;
  singleValue?: boolean;
  leading?: ReactNode;
}): ReactElement {
  const intl = useIntl();
  const singleValueClass = props.singleValue ? "single-value" : "";
  const includeIcon = (
    <Icon
      className={`fa-fw include-button ${singleValueClass}`}
      icon={solidGlyph("faPlus")}
    />
  );
  const excludeIcon = (
    <Icon
      className={`fa-fw exclude-icon ${singleValueClass}`}
      icon={solidGlyph("faMinus")}
    />
  );

  return (
    <li className={cx("unselected-object", props.className)}>
      <a
        onClick={() => props.onSelect(false)}
        onKeyDown={keyboardClickHandler(() => props.onSelect(false))}
        tabIndex={0}
      >
        <div className="label-group">
          {includeIcon}
          {props.leading ?? null}
          <span className="TruncatedText inline unselected-object-label">
            {props.label}
          </span>
        </div>
        <div>
          {props.canExclude ? (
            <Button
              onClick={(event: { stopPropagation(): void }) => {
                event.stopPropagation();
                props.onSelect(true);
              }}
              onKeyDown={(event: { stopPropagation(): void }) =>
                event.stopPropagation()
              }
              className="minimal exclude-button"
            >
              <span className="exclude-button-text">
                {intl.formatMessage({
                  id: "actions.exclude_lowercase",
                  defaultMessage: "exclude",
                })}
              </span>
              {excludeIcon}
            </Button>
          ) : null}
        </div>
      </a>
    </li>
  );
}

/**
 * One selectable option in a sidebar filter list.
 *
 * @typeParam T - The type of the option's value
 */
export type Option<T = unknown> = {
  /** Stable id used as the list key. */
  id: string;
  /** Extra class applied to the option's row. */
  className?: string;
  /** Value the option stands for. */
  value?: T;
  /** Text shown in the option's row. */
  label: string;
  /** Whether the option offers an exclude button; defaults to true. */
  canExclude?: boolean;
  /** A leading element drawn where Stash's rows draw nothing — see the header. */
  leading?: ReactNode;
};

/**
 * Renders the currently selected or excluded filter items.
 *
 * @param props - Selected items and the unselect handler
 * @returns The list of selected items, or null when there are none
 */
export function SelectedList(props: {
  items: Option[];
  onUnselect: (item: Option) => void;
  excluded?: boolean;
}): ReactElement | null {
  if (props.items.length === 0) return null;

  return (
    <ul className={cx("selected-list", { "excluded-list": props.excluded })}>
      {props.items.map((item) => (
        <SelectedItem
          key={item.id}
          className={item.className}
          label={item.label}
          excluded={props.excluded}
          leading={item.leading}
          onClick={() => props.onUnselect(item)}
        />
      ))}
    </ul>
  );
}

type Focus = [
  RefObject<HTMLInputElement | null>,
  (selectAll?: boolean) => void,
];

function QueryField(props: {
  focus: Focus;
  value: string;
  setValue: (value: string) => void;
  onEnter?: () => void;
}): ReactElement {
  const intl = useIntl();

  return (
    <ClearableInput
      focus={props.focus}
      value={props.value}
      setValue={props.setValue}
      placeholder={`${intl.formatMessage({
        id: "actions.search",
        defaultMessage: "Search",
      })}…`}
      onEnter={props.onEnter}
    />
  );
}

interface IQueryableProps {
  inputFocus?: Focus;
  query?: string;
  setQuery?: (query: string) => void;
  onEnter?: () => void;
}

/**
 * Renders the selectable and searchable candidate filter items.
 *
 * @param props - Candidate items, select handler and query controls
 * @returns The candidate list with its optional search field
 */
export function CandidateList(
  props: {
    items: Option[];
    onSelect: (item: Option, exclude: boolean) => void;
    canExclude?: boolean;
    singleValue?: boolean;
  } & IQueryableProps
): ReactElement {
  const showQueryField =
    props.inputFocus !== undefined &&
    props.query !== undefined &&
    props.setQuery !== undefined;

  return (
    <div className="queryable-candidate-list">
      {showQueryField ? (
        <QueryField
          focus={props.inputFocus!}
          value={props.query!}
          setValue={(value) => props.setQuery?.(value)}
          onEnter={props.onEnter}
        />
      ) : null}
      <ul>
        {props.items.map((item) => (
          <CandidateItem
            key={item.id}
            className={item.className}
            onSelect={(exclude) => props.onSelect(item, exclude)}
            label={item.label}
            canExclude={props.canExclude && (item.canExclude ?? true)}
            singleValue={props.singleValue}
            leading={item.leading}
          />
        ))}
      </ul>
    </div>
  );
}
