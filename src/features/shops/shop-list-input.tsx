/**
 * The Stash-style string list used by the shop form.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { Button, FormControl, Icon, cx, solidGlyph } from "@/native/stash";
import { nextRowId } from "./shop-draft";
import { moveItem } from "./shop-model";
import { useSortable } from "@/ui/use-sortable";
import { Tip } from "@/ui/tip";

/**
 * One string list, in Stash's `StringListInput` shape.
 *
 * The extra row at the end is the way in: typing into it makes a new entry, which
 * is exactly how Stash's own URL and alias lists are filled. `orderable` is false
 * where the order means nothing.
 *
 * @param props - Field configuration, values, errors and change callbacks
 * @returns The rendered string list element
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
  const [ids, setIds] = React.useState<string[]>(() =>
    Array.from({ length: props.values.length + 1 }, nextRowId)
  );

  const values = props.values.concat("");
  // Nothing to reorder with a single entry — the same rule Stash's own
  // `StringListInput` applies before it draws a handle.
  const orderable = props.orderable && props.values.length > 1;
  const gripIcon = solidGlyph("faGripVertical");
  const minusIcon = solidGlyph("faMinus");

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
            <Tip label={message}>
              <FormControl
                id={props.idPrefix + "-" + index}
                aria-label={props.label}
                className={cx("text-input", message && "is-invalid")}
                value={value}
                placeholder={last ? props.placeholder : undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setAt(index, e.currentTarget.value)
                }
                onBlur={() => {
                  if (!last && value.trim() === "") removeAt(index);
                }}
              />
            </Tip>
            <div className="manga-tools-shop-list-actions">
              {orderable && !last ? (
                <Button variant="secondary" className="drag-handle minimal">
                  <Icon icon={gripIcon} />
                </Button>
              ) : null}
              <Button
                variant="danger"
                size="sm"
                disabled={last}
                onClick={() => removeAt(index)}
              >
                <Icon icon={minusIcon} />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
