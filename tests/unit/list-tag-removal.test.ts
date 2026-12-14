// @vitest-environment jsdom
/**
 * The list's tag row: pressing one field's ✗ removes only that field's condition.
 *
 * Stash's list toolbar drops the whole custom-fields criterion by type when a
 * condition tag is removed, even though its dialog honours the condition index.
 * Every field here shares that criterion, so without this interception removing
 * the translation group's tag removed the language's too.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { historyReplaces } from "./fakes/plugin-api";
import "../../src/core/fields";
import { ListTagRemoval } from "../../src/features/filters/sidebar-filter";
import {
  conditionsOf,
  customFieldsCriterion,
  encodedCriteria,
  groupConditionsOf,
  makeFilterModel,
  mangaConditionsOf,
} from "./fakes/filter-model";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  historyReplaces.length = 0;
  encodedCriteria.length = 0;
});

/** Writes a Stash-style tag row into the body and renders the interceptor */
function renderRow(filter: ReturnType<typeof makeFilterModel>) {
  document.body.innerHTML =
    '<div class="filter-tags">' +
    '<span class="tag-item">是否已经整理是true<button>x</button></span>' +
    '<span class="tag-item">plugin.mangaTools.language (custom field) is ja<button>x</button></span>' +
    '<span class="tag-item">plugin.mangaTools.translationGroup (custom field) is 4K<button>x</button></span>' +
    "</div>";
  render(React.createElement(ListTagRemoval, { filter }));
  const buttons = Array.from(
    document.querySelectorAll(".tag-item button")
  ) as HTMLElement[];
  return { buttons };
}

const conditionsWithAll = () => [
  mangaConditionsOf("NOT_NULL"),
  conditionsOf("EQUALS", ["ja"]),
  groupConditionsOf("EQUALS", ["4K"]),
];

describe("a list tag's remove button", () => {
  it("removes only the translation group's condition", () => {
    const filter = makeFilterModel([
      customFieldsCriterion(conditionsWithAll()),
    ]);
    const { buttons } = renderRow(filter);

    fireEvent.click(buttons[2]);

    expect(historyReplaces.length, "the URL was rewritten once").toBe(1);
    expect(
      encodedCriteria[0].flatMap((criterion) => criterion.value || [])
    ).toStrictEqual([
      mangaConditionsOf("NOT_NULL"),
      conditionsOf("EQUALS", ["ja"]),
    ]);
  });

  it("removes only the language's condition", () => {
    const filter = makeFilterModel([
      customFieldsCriterion(conditionsWithAll()),
    ]);
    const { buttons } = renderRow(filter);

    fireEvent.click(buttons[1]);

    expect(
      encodedCriteria[0].flatMap((criterion) => criterion.value || [])
    ).toStrictEqual([
      mangaConditionsOf("NOT_NULL"),
      groupConditionsOf("EQUALS", ["4K"]),
    ]);
  });

  it("leaves Stash's own handler out of the click, and other tags to it", () => {
    const filter = makeFilterModel([
      customFieldsCriterion([
        conditionsOf("EQUALS", ["ja"]),
        groupConditionsOf("EQUALS", ["4K"]),
      ]),
    ]);
    const { buttons } = renderRow(filter);

    // Stash's React handler is mounted above the target; any listener below the
    // document capture listener stands in for it here.
    const stashSaw: number[] = [];
    buttons.forEach((button, index) => {
      button.addEventListener("click", () => {
        stashSaw.push(index);
      });
    });

    fireEvent.click(buttons[2]);
    expect(stashSaw, "our tag's click never reaches Stash").toStrictEqual([]);

    fireEvent.click(buttons[0]);
    expect(
      stashSaw,
      "a tag that is not one of ours is Stash's to handle"
    ).toStrictEqual([0]);
    expect(historyReplaces.length).toBe(1);
  });

  it("does not intercept the dialog's tag row", () => {
    document.body.innerHTML =
      '<div class="edit-filter-dialog"><div class="filter-tags">' +
      '<span class="tag-item">plugin.mangaTools.language (custom field) is ja<button>x</button></span>' +
      "</div></div>";
    render(
      React.createElement(ListTagRemoval, {
        filter: makeFilterModel([
          customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
        ]),
      })
    );
    let stashSaw = false;
    const button = document.querySelector(".tag-item button") as HTMLElement;
    button.addEventListener("click", () => {
      stashSaw = true;
    });

    fireEvent.click(button);
    expect(historyReplaces).toStrictEqual([]);
    expect(stashSaw).toBe(true);
  });
});
