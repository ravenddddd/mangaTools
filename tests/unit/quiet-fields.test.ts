// @vitest-environment jsdom
/**
 * Quiet writes and the edit form.
 *
 * A quiet write leaves Stash's cached gallery alone and never rewrites Formik:
 * the form stays clean, and pending fields are merged into GalleryUpdate when
 * its Save is sent.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, patches } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import "../../src/manage";
import { writeQuietly } from "../../src/core/fields/mark";
import { recordPendingFields } from "../../src/core/fields/pending-fields";
import { pendingValuesOf } from "./fakes/pending";

const MANGA = "plugin.mangaTools.manga";
const LANGUAGE = "plugin.mangaTools.language";

function patchFor(target: string) {
  const patch = patches.find(
    (entry) => entry.target === target && entry.order === "instead"
  );
  expect(patch, "an instead-patch on " + target).toBeTruthy();
  return patch?.fn as (props: unknown, original: unknown) => unknown;
}

/** Renders the CustomFieldsInput patch as Stash's edit form does */
function renderForm(
  values: Record<string, string>,
  onChange: (next: Record<string, string>) => void
) {
  function Original() {
    return null;
  }
  function Host() {
    const [current, setCurrent] = React.useState(values);
    return patchFor("CustomFieldsInput")(
      {
        values: current,
        onChange: (next: Record<string, string>) => {
          setCurrent(next);
          onChange(next);
        },
      },
      Original
    ) as React.ReactElement | null;
  }
  return render(React.createElement(Host));
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML =
    '<form><div class="form-group" data-field="studio_id"></div></form>';
  window.history.replaceState({}, "", "/galleries/1");
  resetClient();
  answers.failMutations = false;
  vi.restoreAllMocks();
});

describe("quiet writes and the edit form", () => {
  it("leaves the form clean while keeping the write pending", async () => {
    await writeQuietly("1", { partial: { [MANGA]: "true" } });

    const written: Record<string, string>[] = [];
    renderForm({}, (next) => written.push(next));
    expect(written, "the form is not rewritten").toStrictEqual([]);
    expect(
      pendingValuesOf("1"),
      "the save payload will carry it"
    ).toStrictEqual({ [MANGA]: "true" });
  });

  it("shows pending values in the manga block without rewriting Formik", () => {
    recordPendingFields("1", { [MANGA]: "true", [LANGUAGE]: "ja" });
    const written: Record<string, string>[] = [];
    renderForm({}, (next) => written.push(next));

    const language = document.querySelector(
      'select[id="manga_tools_language"]'
    ) as HTMLSelectElement | null;
    expect(language?.value).toBe("ja");
    expect(written).toStrictEqual([]);
  });

  it("drops pending values the cache already holds", async () => {
    await writeQuietly("1", { partial: { [MANGA]: "true" } });
    const written: Record<string, string>[] = [];

    renderForm({ [MANGA]: "true" }, (next) => written.push(next));

    expect(written).toStrictEqual([]);
    expect(pendingValuesOf("1")).toStrictEqual({});
  });

  it("forgets a write the server refused", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      writeQuietly("1", { partial: { [MANGA]: "true" } })
    ).rejects.toThrow("the write was refused");

    expect(pendingValuesOf("1")).toStrictEqual({});
  });
});
