/** The Stash-style string list used by the shop form. */
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import { nextRowId } from "./shop-draft";
import { moveItem } from "./shop-model";
import { useSortable } from "./use-sortable";

const PluginApi = requirePluginApi();

/** A counter for tooltip ids: react-bootstrap wants one, and it must be unique. */
let tipSeq = 0;

/**
 * A Bootstrap tooltip around its trigger.
 *
 * Nothing to fall back to: `OverlayTrigger` and `Tooltip` come from the same
 * react-bootstrap module as the Button and Modal this dialog cannot draw without,
 * so a Stash that has those has these. (The unit tests' stand-in has neither, so
 * the guard below draws the bare trigger there.)
 */
export function WithTip(props: { text: string; children: React.ReactNode }) {
  const Bootstrap = PluginApi.libraries.Bootstrap;
  const Overlay = Bootstrap ? Bootstrap.OverlayTrigger : null;
  const Tooltip = Bootstrap ? Bootstrap.Tooltip : null;

  if (!Overlay || !Tooltip || !props.text) return <>{props.children}</>;

  tipSeq += 1;
  return (
    <Overlay
      placement="top"
      overlay={<Tooltip id={"manga-tools-tip-" + tipSeq}>{props.text}</Tooltip>}
    >
      {props.children as never}
    </Overlay>
  );
}

/**
 * One string list, in Stash's `StringListInput` shape.
 *
 * The extra row at the end is the way in: typing into it makes a new entry, which
 * is exactly how Stash's own URL and alias lists are filled. `orderable` is false
 * where the order means nothing.
 */
export function ListInput(props: {
  /** Prefix for each row's id — one control per row, so one id per row */
  idPrefix: string;
  /** The field's name, for each row's accessible name */
  label: string;
  values: string[];
  placeholder: string;
  orderable: boolean;
  /** Message per row, "" for none; `values.length` is the trailing empty row */
  errors: string[];
  onChange: (next: string[]) => void;
  /** Called when a row is edited, for the touched-gating */
  onEdit?: () => void;
}) {
  const Bootstrap = PluginApi.libraries.Bootstrap;
  const Button = Bootstrap ? Bootstrap.Button : null;
  const Form = Bootstrap ? Bootstrap.Form : null;
  const Control = Form ? Form.Control : null;

  const idsState = React.useState<string[]>(() =>
    Array.from({ length: props.values.length + 1 }, nextRowId)
  );
  const ids = idsState[0];
  const setIds = idsState[1];

  const values = props.values.concat("");
  // Nothing to reorder with a single entry — the same rule Stash's own
  // `StringListInput` applies before it draws a handle.
  const orderable = props.orderable && props.values.length > 1;

  const listRef = useSortable({
    items: props.values,
    handle: ".drag-handle",
    draggable: ".manga-tools-shop-list-row:not(.is-trailing)",
    onChange(from, to, current) {
      const target = Math.min(to, current.length - 1);
      const next = moveItem(current, from, target, from < target);
      setIds((ids) => {
        const realIds = moveItem(
          ids.slice(0, current.length),
          from,
          target,
          from < target
        );
        return [...realIds, ids[current.length]];
      });
      props.onChange(next);
    },
  });

  const setAt = (index: number, value: string) => {
    const next = props.values.slice();
    if (index === props.values.length) {
      if (value.trim() === "") return;
      next.push(value);
      setIds((current) => current.concat(nextRowId()));
    } else {
      next[index] = value;
    }
    props.onChange(next);
    if (props.onEdit) props.onEdit();
  };

  const removeAt = (index: number) => {
    const next = props.values.slice();
    next.splice(index, 1);
    setIds((current) => current.filter((_, i) => i !== index));
    props.onChange(next);
    if (props.onEdit) props.onEdit();
  };

  return (
    <div className="manga-tools-shop-list" ref={listRef}>
      {values.map((value, index) => {
        const last = index === values.length - 1;
        const message = props.errors[index] || "";

        return (
          <div
            className={
              "manga-tools-shop-list-row" + (last ? " is-trailing" : "")
            }
            key={ids[index]}
          >
            <WithTip text={message}>
              {Control ? (
                <Control
                  id={props.idPrefix + "-" + index}
                  aria-label={props.label}
                  className={"text-input" + (message ? " is-invalid" : "")}
                  value={value}
                  placeholder={last ? props.placeholder : undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setAt(index, e.currentTarget.value)
                  }
                  onBlur={() => {
                    if (
                      !last &&
                      value.trim() === "" &&
                      index < props.values.length
                    ) {
                      removeAt(index);
                    }
                  }}
                />
              ) : null}
            </WithTip>
            <div className="manga-tools-shop-list-actions">
              {Button && orderable && !last ? (
                <Button variant="secondary" className="drag-handle minimal">
                  <PluginApi.components.Icon
                    icon={
                      PluginApi.libraries.FontAwesomeSolid
                        ? PluginApi.libraries.FontAwesomeSolid.faGripVertical
                        : undefined
                    }
                  />
                </Button>
              ) : null}
              {Button ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={last}
                  onClick={() => removeAt(index)}
                >
                  <PluginApi.components.Icon
                    icon={
                      PluginApi.libraries.FontAwesomeSolid
                        ? PluginApi.libraries.FontAwesomeSolid.faMinus
                        : undefined
                    }
                  />
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
