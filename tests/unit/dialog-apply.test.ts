// @vitest-environment jsdom
/**
 * The edit-filters dialog's Language card: an edit made there is applied on
 * Apply even when nothing else in the dialog changed. (The old behaviour gave up
 * after two seconds and told the reader to use the sidebar instead.)
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { fakeHistory, historyReplaces } from "./fakes/plugin-api";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { DialogFilterCards } from "../../src/features/filters/dialog-cards";
import { installDialogDom } from "./fakes/dialog";
import {
  conditionsOf,
  customFieldsCriterion,
  makeFilterModel,
} from "./fakes/filter-model";
import { settings } from "../../src/core/settings";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.showFlags = true;
  settings.enabledLanguages = null;
  settings.icons = { ...DEFAULT_ICONS };
  historyReplaces.length = 0;
  fakeHistory.location.search = "";
  fakeHistory.location.state = undefined;
});

describe("the dialog's Language card", () => {
  it("applies an edit made only in the card when Apply is pressed", async () => {
    installDialogDom();
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );

    const card = document.querySelector(
      ".manga-tools-dialog-card"
    ) as HTMLElement | null;
    expect(
      card,
      "the card is portaled into the criterion's editor box"
    ).toBeTruthy();

    const input = card?.querySelector(
      "input.clearable-text-field"
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Japanese" } });

    const row = Array.from(
      card?.querySelectorAll("li.unselected-object") ?? []
    ).find((li) => (li.textContent || "").includes("Japanese")) as
      | HTMLElement
      | undefined;
    expect(row, "the search narrowed to the one language").toBeTruthy();
    fireEvent.click(row?.querySelector("a") as Element);

    fireEvent.click(
      document.querySelector(".modal-footer button.btn-primary") as Element
    );

    // The Apply commits nothing else in this test, so the selection merges into
    // the model as it stands in the next microtask.
    await waitFor(
      () => {
        expect(historyReplaces.length).toBeGreaterThan(0);
      },
      { timeout: 1000 }
    );
    const last = historyReplaces[historyReplaces.length - 1];
    expect(String(last.search), "the language is in the URL").toContain("ja");
  });

  it("waits for a delayed model after Apply instead of merging into the stale one", async () => {
    installDialogDom();
    const before = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const after = makeFilterModel([
      {
        criterionOption: { type: "tags" },
        value: [{ field: "tags", modifier: "EQUALS", value: ["x"] }],
      },
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const view = render(
      React.createElement(DialogFilterCards, { filter: before })
    );

    const card = document.querySelector(
      ".manga-tools-dialog-card"
    ) as HTMLElement | null;
    const input = card?.querySelector(
      "input.clearable-text-field"
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Korean" } });
    const row = Array.from(
      card?.querySelectorAll("li.unselected-object") ?? []
    ).find((li) => (li.textContent || "").includes("Korean")) as
      | HTMLElement
      | undefined;
    fireEvent.click(row?.querySelector("a") as Element);

    // Stash's Apply writes the changed filter's URL immediately; its model prop
    // follows later, here deliberately slower than the old fixed wait.
    const applyButton = document.querySelector(
      ".modal-footer button.btn-primary"
    ) as HTMLElement;
    const writeURL = () => {
      fakeHistory.location.search = "?changed=1";
    };
    applyButton.addEventListener("click", writeURL);
    fireEvent.click(applyButton);
    applyButton.removeEventListener("click", writeURL);

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(historyReplaces, "no early merge into the stale model").toHaveLength(
      0
    );

    view.rerender(React.createElement(DialogFilterCards, { filter: after }));
    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    const last = historyReplaces[historyReplaces.length - 1];
    expect(
      String(last.search),
      "the merge keeps Stash's other criteria"
    ).toContain("tags");
    expect(String(last.search), "and adds the card's language").toContain("ko");
  });

  it("merges after Apply when the URL changes but the model identity does not", async () => {
    installDialogDom();
    const model = makeFilterModel();
    render(React.createElement(DialogFilterCards, { filter: model }));

    const card = document.querySelector(
      ".manga-tools-dialog-card"
    ) as HTMLElement | null;
    const input = card?.querySelector(
      "input.clearable-text-field"
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Japanese" } });
    const row = Array.from(
      card?.querySelectorAll("li.unselected-object") ?? []
    ).find((li) => (li.textContent || "").includes("Japanese")) as
      | HTMLElement
      | undefined;
    fireEvent.click(row?.querySelector("a") as Element);

    const applyButton = document.querySelector(
      ".modal-footer button.btn-primary"
    ) as HTMLElement;
    const writeURL = () => {
      fakeHistory.location.search = "?canonical=1";
    };
    applyButton.addEventListener("click", writeURL);
    fireEvent.click(applyButton);
    applyButton.removeEventListener("click", writeURL);

    await waitFor(
      () => {
        expect(historyReplaces.length).toBeGreaterThan(0);
      },
      { timeout: 2000 }
    );
    const last = historyReplaces[historyReplaces.length - 1];
    expect(String(last.search), "the language is still written").toContain(
      "ja"
    );
  });

  it("does not overwrite a field changed outside the card on Apply", async () => {
    installDialogDom();
    const before = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    const after = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ko"])]),
    ]);
    const view = render(
      React.createElement(DialogFilterCards, { filter: before })
    );
    view.rerender(React.createElement(DialogFilterCards, { filter: after }));

    fireEvent.click(
      document.querySelector(".modal-footer button.btn-primary") as Element
    );
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(
      historyReplaces,
      "the untouched card does not write its stale value over the change"
    ).toHaveLength(0);
  });
});
