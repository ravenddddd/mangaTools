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
 * captures wins — and both lists use the same grip and SortableJS drag.
 *
 * **Errors follow Stash's forms**: `is-invalid` on the control and a message
 * under it, shown once the field has been touched or Save has been pressed; Save
 * is disabled while any error stands.
 */
import { React } from "@/ui/react";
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
import { ShopIcon } from "./shop-icons";
import { AddShopMenu, ShopForm } from "./shop-form";
import { useIntl } from "@/native/stash";
import { settings, type SettingsPatch } from "@/core/settings";
import {
  domainOwner,
  moveItem,
  nameTaken,
  normalizeDomain,
  type Shop,
} from "./shop-model";
import { useSortable } from "./use-sortable";

const PluginApi = requirePluginApi();

/**
 * The dialog: the list, the expanded form, the add menu and the footer.
 *
 * Rendered only while open (see ShopsSetting), so the draft is taken once, at
 * mount — `useState`'s initialiser is the copy.
 *
 * **Rows carry an id of their own.** An index is not an identity: deleting one
 * row would move every later row's "touched" mark onto its neighbour, so an
 * error could appear on a row nobody has edited — or not appear on the one that
 * has it. The open row and each row's entry are keyed by it.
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

  /** The entry elements, by row id, so a newly opened form can be scrolled to. */
  const entries = React.useRef<{ [id: string]: HTMLElement | null }>({});
  const listRef = useSortable({
    items: rows,
    handle: ".manga-tools-shop-grip",
    onStart: () => setOpen((current) => (current ? "" : current)),
    onChange: (from, to, current) => {
      setRows(moveItem(current, from, to, from < to));
    },
  });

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

        <div className="manga-tools-shop-entries" ref={listRef}>
          {rows.map((row, index) => {
            const shop = row.shop;
            const isOpen = open === row.id;
            const shown =
              attempted || touch[row.id]
                ? issues[index]
                : { name: "", domains: "", domainAt: [], regexAt: [] };

            return (
              <div
                className="manga-tools-shop-entry"
                key={row.id}
                ref={(element: HTMLElement | null) => {
                  entries.current[row.id] = element;
                }}
              >
                <div
                  className={
                    "manga-tools-shop-row" + (isOpen ? " is-open" : "")
                  }
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpen(isOpen ? "" : row.id)}
                  onKeyDown={(e: React.KeyboardEvent) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpen(isOpen ? "" : row.id);
                    }
                  }}
                >
                  <span
                    className="manga-tools-shop-grip"
                    title={t("mangaTools.shops.reorder")}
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
                  />
                ) : null}
              </div>
            );
          })}
        </div>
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
 * The button that opens the shop editor. It sits left of the Shop links switch
 * in that row, the way discoverLite's provider controls sit beside their switch.
 */
export function ShopsSetting(props: {
  persist: (patch: SettingsPatch) => void;
}) {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const openState = React.useState(false);
  const open = openState[0];
  const setOpen = openState[1];

  if (!Bootstrap) return null;

  return (
    <>
      <Bootstrap.Button variant="secondary" onClick={() => setOpen(true)}>
        {t("mangaTools.shops.edit")}
      </Bootstrap.Button>

      {open ? (
        <ShopDialog
          onClose={() => setOpen(false)}
          onSave={(shops) => {
            props.persist({ shops });
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

// Exported for the unit tests, which reach the tools half directly.
