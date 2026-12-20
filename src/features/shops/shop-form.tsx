/** The expanded shop form and the built-in add menu. */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { requirePluginApi } from "@/core/plugin-api";
import { Button, FormControl, Icon, cx, solidGlyph } from "@/native/stash";
import { BUILTIN_SHOPS, type Shop } from "./shop-model";
import { shopIconUrl, ShopIcon } from "./shops";
import { ListInput, WithTip } from "./shop-list-input";
import { iconFromFile } from "./shop-icons";
import type { RowIssues } from "./shop-draft";

/**
 * "Add a shop": a button in the footer's left corner, and Stash's own popover.
 *
 * The popover is the one Stash draws for "set image" — a `Popover` on a click
 * trigger, one full-width minimal row per action with its icon, and a divider
 * between the two kinds of entry. A built-in that cannot be added (its name or a
 * domain is in use) is a disabled row rather than a hidden one: the list is
 * finite and fixed, and a row that disappears would say nothing about why.
 */
export function AddShopMenu(props: {
  onAdd: (shop: Shop) => void;
  canAdd: (preset: Shop) => boolean;
}) {
  useLocale();
  const Bootstrap = requirePluginApi().libraries.Bootstrap;
  const Overlay = Bootstrap?.Overlay;
  const Popover = Bootstrap?.Popover;
  const Content = Popover?.Content;

  // A DOM node rather than the Button itself: react-bootstrap 1.x checks the
  // target with `findDOMNode` for a component, and that is on its way out in the
  // React Stash 0.32 runs. A wrapper span is the element it needs either way.
  const button = React.useRef<HTMLElement | null>(null);
  const openState = React.useState(false);
  const open = openState[0];
  const setOpen = openState[1];

  if (!Overlay || !Popover || !Content) return null;

  /** A row's action: close the menu first, so a new form does not open under it. */
  const choose = (shop: Shop) => {
    setOpen(false);
    props.onAdd(shop);
  };

  const content = (
    <Popover id="manga-tools-shop-add" className="manga-tools-popover">
      <Content>
        <Button
          className="minimal"
          onClick={() =>
            choose({ name: "", icon: "", domains: [], regexes: [] })
          }
        >
          <Icon icon={solidGlyph("faPlus")} />
          <span>{t("mangaTools.shops.new")}</span>
        </Button>
        <div className="manga-tools-shop-menu-divider" />
        <div className="manga-tools-shop-menu-title">
          {t("mangaTools.shops.builtin")}
        </div>
        {BUILTIN_SHOPS.map((preset) => {
          const allowed = props.canAdd(preset);
          return (
            <Button
              key={preset.name}
              className="minimal"
              disabled={!allowed}
              onClick={allowed ? () => choose(preset) : undefined}
            >
              <ShopIcon shop={preset} />
              <span>{preset.name}</span>
            </Button>
          );
        })}
      </Content>
    </Popover>
  );

  return (
    <>
      <span ref={button}>
        <Button variant="secondary" onClick={() => setOpen(!open)}>
          {t("mangaTools.shops.add")}
        </Button>
      </span>
      {open && button.current ? (
        <Overlay
          target={button.current}
          show
          onHide={() => setOpen(false)}
          rootClose
          placement="top"
        >
          {content}
        </Overlay>
      ) : null}
    </>
  );
}

/** The expanded form of one shop, in Stash's own form layout. */
export function ShopForm(props: {
  shop: Shop;
  issues: RowIssues;
  onChange: (change: (shop: Shop) => Shop) => void;
}) {
  useLocale();
  const fileInput = React.useRef<HTMLInputElement | null>(null);
  const Bootstrap = requirePluginApi().libraries.Bootstrap;
  const Form = Bootstrap?.Form;
  const Group = Form?.Group;
  const Label = Form?.Label;
  const Col = Bootstrap?.Col;
  const src = shopIconUrl(props.shop);
  const helpIcon = solidGlyph("faQuestionCircle");

  /**
   * One row, laid out the way Stash lays out its own: a `form-group row` with a
   * `col-form-label` on the left and the control in a column on the right (see
   * Stash's `renderField`). Not the plugin's own grid, because a label drawn by
   * this plugin looks nearly — and next to Stash's rows, wrongly — like Stash's.
   *
   * `controlId` only where there is exactly one control to name — react-bootstrap
   * hands the id down through context, so a group holding several controls gives
   * them all the same id (React's "Duplicate form field id") and a group holding
   * none leaves the label pointing at nothing (Chrome's "Incorrect use of
   * <label for>"). The list rows carry their own ids and accessible names.
   */
  const field = (
    controlId: string,
    label: React.ReactNode,
    control: React.ReactNode
  ) =>
    Group && Label && Col ? (
      <Group
        as={Bootstrap ? Bootstrap.Row : undefined}
        controlId={controlId || undefined}
      >
        <Label column sm={3}>
          {label}
        </Label>
        <Col sm={9}>{control}</Col>
      </Group>
    ) : (
      control
    );

  return (
    <div className="manga-tools-shop-form">
      {field(
        "manga-tools-shop-name",
        t("mangaTools.shops.name"),
        <>
          <FormControl
            className={cx("text-input", props.issues.name && "is-invalid")}
            value={props.shop.name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              props.onChange((shop) => ({
                ...shop,
                name: e.currentTarget.value,
              }))
            }
          />
          {props.issues.name ? (
            <div className="invalid-feedback d-block">{props.issues.name}</div>
          ) : null}
        </>
      )}

      {field(
        "",
        t("mangaTools.shops.domains"),
        <>
          <ListInput
            idPrefix="manga-tools-shop-domain"
            label={t("mangaTools.shops.domains")}
            values={props.shop.domains}
            placeholder={t("mangaTools.shops.domainPlaceholder")}
            orderable
            errors={props.issues.domainAt}
            onChange={(domains) =>
              props.onChange((shop) => ({ ...shop, domains }))
            }
          />
          {props.issues.domains ? (
            <div className="invalid-feedback d-block">
              {props.issues.domains}
            </div>
          ) : null}
        </>
      )}

      {field(
        "",
        <>
          {t("mangaTools.shops.regexes")}
          <WithTip text={t("mangaTools.shops.regexHelp")}>
            <span className="manga-tools-help">
              <button
                type="button"
                className="manga-tools-help-button"
                aria-label={t("mangaTools.shops.regexHelp")}
              >
                {helpIcon ? <Icon icon={helpIcon} /> : "?"}
              </button>
            </span>
          </WithTip>
        </>,
        <ListInput
          idPrefix="manga-tools-shop-regex"
          label={t("mangaTools.shops.regexes")}
          values={props.shop.regexes}
          placeholder={t("mangaTools.shops.regexPlaceholder")}
          orderable
          errors={props.issues.regexAt}
          onChange={(regexes) =>
            props.onChange((shop) => ({ ...shop, regexes }))
          }
        />
      )}

      {field(
        "",
        t("mangaTools.shops.icon"),
        <div className="manga-tools-shop-icon-row">
          <ShopIcon shop={props.shop} />
          <Button
            className="manga-tools-shop-icon-pick"
            variant="secondary"
            onClick={() => fileInput.current?.click()}
          >
            {t("mangaTools.shops.pickIcon")}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              if (!file) return;
              iconFromFile(file, (icon) =>
                props.onChange((shop) => ({ ...shop, icon }))
              );
            }}
          />
          {src ? (
            <Button
              variant="secondary"
              onClick={() => props.onChange((shop) => ({ ...shop, icon: "" }))}
            >
              {t("mangaTools.shops.clearIcon")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
