/**
 * The icons dialog: five slots, one row each, opened from a single settings row.
 *
 * A slot holds a Font Awesome name checked against Stash's library or an SVG
 * uploaded into the plugin's `assets/icons/` directory. The mark cannot be
 * cleared (an empty toggle would be unfindable). Other slots accept `""`, which
 * stays empty rather than reverting.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import { Tip } from "@/ui/tip";
import {
  iconAssetPaths,
  pruneFieldIcons,
  uploadFieldIcon,
} from "@/api/icon-assets";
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

/** Whether a slot must keep an icon and cannot be cleared. */
function isRequired(slot: IconSlot): boolean {
  return slot === "mark";
}

/** The message for a required slot left empty, or "" for an optional one. */
function requiredMessage(slot: IconSlot): string {
  return isRequired(slot)
    ? t("mangaTools.settings.interface.icons.markRequired")
    : "";
}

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
 * Reads an SVG file and answers its text, or null when it is not one this
 * dialog will keep.
 */
function readSvg(
  file: File,
  done: (text: string | null, tooLarge: boolean) => void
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
    done(text, false);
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
  onUploading?: (pending: boolean) => void;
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
    props.onUploading?.(false);
  }, [props.value]);
  const Overlay = Bootstrap ? Bootstrap.Overlay : null;
  const Popover = Bootstrap ? Bootstrap.Popover : null;
  const Content = Popover ? Popover.Content : null;

  const upload = isUpload(props.value);
  const clearDisabled = isRequired(props.slot);
  const clearLabel = clearDisabled
    ? requiredMessage(props.slot)
    : t("mangaTools.settings.interface.icons.clear");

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
            props.onUploading?.(true);
            readSvg(file, (text, tooLarge) => {
              if (token !== uploadToken.current) return;
              if (text === null) {
                props.onUploading?.(false);
                props.onProblem(
                  tooLarge
                    ? t("mangaTools.settings.interface.icons.tooLarge")
                    : t("mangaTools.settings.interface.icons.notSvg")
                );
                return;
              }
              const dataUri =
                "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
              void uploadFieldIcon(dataUri).then(
                (value) => {
                  if (token !== uploadToken.current) return;
                  props.onUploading?.(false);
                  props.onChange(value);
                },
                () => {
                  if (token !== uploadToken.current) return;
                  props.onUploading?.(false);
                  props.onProblem(
                    t("mangaTools.settings.interface.icons.uploadFailed")
                  );
                }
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
        <Tip label={clearLabel}>
          <Button
            variant="secondary"
            className="manga-tools-icon-clear"
            disabled={clearDisabled}
            aria-label={clearLabel}
            onClick={props.onClear}
          >
            <Icon icon={solidGlyph("faTrashCan")} />
          </Button>
        </Tip>
      </div>
      {props.problem ? (
        <div className="invalid-feedback d-block">{props.problem}</div>
      ) : null}
    </div>
  );
}

/**
 * The dialog itself: three blocks, five rows, save on the footer.
 *
 * @param props - The close and save callbacks for the dialog.
 * @returns The icons modal, or null when Bootstrap's Modal is unavailable.
 */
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
  const [uploading, setUploading] = React.useState<
    Partial<Record<IconSlot, boolean>>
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
    if (!value) return requiredMessage(slot);
    if (isUpload(value)) return "";
    return iconDefinition(value)
      ? ""
      : t("mangaTools.settings.interface.icons.badName");
  };

  const slotProblems = Object.fromEntries(
    ICON_SLOTS.map((slot) => [slot, problemOf(slot)])
  ) as Record<IconSlot, string>;
  const broken = ICON_SLOTS.some((slot) => slotProblems[slot] !== "");
  const anyUploading = ICON_SLOTS.some((slot) => uploading[slot]);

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
                  problem={slotProblems[slot]}
                  onChange={(next) => updateSlot(slot, next)}
                  onProblem={(message) => reportProblem(slot, message)}
                  onUploading={(pending) =>
                    setUploading((previous) =>
                      Boolean(previous[slot]) === pending
                        ? previous
                        : { ...previous, [slot]: pending }
                    )
                  }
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
            disabled={broken || anyUploading}
            onClick={() => props.onSave(draft)}
          >
            {t("native.actions.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * The settings row that opens the dialog.
 *
 * @param props - The callback that persists settings changes.
 * @returns The settings row, with the dialog while it is open.
 */
export function IconsSetting(props: {
  persist: (patch: SettingsPatch) => Promise<void> | void;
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
            const before = iconAssetPaths(settings.icons);
            const after = iconAssetPaths(icons);
            let removed = false;
            for (const path of before) {
              if (!after.has(path)) {
                removed = true;
                break;
              }
            }
            const saved = props.persist({ icons });
            setOpen(false);
            if (!removed) return;
            void Promise.resolve(saved)
              .then(() => pruneFieldIcons(settings.icons))
              .catch((error: unknown) => {
                console.warn(
                  "[mangaTools] could not prune field icons:",
                  error
                );
              });
          }}
        />
      ) : null}
    </>
  );
}
