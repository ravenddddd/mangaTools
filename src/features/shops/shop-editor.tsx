/**
 * The settings page's shop editor: a row, and the dialog behind it.
 *
 * **The list is data.** The plugin ships four presets (see BUILTIN_SHOPS), and
 * this dialog is where a library changes them: rename a shop, add or remove the
 * domains a link may live on, add the patterns that read its product code, pick
 * an icon. What it edits is a **draft** — the list in force (`settings.shops`) is
 * replaced only when Save is pressed, so Cancel really cancels and a half-typed
 * shop never changes what the edit form recognises.
 *
 * **Identity is the name.** Two shops may not share a name, and no domain may be
 * used twice; those two rules are what the dialog checks, and also what decides
 * whether a built-in can be added again — a preset that keeps a name or a domain
 * in use is greyed out, because adding it would break the same rule the form
 * checks. There is no id to store: an edited preset simply stops matching its
 * preset, and the preset becomes addable again.
 *
 * **The two list fields are Stash's own `StringListInput`, reproduced.** That
 * component is not exposed to plugins, so this is its markup (an `input-group`
 * per row, a grip, a danger minus, and an empty row at the end to type into) with
 * Bootstrap's controls. The order matters for the patterns — the first that
 * captures wins — and is meaningless for the domains, which is why only the
 * patterns carry a drag handle.
 *
 * **Errors follow Stash's forms**: `is-invalid` on the control and a message
 * under it, shown once the field has been touched or Save has been pressed; Save
 * is disabled while any error stands.
 */
import { emit } from "@/core/store";
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { requirePluginApi } from "@/core/plugin-api";
import {
  draftOf,
  issuesOf,
  rowHasIssues,
  rowOf,
  type DraftRow,
} from "./shop-draft";
export { issuesOf } from "./shop-draft";
import { ShopIcon, pickIcon } from "./shop-icons";
import { AddShopMenu, ShopForm } from "./shop-form";
import { useIntl } from "@/native/stash";
import { settings } from "@/core/settings";
import {
  domainOwner,
  moveItem,
  nameTaken,
  normalizeDomain,
  type Shop,
} from "./shop-model";

const PluginApi = requirePluginApi();

// The classic JSX transform compiles every element to React.createElement, which
// resolves to this binding; the hooks below use it explicitly as well.
const React = PluginApi.React;

/**
 * The dialog: the list, the expanded form, the add menu and the footer.
 *
 * Rendered only while open (see ShopsSetting), so the draft is taken once, at
 * mount — `useState`'s initialiser is the copy.
 *
 * **Rows carry an id of their own.** An index is not an identity: deleting one
 * row would move every later row's "touched" mark onto its neighbour, so an
 * error could appear on a row nobody has edited — or not appear on the one that
 * has it. The open row and the row being dragged are named the same way.
 */
export function ShopDialog(props: {
  onClose: () => void;
  onSave: (shops: Shop[]) => void;
}) {
  const intl = useIntl();
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const rowsState = React.useState<DraftRow[]>(() =>
    draftOf(settings.shops).map(rowOf)
  );
  const rows = rowsState[0];
  const setRows = rowsState[1];

  const openState = React.useState("");
  const open = openState[0];
  const setOpen = openState[1];

  const touchState = React.useState<{ [id: string]: boolean }>({});
  const touch = touchState[0];
  const setTouch = touchState[1];

  const attemptState = React.useState(false);
  const attempted = attemptState[0];
  const setAttempted = attemptState[1];

  const dragState = React.useState("");
  const dragRow = dragState[0];
  const setDragRow = dragState[1];

  /**
   * Where a drop would land: the row it is on, and which side of its middle.
   *
   * **Reordering happens on drop, not on every drag-over.** Moving the dragged
   * element in the DOM mid-drag makes the browser re-aim the drag at the element
   * now under the pointer, which is the row that just moved — so the list swaps
   * and swaps back on alternate events, and the rows flicker. A thin line over
   * the row that would be split is the whole of the feedback now; the list moves
   * once, when the drop arrives.
   */
  const dropState = React.useState<{ id: string; after: boolean } | null>(null);
  const drop = dropState[0];
  const setDrop = dropState[1];

  /**
   * Set while a row is being dragged, so the click that ends the drag does not
   * open the form. Cleared on the next mouse-down: the press that begins a drag
   * is also a mouse-down on the row, and it comes before `dragstart`, so a real
   * click after a drag clears the flag before the click itself is looked at.
   */
  const afterDrag = React.useRef(false);

  /** The entry elements, by row id, so a newly opened form can be scrolled to. */
  const entries = React.useRef<{ [id: string]: HTMLElement | null }>({});

  const shops = rows.map((row) => row.shop);
  const issues = shops.map((_shop, index) =>
    issuesOf(shops, index, intl.locale)
  );
  const invalid = issues.some(rowHasIssues);

  // A form that opens at the end of a long list is off the screen; a form that
  // opens on a row the reader just clicked is already in view, and `nearest`
  // then does nothing.
  React.useEffect(() => {
    if (!open) return;
    entries.current[open]?.scrollIntoView?.({ block: "nearest" });
  }, [open]);

  const edit = (id: string, change: (shop: Shop) => Shop) => {
    setRows(
      rows.map((row) =>
        row.id === id ? { ...row, shop: change(row.shop) } : row
      )
    );
    setTouch({ ...touch, [id]: true });
  };

  const addShop = (preset: Shop) => {
    const row = rowOf(preset);
    setRows(rows.concat([row]));
    setOpen(row.id);
  };

  const removeShop = (id: string) => {
    setRows(rows.filter((row) => row.id !== id));
    setOpen("");
  };

  /** Whether a preset could be added: no name clash and no domain clash. */
  const canAdd = (preset: Shop): boolean => {
    if (nameTaken(shops, preset.name, -1)) return false;
    return !preset.domains.some((domain) => domainOwner(shops, domain, -1));
  };

  const Modal = Bootstrap ? Bootstrap.Modal : null;
  if (!Bootstrap || !Modal) return null;

  return (
    <Modal show onHide={props.onClose}>
      <div className="modal-header">
        <span>{t("mangaTools.shops.title")}</span>
      </div>
      <div className="modal-body">
        {rows.length === 0 ? (
          <p className="manga-tools-shop-empty">
            {t("mangaTools.shops.empty")}
          </p>
        ) : null}

        {rows.map((row, index) => {
          const shop = row.shop;
          const isOpen = open === row.id;
          const shown =
            attempted || touch[row.id]
              ? issues[index]
              : { name: "", domains: "", domainAt: [], regexAt: [] };

          return (
            <div
              className={
                "manga-tools-shop-entry" +
                (drop && drop.id === row.id
                  ? drop.after
                    ? " drop-after"
                    : " drop-before"
                  : "")
              }
              key={row.id}
              ref={(element: HTMLElement | null) => {
                entries.current[row.id] = element;
              }}
              onDragOver={(e: React.DragEvent) => {
                if (!dragRow || dragRow === row.id) return;
                e.preventDefault();

                const box = (
                  e.currentTarget as HTMLElement
                ).getBoundingClientRect();
                const below = e.clientY > box.top + box.height / 2;

                // **One line per gap.** The lower half of a row and the upper half
                // of the one after it are the same place, so the marker is always
                // "before a row" — only past the last row is it "after" one.
                const next = rows[index + 1];
                const landing =
                  below && next
                    ? { id: next.id, after: false }
                    : { id: row.id, after: below && !next };

                if (
                  !drop ||
                  drop.id !== landing.id ||
                  drop.after !== landing.after
                ) {
                  setDrop(landing);
                }
              }}
              onDrop={(e: React.DragEvent) => {
                e.preventDefault();
                if (!dragRow || !drop || dragRow === drop.id) {
                  setDragRow("");
                  setDrop(null);
                  return;
                }

                const from = rows.findIndex(
                  (candidate) => candidate.id === dragRow
                );
                const target = rows.findIndex(
                  (candidate) => candidate.id === drop.id
                );
                if (from >= 0 && target >= 0) {
                  setRows(moveItem(rows, from, target, drop.after));
                }
                setDragRow("");
                setDrop(null);
              }}
            >
              <div
                className={"manga-tools-shop-row" + (isOpen ? " is-open" : "")}
                role="button"
                tabIndex={0}
                onMouseDown={() => {
                  afterDrag.current = false;
                }}
                onClick={() => {
                  if (afterDrag.current) return;
                  setOpen(isOpen ? "" : row.id);
                }}
                onKeyDown={(e: React.KeyboardEvent) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpen(isOpen ? "" : row.id);
                  }
                }}
              >
                <span
                  className="manga-tools-shop-grip"
                  draggable
                  title={t("mangaTools.shops.reorder")}
                  onDragStart={() => {
                    afterDrag.current = true;
                    // A drag is about the list's order, not about one row's
                    // fields: the open form folds away, so the rows being
                    // reordered are what the drag is drawn on.
                    setOpen("");
                    setDragRow(row.id);
                  }}
                  onDragEnd={() => {
                    setDragRow("");
                    setDrop(null);
                  }}
                >
                  <PluginApi.components.Icon
                    icon={
                      PluginApi.libraries.FontAwesomeSolid
                        ? PluginApi.libraries.FontAwesomeSolid.faGripVertical
                        : undefined
                    }
                  />
                </span>
                <ShopIcon shop={shop} />
                <span className="manga-tools-shop-name">
                  {shop.name.trim() || t("mangaTools.shops.unnamed")}
                </span>
                {Bootstrap?.Button ? (
                  <Bootstrap.Button
                    variant="danger"
                    size="sm"
                    className="manga-tools-shop-delete"
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation();
                      removeShop(row.id);
                    }}
                  >
                    {t("mangaTools.shops.remove")}
                  </Bootstrap.Button>
                ) : null}
              </div>

              {isOpen ? (
                <ShopForm
                  shop={shop}
                  issues={shown}
                  onChange={(change) => edit(row.id, change)}
                  onOpenIcon={() =>
                    pickIcon((icon) =>
                      edit(row.id, (current) => ({ ...current, icon }))
                    )
                  }
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="modal-footer">
        <div className="manga-tools-shop-add">
          <AddShopMenu onAdd={addShop} canAdd={canAdd} />
        </div>
        <div>
          <Bootstrap.Button
            className="ml-2"
            variant="secondary"
            onClick={props.onClose}
          >
            {t("mangaTools.shops.cancel")}
          </Bootstrap.Button>
          <Bootstrap.Button
            className="ml-2"
            variant="primary"
            // Disabled only once a save has been *attempted*, which is the state
            // Stash's own forms end up in: formik has no errors before its first
            // validation, so the button is pressable and pressing it is what shows
            // them. Disabling it from the start would leave a new, empty shop with
            // a grey button and no explanation.
            disabled={invalid && attempted}
            onClick={() => {
              setAttempted(true);
              if (invalid) return;
              // The list as it will be stored: trimmed names and domains in the
              // spelling the matcher compares, so `DLsite.com` and `www.` never
              // reach the settings.
              props.onSave(
                shops.map((shop) => ({
                  name: shop.name.trim(),
                  icon: shop.icon,
                  domains: shop.domains
                    .map(normalizeDomain)
                    .filter((domain) => domain !== ""),
                  regexes: shop.regexes.map((source) => source.trim()),
                }))
              );
            }}
          >
            {t("mangaTools.shops.save")}
          </Bootstrap.Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * The row on the settings page: what the list is, how many, and the way in.
 *
 * A row rather than a switch: the shop list is not something to turn on and off
 * — that is the switch above it — and the dialog is where the list changes.
 */
export function ShopsSetting(props: { persist: () => void }) {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const openState = React.useState(false);
  const open = openState[0];
  const setOpen = openState[1];

  return (
    <>
      <div className="setting manga-tools-setting">
        <div>
          <h3>
            {t("mangaTools.settings.shops.titleWithCount", {
              n: settings.shops.length,
            })}
          </h3>
        </div>
        <div>
          {Bootstrap ? (
            <Bootstrap.Button variant="secondary" onClick={() => setOpen(true)}>
              {t("mangaTools.shops.edit")}
            </Bootstrap.Button>
          ) : null}
        </div>
      </div>

      {open ? (
        <ShopDialog
          onClose={() => setOpen(false)}
          onSave={(shops) => {
            settings.shops = shops;
            emit();
            props.persist();
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

// Exported for the unit tests, which reach the tools half directly.
