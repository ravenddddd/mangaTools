/**
 * The settings page's library-wide chapter import.
 *
 * A library that has been on Stash's own chapter rows all along needs them
 * copied into this plugin's own field everywhere at once, not one visit to the
 * Chapters tab per gallery. The job itself lives in `chapters-import.ts`; this
 * is the row that asks for it.
 *
 * Two steps on screen: a read-only plan says how many galleries would be
 * written and how many already have a list of this plugin's own, and nothing is
 * written until that question is answered. Like the rest of the settings page,
 * the job's progress is module state announced through `emit()`, so a run
 * reports each gallery as it lands.
 */
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { requirePluginApi } from "@/core/plugin-api";
import { emit } from "@/core/store";
import {
  type ChapterImportPlan,
  type ChapterImportRun,
  planChapterImports,
  runChapterImports,
} from "@/features/chapters/chapters-import";
import { ConfirmDialog } from "@/features/gallery/toolbar";

const PluginApi = requirePluginApi();

// Must stay: the classic JSX transform compiles every element to
// React.createElement, which resolves to this binding.
// biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
const React = PluginApi.React;

type ChapterJob =
  | { phase: "idle" }
  | { phase: "planning" }
  | { phase: "confirming"; plan: ChapterImportPlan; replace: boolean }
  | {
      phase: "running";
      plan: ChapterImportPlan;
      replace: boolean;
      done: number;
      total: number;
    }
  | { phase: "done"; outcome: ChapterImportRun };

let chapterJob: ChapterJob = { phase: "idle" };

function emptyRun(): ChapterImportRun {
  return { written: [], failed: [], skippedEmpty: [] };
}

export function ChapterImportSetting() {
  useLocale();
  const Bootstrap = PluginApi.libraries.Bootstrap;
  const Button = Bootstrap?.Button;
  const job = chapterJob;

  function plan() {
    chapterJob = { phase: "planning" };
    emit();

    planChapterImports().then(
      (next) => {
        chapterJob =
          next.toImport.length > 0 || next.owned.length > 0
            ? { phase: "confirming", plan: next, replace: false }
            : { phase: "done", outcome: emptyRun() };
        emit();
      },
      (e: unknown) => {
        console.error("[mangaTools] could not work out what to import:", e);
        chapterJob = { phase: "idle" };
        emit();
      }
    );
  }

  function run(plan: ChapterImportPlan, replace: boolean) {
    const total = replace
      ? plan.toImport.length + plan.owned.length
      : plan.toImport.length;
    chapterJob = { phase: "running", plan, replace, done: 0, total };
    emit();

    runChapterImports(plan, {
      reimport: replace,
      onProgress: (done, total) => {
        chapterJob = { phase: "running", plan, replace, done, total };
        emit();
      },
    }).then(
      (outcome) => {
        chapterJob = { phase: "done", outcome };
        emit();
      },
      (e: unknown) => {
        console.error("[mangaTools] the chapter import did not finish:", e);
        chapterJob = { phase: "idle" };
        emit();
      }
    );
  }

  if (!Button) return null;

  return (
    <>
      <div className="setting manga-tools-settings">
        <div className="manga-tools-settings-block">
          <h3>{t("mangaTools.settings.chapters.heading")}</h3>
          <div className="sub-heading">
            {t("mangaTools.settings.chapters.description")}
          </div>
          <div className="manga-tools-settings-control">
            {job.phase === "running" ? (
              <span className="manga-tools-settings-progress">
                {t("mangaTools.settings.chapters.progress")} {job.done}{" "}
                {t("mangaTools.settings.chapters.of")} {job.total}
              </span>
            ) : (
              <Button
                variant="secondary"
                disabled={job.phase === "planning"}
                onClick={plan}
              >
                {t(
                  job.phase === "planning"
                    ? "mangaTools.settings.chapters.checking"
                    : "mangaTools.settings.chapters.check"
                )}
              </Button>
            )}
          </div>
          {job.phase === "done" ? (
            <div className="sub-heading">
              {t("mangaTools.settings.chapters.progress")}{" "}
              {job.outcome.written.length} ·{" "}
              {t("mangaTools.settings.chapters.skipped")}{" "}
              {job.outcome.skippedEmpty.length} ·{" "}
              {t("mangaTools.settings.chapters.failed")}{" "}
              {job.outcome.failed.length}
            </div>
          ) : null}
        </div>
      </div>

      {job.phase === "confirming" ? (
        <ConfirmDialog
          variant="danger"
          confirmLabel={t("mangaTools.settings.chapters.start")}
          cancelLabel={t("mangaTools.manga.confirmCancel")}
          onCancel={() => {
            chapterJob = { phase: "idle" };
            emit();
          }}
          onConfirm={() => run(job.plan, job.replace)}
        >
          <div>
            {t("mangaTools.settings.chapters.toImport")}{" "}
            {job.plan.toImport.length} ·{" "}
            {t("mangaTools.settings.chapters.owned")} {job.plan.owned.length}
          </div>
          <label className="manga-tools-settings-check">
            <input
              type="checkbox"
              checked={job.replace}
              onChange={() => {
                chapterJob = {
                  phase: "confirming",
                  plan: job.plan,
                  replace: !job.replace,
                };
                emit();
              }}
            />{" "}
            {t("mangaTools.settings.chapters.replace")}
          </label>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
