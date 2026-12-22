// @vitest-environment jsdom
/**
 * Quiet writes and the edit form.
 *
 * A quiet write leaves Stash's cached gallery alone. Pending fields bridge it:
 * every newly opened form gets them, a discarded form does not consume them, and
 * a save that already carries them settles them.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, client, patches } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import "../../src/manage";
import { setEditForm, writeQuietly } from "../../src/core/mark";
import { pendingFieldsFor } from "../../src/core/pending-fields";

const MANGA = "plugin.mangaTools.manga";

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
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries/1");
  resetClient();
  answers.failMutations = false;
  vi.restoreAllMocks();
});

describe("quiet writes and the edit form", () => {
  it("keeps a write made while a form is open for the next form", async () => {
    setEditForm({
      galleryId: "1",
      values: {},
      onChange: () => undefined,
    });

    await writeQuietly("1", { partial: { [MANGA]: "true" } });
    setEditForm(null);

    expect(pendingFieldsFor("1")).toStrictEqual({ [MANGA]: "true" });

    const written: Record<string, string>[] = [];
    renderForm({}, (next) => written.push(next));

    expect(written[0]?.[MANGA], "the reopened form gets the mark").toBe("true");
  });

  it("offers pending fields again when a stale form is reopened", async () => {
    await writeQuietly("1", { partial: { [MANGA]: "true" } });

    const first: Record<string, string>[] = [];
    const view = renderForm({}, (next) => first.push(next));
    expect(first[0]?.[MANGA]).toBe("true");
    view.unmount();

    const second: Record<string, string>[] = [];
    renderForm({}, (next) => second.push(next));
    expect(
      second[0]?.[MANGA],
      "a discarded form must not consume the pending write"
    ).toBe("true");
  });

  it("drops pending values the cache already holds", async () => {
    await writeQuietly("1", { partial: { [MANGA]: "true" } });
    const written: Record<string, string>[] = [];

    renderForm({ [MANGA]: "true" }, (next) => written.push(next));

    expect(
      written,
      "nothing to replay when the form already has it"
    ).toStrictEqual([]);
    expect(pendingFieldsFor("1")).toBeNull();
  });

  it("forgets a write the server refused", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      writeQuietly("1", { partial: { [MANGA]: "true" } })
    ).rejects.toThrow("the write was refused");

    expect(pendingFieldsFor("1")).toBeNull();
  });

  it("rolls back a pending value replayed into a form when the write fails", async () => {
    let reject: (error: Error) => void = () => undefined;
    vi.spyOn(client, "mutate").mockImplementation(
      () =>
        new Promise((_, refuse) => {
          reject = refuse;
        })
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const written: Record<string, string>[] = [];

    const writing = writeQuietly("1", {
      partial: { [MANGA]: "true" },
    });
    renderForm({}, (next) => written.push(next));
    expect(written[0]?.[MANGA], "the opening form got the pending mark").toBe(
      "true"
    );

    reject(new Error("refused"));
    await expect(writing).rejects.toThrow("refused");
    await Promise.resolve();

    expect(
      written[written.length - 1]?.[MANGA] ?? "",
      "the failed write is removed from the open form"
    ).toBe("");
  });
});
