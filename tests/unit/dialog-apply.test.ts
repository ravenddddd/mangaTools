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
import { NS } from "../../src/core/languages";
import "../../src/core/fields";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { DialogLanguageFilter } from "../../src/features/filters/dialog-filter";
import { makeFilterModel } from "./fakes/filter-model";

/** The dialog DOM the card is portaled into — the shape Stash draws. */
function dialogDom(): void {
  document.body.innerHTML = `
    <div class="edit-filter-dialog">
      <div class="dialog-content">
        <div class="wrap-tags filter-tags"></div>
        <div class="criterion-list">
          <div data-type="language">
            <div class="criterion-editor"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary">Apply</button>
        </div>
      </div>
    </div>
  `;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.showFlags = true;
  NS.enabledLanguages = null;
  NS.icons = { ...DEFAULT_ICONS };
  historyReplaces.length = 0;
  fakeHistory.location.search = "";
  fakeHistory.location.state = undefined;
});

describe("the dialog's Language card", () => {
  it("applies an edit made only in the card when Apply is pressed", async () => {
    dialogDom();
    render(
      React.createElement(DialogLanguageFilter, { filter: makeFilterModel() })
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

    // The Apply commits nothing else in this test, so the selection is merged
    // into the model as it stands once the bounded wait has passed.
    await waitFor(
      () => {
        expect(historyReplaces.length).toBeGreaterThan(0);
      },
      { timeout: 1000 }
    );
    const last = historyReplaces[historyReplaces.length - 1];
    expect(String(last.search), "the language is in the URL").toContain("ja");
  });
});
