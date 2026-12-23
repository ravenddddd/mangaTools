/**
 * The shop icon at the head of a link row in Stash's edit form.
 *
 * The URL field is Stash's own and is **not a patchable component** (URLField /
 * StringListInput carry no PatchComponent), so this is DOM work: a hidden node
 * mounted inside the form, from which the effect finds the form and decorates
 * its `.input-group` rows. Rows are identified by Stash's scrape button — the
 * one thing a URL row has that a plain text row does not. Each head is rendered
 * by a small React root into a host inserted at the front of its row; the
 * controller still finds the rows and their inputs around Stash's markup.
 *
 * Two events matter and they are different:
 *   - rows are added and removed by React (the add-link button), which is a DOM
 *     mutation — hence the observer;
 *   - the input's *value* changes without a mutation (React writes the property),
 *     hence the capture `input` listener.
 *
 * Every write is guarded by a comparison, the same discipline as every other DOM
 * pass in this plugin: an insertion that the observer sees must not insert again,
 * or the two answer each other forever. Removing is guarded too.
 *
 * The head draws the shop's own icon: the same `ShopIcon` the badges in the
 * manga info block use (a built-in favicon, an uploaded image or a letter).
 *
 * @packageDocumentation
 */
import { flushSyncWork, mountRoot, React, type ReactRoot } from "@/ui/react";
import type { Shop } from "./shop-model";
import { ShopIcon, shopOf } from "./shops";
import { settings } from "@/core/settings";
import { useGlobalVersion } from "@/core/store";

const PREFIX = "manga-tools-shop-prefix";

interface ShopHead {
  key: string;
  shop: Shop;
  title: string;
}

interface HeadEntry {
  root: ReactRoot;
  head?: ShopHead;
}

const roots = new Map<HTMLElement, HeadEntry>();

/** The prefix host that is this group's own direct child, if there is one. */
function ownPrefix(group: HTMLElement): HTMLElement | null {
  for (let i = 0; i < group.children.length; i++) {
    const child = group.children[i] as HTMLElement;
    if (child.classList?.contains(PREFIX)) return child;
  }
  return null;
}

/** The head, as it should be for one row, or null when there should be none. */
function headFor(input: HTMLInputElement): ShopHead | null {
  const found = shopOf(input.value || "");
  if (!found) return null;

  return {
    // The shop's name is its identity — there is no id. It is only used to tell
    // "already the right head" from "a different shop", so a rename simply
    // rewrites the attribute on the next pass.
    key: found.shop.name,
    shop: found.shop,
    title: found.shop.name + (found.code ? " · " + found.code : ""),
  };
}

function sameHead(a: ShopHead | undefined, b: ShopHead): boolean {
  return (
    a !== undefined &&
    a.key === b.key &&
    a.title === b.title &&
    a.shop === b.shop
  );
}

function ShopHeadView(props: { head: ShopHead }) {
  const { head } = props;
  return (
    <span className="input-group-text" title={head.title}>
      <ShopIcon shop={head.shop} alt={head.title} />
    </span>
  );
}

function removeHead(host: HTMLElement): void {
  const entry = roots.get(host);
  roots.delete(host);
  host.remove();
  entry?.root.unmount();
}

function pruneRoots(): void {
  if (roots.size === 0) return;
  for (const host of roots.keys()) {
    if (!host.isConnected) removeHead(host);
  }
}

/**
 * Decorates every recognised URL row in a form. Idempotent: with the right head
 * already in place it writes nothing.
 *
 * Exported for the unit tests, which drive it against the DOM stub.
 *
 * @param form - The form whose URL rows are decorated.
 * @param sync - Whether each new head is rendered synchronously.
 */
export function decorateShopUrls(form: Element, sync = true): void {
  pruneRoots();
  if (!form.isConnected || !settings.shopLinks) return;

  const groups = form.querySelectorAll(".input-group");
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i] as HTMLElement;
    if (!group.querySelector(".scrape-url-button")) continue;

    const input = group.querySelector("input") as HTMLInputElement | null;
    if (!input) continue;

    const want = headFor(input);
    const current = ownPrefix(group);

    if (!want) {
      if (current) removeHead(current);
      continue;
    }

    let host = current;
    let entry = host ? roots.get(host) : undefined;
    if (host && !entry) {
      removeHead(host);
      host = null;
    }
    if (!host) {
      host = document.createElement("div");
      host.className = "input-group-prepend " + PREFIX;
      const root = mountRoot(host);
      entry = { root };
      roots.set(host, entry);
      group.insertBefore(host, group.children[0] || null);
    }

    if (!entry) continue;
    if (sameHead(entry.head, want)) continue;
    // **The whole head's state is compared, not the shop alone.** The title
    // carries the product code, so a link changed to another product of the
    // same shop changes nothing in `data-shop` and everything the reader sees
    // on hover.
    entry.head = want;
    if (host.getAttribute("data-shop") !== want.key) {
      host.setAttribute("data-shop", want.key);
    }
    const draw = () => entry?.root.render(<ShopHeadView head={want} />);
    if (sync) flushSyncWork(draw);
    else draw();
  }
}

/**
 * Watches a form for the three ways its link rows can change, and calls `run`.
 *
 * - rows added or removed: React, a child-list mutation — the observer;
 * - the input's value rewritten in place: React writes the property, which
 *   dispatches no native event — the capture `input` (and `change`, for a
 *   rewrite that lands on blur);
 * - **a drag-reorder**: Stash's `StringListInput` keys its rows by index, so a
 *   dragged row swaps its input's value with its neighbour's, in place. That is
 *   neither a child-list mutation nor an `input` event — `dragend`/`drop` are
 *   what bring the decorator back. Without them both rows keep the head of the
 *   URL that used to be there.
 *
 * Published for the test; `ShopUrlHeads` is the only production caller.
 *
 * @param form - The form to watch for changes.
 * @param run - Called whenever the form's link rows may have changed.
 * @returns A function that stops watching the form
 */
export function watchShopUrls(form: Element, run: () => void): () => void {
  const observer =
    typeof MutationObserver === "function" ? new MutationObserver(run) : null;
  observer?.observe(form, { childList: true, subtree: true });

  const events = ["input", "change", "drop", "dragend"];
  for (const name of events) form.addEventListener(name, run, true);

  return () => {
    observer?.disconnect();
    for (const name of events) form.removeEventListener(name, run, true);
  };
}

/**
 * Mounts the decorator for the form it is rendered into.
 *
 * Rendered from the `CustomFieldsInput` patch, **only on a gallery marked as
 * manga** — that component is Stash's shared one, and every entity's edit form
 * renders it, so the gate is at the mount (see the patch). Whether anything is
 * drawn at all is the shop setting's.
 *
 * @returns The hidden span that mounts the decorator in its enclosing form
 */
export function ShopUrlHeads() {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  useGlobalVersion();
  const shopLinks = settings.shopLinks;
  const shops = settings.shops;

  React.useEffect(() => {
    if (!shopLinks || !ref.current) return;
    const form = ref.current.closest("form");
    if (!form) return;

    const run = () => decorateShopUrls(form, false);
    run();

    const stop = watchShopUrls(form, run);

    return () => {
      stop();
      // The form is going away with us; taking our heads out keeps a form that
      // somehow outlives the block from carrying stale icons.
      const heads = form.querySelectorAll("." + PREFIX);
      for (let i = 0; i < heads.length; i++) {
        removeHead(heads[i] as HTMLElement);
      }
    };
  }, [shopLinks, shops]);

  return <span ref={ref} hidden />;
}

// Exported for the unit tests, which drive them against the DOM stub — and the
// component itself, because where it is mounted is a render decision, visible
// only as an element in the tree.
