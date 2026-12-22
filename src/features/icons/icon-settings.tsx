/**
 * The icons dialog: five slots, one row each, and the rules that keep a value
 * readable.
 *
 * **A row on the settings page and a dialog behind it**, not five rows inline:
 * what a reader changes here is rare, and each row is a name, a preview and three
 * buttons — too much furniture for a settings page that is already long.
 *
 * **Two sources per slot.** A Font Awesome name typed into the field, or an SVG
 * uploaded and kept in the settings as a data URI. The editor checks a typed name
 * against the very library Stash hands the plugin, so a name that would draw
 * nothing is refused here rather than discovered later on a card.
 *
 * **The mark cannot be emptied.** A gallery's "is this manga" toggle with nothing
 * drawn is a control nobody can find, so its row keeps the clear button, disabled.
 * Every other slot may hold `""`, which means exactly that: nothing is drawn, and
 * it stays that way — an empty value is never replaced by the default.
 */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import { IconView, iconDefinition } from "./icons";
import {
  DEFAULT_ICONS,
  ICON_SLOTS,
  ICON_SUGGESTIONS,
  isUpload,
  type IconChoices,
  type IconSlot,
} from "./icon-model";
import { requirePluginApi } from "@/core/plugin-api";
import { Button, FormControl, Icon, cx, solidGlyph } from "@/native/stash";
import { settings, type SettingsPatch } from "@/core/settings";

const PluginApi = requirePluginApi();

/** The largest SVG the settings will carry, in bytes of source. */
const MAX_SVG = 64 * 1024;

/** The message id for one slot's name in the dialog */
const LABEL_OF: { [slot in IconSlot]: string } = {
  mark: "mangaTools.fields.manga",
  raw: "mangaTools.fields.original.raw",
  cooked: "mangaTools.fields.original.cooked",
  censored: "mangaTools.fields.censorship.censored",
  uncensored: "mangaTools.fields.censorship.uncensored",
};

/** The three blocks of the dialog, each with the slots it holds. */
const BLOCKS: { heading: string; slots: IconSlot[] }[] = [
  { heading: "mangaTools.fields.manga", slots: ["mark"] },
  {
    heading: "mangaTools.fields.original",
    slots: ["raw", "cooked"],
  },
  {
    heading: "mangaTools.fields.censorship",
    slots: ["censored", "uncensored"],
  },
];

/**
 * Reads an SVG file and answers it as a data URI, or null when it is not one this
 * dialog will keep.
 *
 * The text is what gets encoded, not base64: `encodeURIComponent` on source is
 * smaller than base64 for typical SVGs, and the mask reads it either way.
 */
function svgDataUri(
  file: File,
  done: (value: string | null, tooLarge: boolean) => void
): void {
  if (file.size > MAX_SVG) {
    done(null, true);
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "");
    if (!/<svg[\s/>]/i.test(text)) {
      done(null, false);
      return;
    }
    done("data:image/svg+xml;charset=utf-8," + encodeURIComponent(text), false);
  };
  reader.onerror = () => done(null, false);
  reader.readAsText(file);
}

/** One row: preview, name, upload, suggestions and the clear button. */
function IconLine(props: {
  slot: IconSlot;
  label: string;
  value: string;
  problem: string;
  onChange: (next: string) => void;
  onProblem: (message: string) => void;
  onClear: () => void;
}) {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;
  const [open, setOpen] = React.useState(false);

  const button = React.useRef<HTMLElement | null>(null);
  const fileInput = React.useRef<HTMLInputElement | null>(null);
  /** Invalidates an in-flight upload when this slot changes for any reason. */
  const uploadToken = React.useRef(0);
  React.useEffect(() => {
    uploadToken.current += 1;
  }, [props.value]);
  const Overlay = Bootstrap ? Bootstrap.Overlay : null;
  const Popover = Bootstrap ? Bootstrap.Popover : null;
  const Content = Popover ? Popover.Content : null;

  const upload = isUpload(props.value);

  const suggestions =
    Overlay && Popover && Content ? (
      <Popover
        id={"manga-tools-icons-" + props.slot}
        className="manga-tools-popover"
      >
        <Content>
          <div className="manga-tools-shop-menu-title">
            {t("mangaTools.settings.interface.icons.suggestions")}
          </div>
          {ICON_SUGGESTIONS[props.slot].map((name) => (
            <Button
              key={name}
              className="minimal"
              onClick={() => {
                setOpen(false);
                props.onChange(name);
              }}
            >
              <IconView value={name} />
              <span>{name}</span>
            </Button>
          ))}
        </Content>
      </Popover>
    ) : null;

  return (
    <div className="manga-tools-icon-line-wrap">
      <div className="manga-tools-icon-line">
        <span className="manga-tools-icon-name">{props.label}</span>
        <span className="manga-tools-icon-preview">
          <IconView value={props.value} />
        </span>
        <FormControl
          className={cx("text-input", { "is-invalid": Boolean(props.problem) })}
          value={upload ? "" : props.value}
          placeholder={
            upload
              ? "SVG"
              : t(
                  props.slot === "mark"
                    ? "mangaTools.settings.interface.icons.markHint"
                    : "mangaTools.settings.interface.icons.emptyHint"
                )
          }
          aria-label={t(LABEL_OF[props.slot])}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            props.onChange(e.currentTarget.value)
          }
        />
        <Button
          className="manga-tools-icon-upload"
          variant="secondary"
          onClick={() => fileInput.current?.click()}
        >
          {t("mangaTools.settings.interface.icons.upload")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".svg,image/svg+xml"
          hidden
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            input.value = "";
            if (!file) return;
            const token = ++uploadToken.current;
            svgDataUri(file, (value, tooLarge) => {
              if (token !== uploadToken.current) return;
              if (value) {
                props.onChange(value);
                return;
              }
              props.onProblem(
                tooLarge
                  ? t("mangaTools.settings.interface.icons.tooLarge")
                  : t("mangaTools.settings.interface.icons.notSvg")
              );
            });
          }}
        />
        {suggestions ? (
          <>
            <span ref={button}>
              <Button variant="secondary" onClick={() => setOpen(!open)}>
                {t("mangaTools.settings.interface.icons.suggestions")}
              </Button>
            </span>
            {Overlay && button.current ? (
              <Overlay
                target={button.current}
                show={open}
                onHide={() => setOpen(false)}
                rootClose
                placement="bottom"
              >
                {suggestions}
              </Overlay>
            ) : null}
          </>
        ) : null}
        <Button
          variant="secondary"
          className="manga-tools-icon-clear"
          disabled={props.slot === "mark"}
          title={
            props.slot === "mark"
              ? t("mangaTools.settings.interface.icons.markRequired")
              : t("mangaTools.settings.interface.icons.clear")
          }
          onClick={props.onClear}
        >
          <Icon icon={solidGlyph("faTrashCan")} />
        </Button>
      </div>
      {props.problem ? (
        <div className="invalid-feedback d-block">{props.problem}</div>
      ) : null}
    </div>
  );
}

/** The dialog itself: three blocks, five rows, save on the footer. */
export function IconsDialog(props: {
  onClose: () => void;
  onSave: (icons: IconChoices) => void;
}) {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const [draft, setDraft] = React.useState<IconChoices>(() => ({
    ...DEFAULT_ICONS,
    ...settings.icons,
  }));

  /** A refused upload's message, per slot, until the row is edited again */
  const [problems, setProblems] = React.useState<
    Partial<Record<IconSlot, string>>
  >({});

  const updateSlot = (slot: IconSlot, next: string) => {
    setProblems((previous) => ({ ...previous, [slot]: "" }));
    setDraft((previous) => ({ ...previous, [slot]: next }));
  };
  const reportProblem = (slot: IconSlot, message: string) => {
    setProblems((previous) => ({ ...previous, [slot]: message }));
  };

  /**
   * What is wrong with a slot's value, as a message: a name Stash does not have,
   * an upload that was refused, or the mark left empty.
   */
  const problemOf = (slot: IconSlot): string => {
    const refused = problems[slot];
    if (refused) return refused;

    const value = draft[slot] || "";
    if (!value) {
      return slot === "mark"
        ? t("mangaTools.settings.interface.icons.markRequired")
        : "";
    }
    if (isUpload(value)) return "";
    return iconDefinition(value)
      ? ""
      : t("mangaTools.settings.interface.icons.badName");
  };

  const broken = ICON_SLOTS.some((slot) => problemOf(slot) !== "");

  const Modal = Bootstrap ? Bootstrap.Modal : null;
  if (!Bootstrap || !Modal) return null;

  // Wide, unlike the other dialogs: five rows of six controls each need the room,
  // and a row that wraps is a row whose buttons read as two controls apiece.
  return (
    <Modal show size="lg" onHide={props.onClose}>
      <div className="modal-header">
        <span>{t("mangaTools.settings.interface.icons")}</span>
      </div>
      <div className="modal-body">
        <p>
          {t("mangaTools.settings.interface.icons.noteBefore")}
          <a
            href="https://fontawesome.com/free"
            target="_blank"
            rel="noreferrer"
          >
            Font Awesome Free
          </a>
          {t("mangaTools.settings.interface.icons.noteAfter")}
        </p>
        {BLOCKS.map((block) => (
          <div className="manga-tools-icon-block" key={block.heading}>
            <h3>{t(block.heading)}</h3>
            <div className="manga-tools-icon-lines">
              {block.slots.map((slot) => (
                <IconLine
                  key={slot}
                  slot={slot}
                  label={block.slots.length === 1 ? "" : t(LABEL_OF[slot])}
                  value={draft[slot] || ""}
                  problem={problemOf(slot)}
                  onChange={(next) => updateSlot(slot, next)}
                  onProblem={(message) => reportProblem(slot, message)}
                  onClear={() => updateSlot(slot, "")}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="modal-footer">
        <div />
        <div>
          <Button className="ml-2" variant="secondary" onClick={props.onClose}>
            {t("native.actions.cancel")}
          </Button>
          <Button
            className="ml-2"
            variant="primary"
            disabled={broken}
            onClick={() => props.onSave(draft)}
          >
            {t("native.actions.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** The settings row that opens the dialog. */
export function IconsSetting(props: {
  persist: (patch: SettingsPatch) => void;
}) {
  useLocale();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <div className="setting manga-tools-setting">
        <div>
          <h3>{t("mangaTools.settings.interface.icons")}</h3>
        </div>
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {t("mangaTools.settings.interface.icons.edit")}
          </Button>
        </div>
      </div>

      {open ? (
        <IconsDialog
          onClose={() => setOpen(false)}
          onSave={(icons) => {
            props.persist({ icons });
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
