/**
 * The icons dialog: five slots, one row each, and the rules that keep a value
 * readable.
 *
 * **A row on the settings page and a dialog behind it**, not five rows inline:
 * what a reader changes here is rare, and each row is a name, a preview and three
 * buttons — too much furniture for a settings page that is already long.
 *
 * **Two sources per slot.** A Font Awesome name typed into the field (solid, or
 * `regular:` for the outlined set — brands are not offered), or an SVG uploaded
 * and kept in the settings as a data URI. The editor checks a typed name against
 * the very library Stash hands the plugin, so a name that would draw nothing is
 * refused here rather than discovered later on a card.
 *
 * **The mark cannot be emptied.** A gallery's "is this manga" toggle with nothing
 * drawn is a control nobody can find, so its row keeps the clear button, disabled.
 * Every other slot may hold `""`, which means exactly that: nothing is drawn, and
 * it stays that way — an empty value is never replaced by the default.
 */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { IconView, iconDefinition } from "./icons";
import {
  DEFAULT_ICONS,
  ICON_SLOTS,
  ICON_SUGGESTIONS,
  isUpload,
  type IconSlot,
} from "./icon-model";
import { requirePluginApi } from "@/core/plugin-api";
import { settings, type SettingsPatch } from "@/core/settings";

const PluginApi = requirePluginApi();

/** The largest SVG the settings will carry, in bytes of source. */
const MAX_SVG = 64 * 1024;

/** The message id for one slot's name in the dialog */
const LABEL_OF: { [slot in IconSlot]: string } = {
  mark: "mangaTools.icons.mark",
  raw: "mangaTools.icons.raw",
  cooked: "mangaTools.icons.cooked",
  censored: "mangaTools.icons.censored",
  uncensored: "mangaTools.icons.uncensored",
};

/** The three blocks of the dialog, each with the slots it holds. */
const BLOCKS: {
  heading: string;
  slots: { slot: IconSlot; label: string }[];
}[] = [
  { heading: "mangaTools.icons.mark", slots: [{ slot: "mark", label: "" }] },
  {
    heading: "mangaTools.icons.rawHeading",
    slots: [
      { slot: "raw", label: "mangaTools.icons.raw" },
      { slot: "cooked", label: "mangaTools.icons.cooked" },
    ],
  },
  {
    heading: "mangaTools.icons.censorshipHeading",
    slots: [
      { slot: "censored", label: "mangaTools.icons.censored" },
      { slot: "uncensored", label: "mangaTools.icons.uncensored" },
    ],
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
    if (!/<svg[\s>]/i.test(text)) {
      done(null, false);
      return;
    }
    done("data:image/svg+xml;charset=utf-8," + encodeURIComponent(text), false);
  };
  reader.onerror = () => done(null, false);
  reader.readAsText(file);
}

/** Opens the file picker for one slot. */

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
  const Form = Bootstrap ? Bootstrap.Form : null;
  const Control = Form ? Form.Control : null;

  const openState = React.useState(false);
  const open = openState[0];
  const setOpen = openState[1];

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

  const Button = Bootstrap ? Bootstrap.Button : null;

  const upload = isUpload(props.value);

  const suggestions =
    Overlay && Popover && Content && Button ? (
      <Popover
        id={"manga-tools-icons-" + props.slot}
        className="manga-tools-popover"
      >
        <Content>
          <div className="manga-tools-shop-menu-title">
            {t("mangaTools.icons.suggestions")}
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
        {Control ? (
          <Control
            className={"text-input" + (props.problem ? " is-invalid" : "")}
            value={upload ? "" : props.value}
            placeholder={
              upload
                ? t("mangaTools.icons.svg")
                : t(
                    props.slot === "mark"
                      ? "mangaTools.icons.markHint"
                      : "mangaTools.icons.emptyHint"
                  )
            }
            aria-label={t(LABEL_OF[props.slot])}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              props.onChange(e.currentTarget.value)
            }
          />
        ) : null}
        {Bootstrap?.Button ? (
          <>
            <Bootstrap.Button
              className="manga-tools-icon-upload"
              variant="secondary"
              onClick={() => fileInput.current?.click()}
            >
              {t("mangaTools.icons.upload")}
            </Bootstrap.Button>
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
                      ? t("mangaTools.icons.tooLarge")
                      : t("mangaTools.icons.notSvg")
                  );
                });
              }}
            />
          </>
        ) : null}
        {suggestions && Button ? (
          <>
            <span ref={button}>
              <Button variant="secondary" onClick={() => setOpen(!open)}>
                {t("mangaTools.icons.suggestions")}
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
        {Bootstrap?.Button ? (
          <Bootstrap.Button
            variant="secondary"
            className="manga-tools-icon-clear"
            disabled={props.slot === "mark"}
            title={
              props.slot === "mark"
                ? t("mangaTools.icons.markRequired")
                : t("mangaTools.icons.clear")
            }
            onClick={props.onClear}
          >
            <PluginApi.components.Icon
              icon={PluginApi.libraries.FontAwesomeSolid?.faTrashCan}
            />
          </Bootstrap.Button>
        ) : null}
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
  onSave: (icons: { [slot: string]: string }) => void;
}) {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const draftState = React.useState<{ [slot: string]: string }>(() => ({
    ...DEFAULT_ICONS,
    ...settings.icons,
  }));
  const draft = draftState[0];
  const setDraft = draftState[1];

  /** A refused upload's message, per slot, until the row is edited again */
  const problemsState = React.useState<{ [slot: string]: string }>({});
  const problems = problemsState[0];
  const setProblems = problemsState[1];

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
    if (problems[slot]) return problems[slot];

    const value = draft[slot] || "";
    if (!value) {
      return slot === "mark" ? t("mangaTools.icons.markRequired") : "";
    }
    if (isUpload(value)) return "";
    return iconDefinition(value, true) ? "" : t("mangaTools.icons.badName");
  };

  const broken = ICON_SLOTS.some((slot) => problemOf(slot) !== "");

  const Modal = Bootstrap ? Bootstrap.Modal : null;
  if (!Bootstrap || !Modal) return null;

  // Wide, unlike the other dialogs: five rows of six controls each need the room,
  // and a row that wraps is a row whose buttons read as two controls apiece.
  return (
    <Modal show size="lg" onHide={props.onClose}>
      <div className="modal-header">
        <span>{t("mangaTools.icons.title")}</span>
      </div>
      <div className="modal-body">
        <p>
          {t("mangaTools.icons.noteBefore")}
          <a
            href="https://fontawesome.com/free"
            target="_blank"
            rel="noreferrer"
          >
            Font Awesome Free
          </a>
          {t("mangaTools.icons.noteAfter")}
        </p>
        {BLOCKS.map((block) => (
          <div className="manga-tools-icon-block" key={block.heading}>
            <h3>{t(block.heading)}</h3>
            <div className="manga-tools-icon-lines">
              {block.slots.map((line) => (
                <IconLine
                  key={line.slot}
                  slot={line.slot}
                  label={line.label ? t(line.label) : ""}
                  value={draft[line.slot] || ""}
                  problem={problemOf(line.slot)}
                  onChange={(next) => updateSlot(line.slot, next)}
                  onProblem={(message) => reportProblem(line.slot, message)}
                  onClear={() => updateSlot(line.slot, "")}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="modal-footer">
        <div />
        <div>
          <Bootstrap.Button
            className="ml-2"
            variant="secondary"
            onClick={props.onClose}
          >
            {t("mangaTools.icons.cancel")}
          </Bootstrap.Button>
          <Bootstrap.Button
            className="ml-2"
            variant="primary"
            disabled={broken}
            onClick={() => props.onSave(draft)}
          >
            {t("mangaTools.icons.save")}
          </Bootstrap.Button>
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
  const Bootstrap = PluginApi.libraries.Bootstrap;

  const openState = React.useState(false);
  const open = openState[0];
  const setOpen = openState[1];

  return (
    <>
      <div className="setting manga-tools-setting">
        <div>
          <h3>{t("mangaTools.icons.heading")}</h3>
        </div>
        <div>
          {Bootstrap ? (
            <Bootstrap.Button variant="secondary" onClick={() => setOpen(true)}>
              {t("mangaTools.icons.edit")}
            </Bootstrap.Button>
          ) : null}
        </div>
      </div>

      {open ? (
        <IconsDialog
          onClose={() => setOpen(false)}
          onSave={(icons) => {
            props.persist({ icons: icons as never });
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

// Exported for the unit tests, which reach the tools half directly.
