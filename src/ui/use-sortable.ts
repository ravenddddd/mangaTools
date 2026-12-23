/**
 * One SortableJS drag list attached to a handle inside the surface.
 *
 * @packageDocumentation
 */
import Sortable from "sortablejs";
import { React } from "./react";

interface SortableListOptions<T> {
  items: T[];
  handle: string;
  draggable?: string;
  onStart?: () => void;
  onChange: (from: number, to: number, items: T[]) => void;
}

/**
 * Attaches a SortableJS drag list to a returned container ref.
 *
 * @typeParam T - The list item type
 * @param options - The list items, handle selector and change callbacks
 * @returns A ref to attach to the list container
 */
export function useSortable<T>(
  options: SortableListOptions<T>
): React.MutableRefObject<HTMLDivElement | null> {
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const itemsRef = React.useRef(options.items);
  itemsRef.current = options.items;
  const latest = React.useRef(options);
  latest.current = options;

  React.useEffect(() => {
    const host = listRef.current;
    if (!host) return;
    const { handle, draggable } = latest.current;
    const sorter = Sortable.create(host, {
      handle,
      // Sortable fills missing options from its defaults, but an explicit
      // `draggable: undefined` overrides its default selector.
      ...(draggable ? { draggable } : {}),
      animation: 150,
      ghostClass: "manga-tools-sortable-ghost",
      chosenClass: "manga-tools-sortable-chosen",
      onStart() {
        latest.current.onStart?.();
      },
      onEnd(event) {
        const from = event.oldIndex;
        const to = event.newIndex;
        if (from === undefined || to === undefined || from === to) return;
        if (from < 0 || from >= itemsRef.current.length) return;
        latest.current.onChange(from, to, itemsRef.current);
      },
    });
    return () => sorter.destroy();
  }, []);

  return listRef;
}
