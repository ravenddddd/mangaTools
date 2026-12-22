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
import { useLocale } from "@/ui/use-locale";
import { requirePluginApi } from "@/core/plugin-api";
import { keyboardClickHandler } from "@/native/utils/keyboard";
import {
  draftOf,
  issuesOf,
  rowHasIssues,
  rowOf,
  type DraftRow,
} from "./shop-draft";
import { ShopIcon } from "./shops";
import { AddShopMenu, ShopForm } from "./shop-form";
import { Button, Icon, cx, solidGlyph } from "@/native/stash";
import { settings, type SettingsPatch } from "@/core/settings";
import {
  domainOwner,
  moveItem,
  nameTaken,
  normalizeDomain,
  type Shop,
} from "./shop-model";
import { useSortable } from "@/ui/use-sortable";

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
  const locale = useLocale();

  const [rows, setRows] = React.useState<DraftRow[]>(() =>
    draftOf(settings.shops).map(rowOf)
  );
  const [open, setOpen] = React.useState("");
  const [touch, setTouch] = React.useState<{ [id: string]: boolean }>({});
  const [attempted, setAttempted] = React.useState(false);
  const [iconPending, setIconPending] = React.useState(false);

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

  const draftShops = rows.map((row) => row.shop);
  const gripIcon = solidGlyph("faGripVertical");
  const issues = draftShops.map((_shop, index) =>
    issuesOf(draftShops, index, locale)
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
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, shop: change(row.shop) } : row
      )
    );
    setTouch((current) => ({ ...current, [id]: true }));
  };

  const addShop = (preset: Shop) => {
    const row = rowOf(preset);
    setRows((current) => current.concat([row]));
    setOpen(row.id);
  };

  const removeShop = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
    setOpen("");
  };

  /** Whether a preset could be added: no name clash and no domain clash. */
  const canAdd = (preset: Shop): boolean => {
    if (nameTaken(draftShops, preset.name, -1)) return false;
    return !preset.domains.some((domain) =>
      domainOwner(draftShops, domain, -1)
    );
  };

  const Modal = requirePluginApi().libraries.Bootstrap?.Modal;
  if (!Modal) return null;

  return (
    <Modal show onHide={props.onClose}>
      <div className="modal-header">
        <span>{t("mangaTools.shopLinks.title")}</span>
      </div>
      <div className="modal-body">
        {rows.length === 0 ? (
          <p className="manga-tools-shop-empty">
            {t("mangaTools.shopLinks.empty")}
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
                  className={cx("manga-tools-shop-row", isOpen && "is-open")}
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpen(isOpen ? "" : row.id)}
                  onKeyDown={(e: React.KeyboardEvent) => {
                    if (e.target !== e.currentTarget) return;
                    keyboardClickHandler(() => {
                      e.preventDefault();
                      setOpen(isOpen ? "" : row.id);
                    })(e);
                  }}
                >
                  <span
                    className="manga-tools-shop-grip"
                    title={t("mangaTools.shopLinks.reorder")}
                  >
                    <Icon icon={gripIcon} />
                  </span>
                  <ShopIcon shop={shop} />
                  <span className="manga-tools-shop-name">
                    {shop.name.trim() || t("mangaTools.shopLinks.name.unnamed")}
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    className="manga-tools-shop-delete"
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation();
                      removeShop(row.id);
                    }}
                  >
                    {t("native.actions.delete")}
                  </Button>
                </div>

                {isOpen ? (
                  <ShopForm
                    shop={shop}
                    issues={shown}
                    onChange={(change) => edit(row.id, change)}
                    onIconPending={setIconPending}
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
          <Button className="ml-2" variant="secondary" onClick={props.onClose}>
            {t("native.actions.cancel")}
          </Button>
          <Button
            className="ml-2"
            variant="primary"
            // Disabled after a save attempt with errors, or while an icon is
            // decoding (saving before it lands would lose it). Validation errors
            // only show after the first attempt, matching Stash's forms.
            disabled={(invalid && attempted) || iconPending}
            onClick={() => {
              setAttempted(true);
              if (invalid) return;
              // The list as it will be stored: trimmed names and domains in the
              // spelling the matcher compares, so `DLsite.com` and `www.` never
              // reach the settings.
              props.onSave(
                draftShops.map((shop) => ({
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
            {t("native.actions.save")}
          </Button>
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

  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("mangaTools.shopLinks.edit")}
      </Button>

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
