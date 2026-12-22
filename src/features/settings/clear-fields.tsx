/**
 * The "remove this plugin's fields" row and the dialog behind it.
 *
 * The work runs as Stash's queued task (`backend/ops/tasks.py`), started with
 * `runPluginTask`; this page only chooses the fields and dry run. Every switch
 * starts on.
 */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import { gqlDoc, requirePluginApi } from "@/core/plugin-api";
import { stashClient } from "@/core/client";
import { Button, FormSwitch } from "@/native/stash";
import { PLUGIN_ID } from "@/core/plugin-id";
import { fieldLabel } from "@/features/filters/filter-labels";
import {
  CENSORSHIP_FIELD_NAME,
  CHAPTER_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
} from "@/core/fields";

/**
 * Must match the task name in mangaTools.yml. The Tasks-page run takes the
 * manifest defaults, which count without removing anything.
 */
export const CLEAR_FIELDS_TASK = "Survey the plugin's fields";

/** The fields offered by the dialog, matching backend/ops/tasks.py. */
export const CLEARABLE_FIELDS = [
  MANGA_FIELD_NAME,
  FIELD_NAME,
  CENSORSHIP_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  CHAPTER_FIELD_NAME,
];

/**
 * The task's string arguments. `mode` is included because Stash adds none to a
 * raw task; the manifest defaults carry the same shape.
 */
export function clearTaskArgs(
  fields: string[],
  dryRun: boolean
): Record<string, string> {
  const all = CLEARABLE_FIELDS.every((field) => fields.includes(field));

  return {
    mode: "task",
    fields: all ? "all" : fields.join(","),
    dryRun: dryRun ? "true" : "false",
  };
}

/** Message ids for the dialog's field labels; language uses the shared helper */
const LABEL_OF: Record<string, string> = {
  [MANGA_FIELD_NAME]: "mangaTools.fields.manga",
  [CENSORSHIP_FIELD_NAME]: "mangaTools.fields.censorship",
  [ORIGINAL_FIELD_NAME]: "mangaTools.fields.original",
  [TRANSLATION_GROUP_FIELD_NAME]: "mangaTools.fields.translationGroup",
  [CHAPTER_FIELD_NAME]: "native.chapters",
};

function fieldNameLabel(field: string): string {
  return field === FIELD_NAME ? fieldLabel() : t(LABEL_OF[field]);
}

const RUN_TASK_MUTATION = [
  "mutation MangaToolsRunTask($plugin_id: ID!, $task_name: String!, $description: String, $args_map: Map) {",
  "  runPluginTask(plugin_id: $plugin_id, task_name: $task_name, description: $description, args_map: $args_map)",
  "}",
].join("\n");

let runTaskDocument: unknown = null;

/** Queues the task; answers false when there is no client or document. */
function queueClearTask(
  args: Record<string, string>,
  description: string
): Promise<boolean> {
  const client = stashClient();
  if (!client) return Promise.resolve(false);

  if (!runTaskDocument) {
    runTaskDocument = gqlDoc(RUN_TASK_MUTATION, "build the run-task mutation");
  }
  if (!runTaskDocument) return Promise.resolve(false);

  return client
    .mutate({
      mutation: runTaskDocument,
      variables: {
        plugin_id: PLUGIN_ID,
        task_name: CLEAR_FIELDS_TASK,
        description,
        args_map: args,
      },
    })
    .then(() => true);
}

/** What the dialog shows once the count is in: gallery ids per field */
export interface ClearFieldTotals {
  /** Gallery ids carrying each field, by key */
  ids: Record<string, string[]>;
}

/** Galleries carrying at least one of the chosen fields */
export function clearFieldsTotal(
  totals: ClearFieldTotals,
  fields: string[]
): number {
  const galleries = new Set<string>();
  for (const field of fields) {
    for (const id of totals.ids[field] || []) galleries.add(id);
  }
  return galleries.size;
}

/**
 * One aliased query per field for the galleries carrying it. Ids, rather than
 * `count`, are needed to compute the union across fields; `NOT_NULL` matches the
 * task's own discovery filter.
 */
export function scanQuery(): string {
  const parts = CLEARABLE_FIELDS.map(
    (field, index) =>
      `f${index}: findGalleries(` +
      `gallery_filter: { custom_fields: [{ field: "${field}", modifier: NOT_NULL }] }, ` +
      "filter: { per_page: -1 }) { galleries { id } }"
  );
  return "query { " + parts.join(" ") + " }";
}

/** Gallery ids per field; a missing field is empty. */
export function scanFrom(data: unknown): ClearFieldTotals {
  const answer = (data || {}) as Record<
    string,
    { galleries?: Array<{ id?: string | number }> } | undefined
  >;
  const ids: Record<string, string[]> = {};

  CLEARABLE_FIELDS.forEach((field, index) => {
    const found = answer["f" + index]?.galleries || [];
    ids[field] = found
      .filter((gallery) => gallery?.id !== undefined)
      .map((gallery) => String(gallery.id));
  });

  return { ids };
}

/** Loads the scan totals; null on failure. */
function loadClearFieldTotals(): Promise<ClearFieldTotals | null> {
  const client = stashClient();
  if (!client) return Promise.resolve(null);

  const query = gqlDoc(scanQuery(), "build the clear-fields scan query");
  if (!query) return Promise.resolve(null);

  return client
    .query({ query, fetchPolicy: "no-cache" })
    .then((res: { data?: unknown } | undefined) => scanFrom(res?.data))
    .catch((error: unknown) => {
      console.error(
        "[mangaTools] could not count the galleries carrying the fields:",
        error
      );
      return null;
    });
}

/** One row of the dialog: a label and its switch */
function SwitchRow(props: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="setting">
      <div>
        <h3>{props.label}</h3>
      </div>
      <div>
        <FormSwitch
          id={props.id}
          checked={props.checked}
          onChange={() => props.onChange(!props.checked)}
        />
      </div>
    </div>
  );
}

export function ClearFieldsSetting() {
  useLocale();

  const [open, setOpen] = React.useState(false);
  const [chosen, setChosen] = React.useState<string[]>(() =>
    CLEARABLE_FIELDS.slice()
  );
  const [dryRun, setDryRun] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState("");

  const [totals, setTotals] = React.useState<ClearFieldTotals | null>(null);
  const [scanFailed, setScanFailed] = React.useState(false);
  const totalsRequest = React.useRef(0);

  const openDialog = () => {
    const request = ++totalsRequest.current;
    setChosen(CLEARABLE_FIELDS.slice());
    setDryRun(true);
    setNotice("");
    setTotals(null);
    setScanFailed(false);
    setOpen(true);
    void loadClearFieldTotals().then((next) => {
      if (totalsRequest.current !== request) return;
      setTotals(next);
      setScanFailed(next === null);
    });
  };

  const closeDialog = () => {
    setOpen(false);
  };

  /** Adds or removes one field, keeping the dialog's own order */
  const toggle = (key: string, on: boolean) => {
    setChosen((current: string[]) => {
      const has = current.indexOf(key) !== -1;
      if (has === on) return current;
      return on
        ? CLEARABLE_FIELDS.filter(
            (field) => field === key || current.indexOf(field) !== -1
          )
        : current.filter((field) => field !== key);
    });
  };

  const confirm = () => {
    setBusy(true);
    setNotice("");
    queueClearTask(
      clearTaskArgs(chosen, dryRun),
      t("mangaTools.settings.maintenance.clearFields.job")
    ).then(
      (queued) => {
        setBusy(false);
        if (!queued) {
          console.error(
            "[mangaTools] could not queue the clear task: no client or task mutation document"
          );
          setNotice(t("mangaTools.settings.maintenance.clearFields.failed"));
          return;
        }
        closeDialog();
        setNotice(t("mangaTools.settings.maintenance.clearFields.queued"));
      },
      (e: unknown) => {
        setBusy(false);
        setNotice(t("mangaTools.settings.maintenance.clearFields.failed"));
        console.error("[mangaTools] could not queue the clear task:", e);
      }
    );
  };

  const noticeText = notice ? (
    <div className="sub-heading">{notice}</div>
  ) : null;

  const row = (
    <div className="setting manga-tools-setting">
      <div>
        <h3>{t("mangaTools.settings.maintenance.clearFields")}</h3>
        <div className="sub-heading">
          {t("mangaTools.settings.maintenance.clearFields.hint")}
        </div>
        {noticeText}
      </div>
      <div>
        <Button variant="danger" onClick={openDialog}>
          {t("mangaTools.settings.maintenance.clearFields.button")}
        </Button>
      </div>
    </div>
  );

  const Modal = requirePluginApi().libraries.Bootstrap?.Modal;
  if (!open || !Modal) return row;

  return (
    <>
      {row}
      <Modal
        show
        onHide={() => {
          if (!busy) closeDialog();
        }}
      >
        <div className="modal-header">
          <span>{t("mangaTools.settings.maintenance.clearFields")}</span>
        </div>
        <div className="modal-body">
          <p>{t("mangaTools.settings.maintenance.clearFields.intro")}</p>
          {noticeText}
          {scanFailed ? (
            <div className="sub-heading">
              {t("mangaTools.settings.maintenance.clearFields.scanFailed")}
            </div>
          ) : null}
          {totals ? (
            <p>
              <b>
                {t("mangaTools.settings.maintenance.clearFields.total", {
                  n: clearFieldsTotal(totals, chosen),
                })}
              </b>
            </p>
          ) : null}
          <div className="manga-tools-clear-fields">
            <div className="setting-section">
              <div className="card">
                {CLEARABLE_FIELDS.map((field) => (
                  <SwitchRow
                    key={field}
                    id={"mangaTools-clear-" + field.split(".").pop()}
                    label={
                      fieldNameLabel(field) +
                      (totals
                        ? " (" + (totals.ids[field]?.length ?? 0) + ")"
                        : "")
                    }
                    checked={chosen.indexOf(field) !== -1}
                    onChange={(next) => toggle(field, next)}
                  />
                ))}
                <SwitchRow
                  id="mangaTools-clear-dryRun"
                  label={t(
                    "mangaTools.settings.maintenance.clearFields.dryRun"
                  )}
                  checked={dryRun}
                  onChange={setDryRun}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <div />
          <div>
            <Button
              className="ml-2"
              variant="secondary"
              disabled={busy}
              onClick={closeDialog}
            >
              {t("native.actions.cancel")}
            </Button>
            <Button
              className="ml-2"
              variant="danger"
              disabled={busy || chosen.length === 0}
              onClick={confirm}
            >
              {t("mangaTools.settings.maintenance.clearFields.confirm")}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
