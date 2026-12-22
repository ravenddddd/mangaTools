// @vitest-environment jsdom
/**
 * The "remove this plugin's fields" row: task arguments, the scan query and
 * totals, and the dialog that queues the work.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations, queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as React from "react";
import {
  CLEARABLE_FIELDS,
  CLEAR_FIELDS_TASK,
  ClearFieldsSetting,
  clearFieldsTotal,
  clearTaskArgs,
  scanFrom,
  scanQuery,
} from "../../src/features/settings/clear-fields";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
});

const openDialog = () => {
  const view = render(React.createElement(ClearFieldsSetting));
  fireEvent.click(view.container.querySelector("button") as HTMLElement);
  return view;
};

const confirmButton = () =>
  document.querySelector(".modal-footer .btn-danger") as HTMLElement;
const cancelButton = () =>
  document.querySelector(".modal-footer .btn-secondary") as HTMLElement;

describe("clearTaskArgs", () => {
  it("writes all when every field is chosen and keeps the task mode", () => {
    expect(clearTaskArgs(CLEARABLE_FIELDS, false)).toStrictEqual({
      mode: "task",
      fields: "all",
      dryRun: "false",
    });
  });

  it("writes the chosen fields as a comma-separated list", () => {
    expect(
      clearTaskArgs(
        ["plugin.mangaTools.manga", "plugin.mangaTools.language"],
        true
      )
    ).toStrictEqual({
      mode: "task",
      fields: "plugin.mangaTools.manga,plugin.mangaTools.language",
      dryRun: "true",
    });
  });
});

describe("scanQuery and scanFrom", () => {
  it("asks for each field with an alias and the task's NOT_NULL filter", () => {
    const query = scanQuery();
    CLEARABLE_FIELDS.forEach((field, index) => {
      expect(query).toContain(`f${index}: findGalleries`);
      expect(query).toContain(`field: "${field}"`);
    });
    expect(query.match(/modifier: NOT_NULL/g)).toHaveLength(
      CLEARABLE_FIELDS.length
    );
  });

  it("counts each field and the union of their galleries", () => {
    const totals = scanFrom({
      f0: { galleries: [{ id: "1" }, { id: "2" }] },
      f1: { galleries: [{ id: "2" }, { id: "3" }] },
      f2: { galleries: [] },
    });
    expect(totals.ids[CLEARABLE_FIELDS[0]]).toStrictEqual(["1", "2"]);
    expect(totals.ids[CLEARABLE_FIELDS[1]]).toStrictEqual(["2", "3"]);
    expect(totals.ids[CLEARABLE_FIELDS[2]]).toStrictEqual([]);
    expect(
      clearFieldsTotal(totals, [CLEARABLE_FIELDS[0]]),
      "choosing one field counts only its galleries"
    ).toBe(2);
    expect(clearFieldsTotal(totals, [CLEARABLE_FIELDS[1]])).toBe(2);
    expect(clearFieldsTotal(totals, [CLEARABLE_FIELDS[2]])).toBe(0);
    expect(
      clearFieldsTotal(totals, [CLEARABLE_FIELDS[0], CLEARABLE_FIELDS[1]])
    ).toBe(3);
  });
});

describe("the clear-fields dialog", () => {
  it("opens the modal, sends the scan query and queues the task", async () => {
    openDialog();
    expect(document.querySelector("x-modal")).toBeTruthy();
    expect(
      queries.some((query) => query.text.includes("f0: findGalleries"))
    ).toBe(true);

    fireEvent.click(confirmButton());

    await waitFor(() => {
      expect(mutations).toHaveLength(1);
    });
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      task_name: CLEAR_FIELDS_TASK,
      description: "Remove the plugin's fields",
      args_map: { mode: "task", fields: "all", dryRun: "true" },
    });
  });

  it("reports a failed queue inside the open dialog", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      openDialog();
      answers.failMutations = true;
      fireEvent.click(confirmButton());

      await waitFor(() => {
        expect(
          document.querySelector(".modal-body")?.textContent,
          "the message is not hidden behind the modal"
        ).toContain("could not be queued");
      });
      expect(mutations).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("resets its switches and field choices after cancelling", () => {
    const view = openDialog();

    const switches = () =>
      [
        ...document.querySelectorAll(".manga-tools-clear-fields input"),
      ] as HTMLInputElement[];
    expect(switches().every((input) => input.checked)).toBe(true);
    fireEvent.click(switches()[0]);
    fireEvent.click(switches()[switches().length - 1]);
    expect(switches().every((input) => input.checked)).toBe(false);

    fireEvent.click(cancelButton());
    fireEvent.click(view.container.querySelector("button") as HTMLElement);
    expect(
      switches().every((input) => input.checked),
      "reopening starts every switch on again"
    ).toBe(true);
  });

  it("surfaces a failed scan", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      answers.failQueries = true;
      openDialog();
      await waitFor(() => {
        expect(document.querySelector(".modal-body")?.textContent).toContain(
          "Could not count the galleries"
        );
      });
    } finally {
      spy.mockRestore();
    }
  });
});
