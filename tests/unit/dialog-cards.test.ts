// @vitest-environment jsdom
/**
 * The edit-filters dialog's other four cards: the mark, censorship, the
 * translation group and the raw mark.
 *
 * Language already had a card; these four used to be reachable only through
 * Stash's generic custom-fields editor, with its raw keys for labels. They now
 * have placeholder criterion options like the Language card, their own card
 * bodies, and their own tag wording in the dialog's row — and an edit made in
 * one is merged into the URL on Apply, all edited fields in one write.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { historyReplaces } from "./fakes/plugin-api";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { DialogFilterCards } from "../../src/features/filters/dialog-cards";
import { registerDialogCriterionOptions } from "../../src/features/filters/filter-registration";
import { FIELD_CARD_TYPES } from "../../src/features/filters/filter-types";
import { installDialogDom, installSaveDialogDom } from "./fakes/dialog";
import { settings } from "../../src/core/settings";
import { setTranslationGroupsProvider } from "../../src/core/store";
import {
  censorshipConditionsOf,
  conditionsOf,
  customFieldsCriterion,
  encodedConditions,
  encodedCriteria,
  groupConditionsOf,
  makeFilterModel,
  mangaConditionsOf,
  originalConditionsOf,
} from "./fakes/filter-model";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.enabledLanguages = null;
  settings.icons = { ...DEFAULT_ICONS };
  setTranslationGroupsProvider(() => ["Aozora", "4K"]);
  historyReplaces.length = 0;
  encodedCriteria.length = 0;
});

/** The dialog DOM Stash draws, with the named cards' editor boxes present */
function dialogWith(...types: string[]): void {
  installDialogDom(types);
}

/** The card portalled into one field's editor box */
function cardFor(type: string): HTMLElement {
  const card = document.querySelector(
    `[data-type="${type}"] .manga-tools-dialog-card`
  ) as HTMLElement | null;
  expect(card, `a card for ${type}`).toBeTruthy();
  return card as HTMLElement;
}

/** The row in a card whose words contain `text` */
function rowWith(card: HTMLElement, text: string): HTMLElement {
  const rows = Array.from(card.querySelectorAll("li")) as HTMLElement[];
  const row = rows.find((li) => (li.textContent || "").includes(text));
  expect(row, `a row saying ${text}`).toBeTruthy();
  return row as HTMLElement;
}

function apply(): void {
  fireEvent.click(
    document.querySelector(".modal-footer button.btn-primary") as Element
  );
}

describe("the four card options", () => {
  it("registers one card for each field, localized", () => {
    const model = makeFilterModel();
    registerDialogCriterionOptions(model, "en-GB");
    const options = model.options?.criterionOptions || [];
    const byType = (type: string) =>
      options.find((option) => option.type === type);

    expect(byType("language")?.messageID).toBe("config.ui.language.heading");
    expect(byType(FIELD_CARD_TYPES.manga)?.messageID).toBe("Is manga");
    expect(byType(FIELD_CARD_TYPES.censorship)?.messageID).toBe("Censorship");
    expect(byType(FIELD_CARD_TYPES.translationGroup)?.messageID).toBe(
      "Translation group"
    );
    expect(byType(FIELD_CARD_TYPES.original)?.messageID).toBe(
      "Is the original"
    );
  });

  it("makes placeholder criteria that never enter a filter", () => {
    const model = makeFilterModel();
    registerDialogCriterionOptions(model, "zh-CN");
    const option = (model.options?.criterionOptions || []).find(
      (candidate) => candidate.type === FIELD_CARD_TYPES.censorship
    );
    expect(option?.messageID).toBe("修正");

    const criterion = option?.makeCriterion() as {
      criterionOption?: { type?: string; messageID?: string };
      value?: unknown[];
      isValid?(): boolean;
      clone?(): { criterionOption?: { type?: string } };
      toQueryParams?(): unknown;
    };
    expect(criterion.criterionOption?.type).toBe(FIELD_CARD_TYPES.censorship);
    expect(criterion.criterionOption?.messageID).toBe("修正");
    expect(criterion.value).toStrictEqual([]);
    expect(criterion.isValid?.()).toBe(false);
    expect(criterion.clone?.().criterionOption?.type).toBe(
      FIELD_CARD_TYPES.censorship
    );
    expect(criterion.toQueryParams?.()).toStrictEqual({
      type: "custom_fields",
      value: [],
    });
  });

  it("adds each card once, and refreshes its title on a language change", () => {
    const model = makeFilterModel();
    const options = model.options?.criterionOptions || [];
    const before = options.length;
    registerDialogCriterionOptions(model, "en-GB");
    const count = options.length;
    expect(count, "language and the four other cards").toBe(before + 5);

    registerDialogCriterionOptions(model, "zh-CN");
    expect(options.length).toBe(count);
    expect(
      options.find((o) => o.type === FIELD_CARD_TYPES.manga)?.messageID
    ).toBe("是否为漫画");
  });

  it("offers a field's card only while its switch is on", () => {
    settings.fieldCensorship = false;
    const model = makeFilterModel();
    registerDialogCriterionOptions(model, "en-GB");
    const types = (model.options?.criterionOptions || []).map((o) => o.type);

    expect(types).not.toContain(FIELD_CARD_TYPES.censorship);
    expect(types).toContain(FIELD_CARD_TYPES.manga);
    expect(types).toContain(FIELD_CARD_TYPES.translationGroup);
    expect(types).toContain(FIELD_CARD_TYPES.original);
  });
});

describe("the censorship card", () => {
  it("offers both values and writes the chosen one on Apply", async () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );

    const card = cardFor(FIELD_CARD_TYPES.censorship);
    const rows = Array.from(card.querySelectorAll("li")).map(
      (li) => li.textContent || ""
    );
    expect(rows.some((text) => text.includes("Censored"))).toBe(true);
    expect(rows.some((text) => text.includes("Uncensored"))).toBe(true);

    fireEvent.click(rowWith(card, "Uncensored").querySelector("a") as Element);
    apply();

    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    expect(encodedConditions()).toStrictEqual([
      censorshipConditionsOf("EQUALS", ["uncensored"]),
    ]);
  });

  it("restores its host when Stash replaces the editor box contents", async () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );
    const box = document.querySelector(
      `[data-type="${FIELD_CARD_TYPES.censorship}"] .criterion-editor`
    ) as HTMLElement;
    expect(box.querySelector(".manga-tools-dialog-host")).toBeTruthy();
    box.querySelector(".manga-tools-dialog-host")?.remove();

    document.body.appendChild(document.createElement("span"));
    await waitFor(() => {
      expect(box.querySelector(".manga-tools-dialog-host")).toBeTruthy();
    });
    expect(
      box.querySelector(".manga-tools-dialog-card"),
      "the card is mounted in the restored host"
    ).toBeTruthy();
  });

  it("starts from the conditions already applied", () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    render(
      React.createElement(DialogFilterCards, {
        filter: makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("EQUALS", ["censored"]),
          ]),
        ]),
      })
    );

    const card = cardFor(FIELD_CARD_TYPES.censorship);
    const chosen = card.querySelector("li.selected-object");
    expect(chosen?.textContent).toContain("Censored");
    expect(card.textContent).toContain("Uncensored");
  });

  it("keeps its choices while a Save or Load subdialog replaces the dialog", async () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );
    const card = cardFor(FIELD_CARD_TYPES.censorship);
    fireEvent.click(rowWith(card, "Uncensored").querySelector("a") as Element);
    expect(card.querySelector("li.selected-object")?.textContent).toContain(
      "Uncensored"
    );

    installSaveDialogDom();
    await new Promise((resolve) => setTimeout(resolve, 0));
    dialogWith(FIELD_CARD_TYPES.censorship);
    await waitFor(() => {
      expect(
        cardFor(FIELD_CARD_TYPES.censorship).querySelector("li.selected-object")
          ?.textContent
      ).toContain("Uncensored");
    });
  });

  it("merges its choices after the Save subdialog commits", async () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    const view = render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );
    const card = cardFor(FIELD_CARD_TYPES.censorship);
    fireEvent.click(rowWith(card, "Uncensored").querySelector("a") as Element);

    installSaveDialogDom();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(
      document.querySelector(".save-filter-dialog .btn-primary") as Element
    );
    const committed = makeFilterModel();
    view.rerender(
      React.createElement(DialogFilterCards, { filter: committed })
    );
    document.body.innerHTML = "";
    await waitFor(() => expect(historyReplaces.length).toBeGreaterThan(0));
    expect(encodedConditions()).toStrictEqual([
      censorshipConditionsOf("EQUALS", ["uncensored"]),
    ]);
  });
});

describe("the mark and raw cards", () => {
  it("draws one value chosen and the other as a candidate, with no exclude button", () => {
    dialogWith(FIELD_CARD_TYPES.manga);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );
    const card = cardFor(FIELD_CARD_TYPES.manga);
    expect(card.textContent).toContain("True");
    expect(card.textContent).toContain("False");
    expect(card.querySelector(".exclude-button")).toBeNull();

    fireEvent.click(rowWith(card, "True").querySelector("a") as Element);
    expect(card.querySelector("li.selected-object")?.textContent).toContain(
      "True"
    );
  });

  it("writes the raw mark's condition on Apply", async () => {
    dialogWith(FIELD_CARD_TYPES.original);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );
    fireEvent.click(
      rowWith(cardFor(FIELD_CARD_TYPES.original), "True").querySelector(
        "a"
      ) as Element
    );
    apply();

    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    expect(encodedConditions()).toStrictEqual([
      originalConditionsOf("NOT_NULL"),
    ]);
  });
});

describe("applying several cards together", () => {
  it("writes every edited field in one URL change and keeps the rest", async () => {
    dialogWith(FIELD_CARD_TYPES.censorship, FIELD_CARD_TYPES.manga);
    const filter = makeFilterModel([
      customFieldsCriterion([conditionsOf("EQUALS", ["ja"])]),
    ]);
    render(React.createElement(DialogFilterCards, { filter }));

    fireEvent.click(
      rowWith(cardFor(FIELD_CARD_TYPES.censorship), "Uncensored").querySelector(
        "a"
      ) as Element
    );
    fireEvent.click(
      rowWith(cardFor(FIELD_CARD_TYPES.manga), "True").querySelector(
        "a"
      ) as Element
    );
    apply();

    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    expect(historyReplaces.length, "one write for both cards").toBe(1);
    expect(encodedConditions()).toStrictEqual([
      conditionsOf("EQUALS", ["ja"]),
      mangaConditionsOf("NOT_NULL"),
      censorshipConditionsOf("EQUALS", ["uncensored"]),
    ]);
  });

  it("offers the library's translation groups and writes one on Apply", async () => {
    dialogWith(FIELD_CARD_TYPES.translationGroup);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );

    const card = cardFor(FIELD_CARD_TYPES.translationGroup);
    expect(card.textContent).toContain("Aozora");
    expect(card.textContent).toContain("4K");
    fireEvent.click(rowWith(card, "Aozora").querySelector("a") as Element);
    apply();

    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    expect(encodedConditions()).toStrictEqual([
      groupConditionsOf("EQUALS", ["Aozora"]),
    ]);
  });
});

describe("the dialog's tag row for the four fields", () => {
  it("re-words a Stash tag and hides it when its card clears the condition", () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    const row = document.querySelector(".wrap-tags") as HTMLElement;
    row.innerHTML =
      '<span class="tag-item">plugin.mangaTools.censorship (custom field) is uncensored<button>x</button></span>';
    const tag = row.querySelector(".tag-item") as HTMLElement;
    render(
      React.createElement(DialogFilterCards, {
        filter: makeFilterModel([
          customFieldsCriterion([
            censorshipConditionsOf("EQUALS", ["uncensored"]),
          ]),
        ]),
      })
    );

    expect(tag.firstChild?.nodeValue).toBe("Censorship is Uncensored");
    expect(tag.getAttribute("data-manga-tools-censorship")).toBe(
      "Censorship is Uncensored"
    );

    fireEvent.click(tag.querySelector("button") as Element);
    expect(tag.style.display, "the card cleared the condition").toBe("none");
  });

  it("keeps labels and removal aligned when conditions arrive in another order", async () => {
    dialogWith(FIELD_CARD_TYPES.language);
    const row = document.querySelector(".wrap-tags") as HTMLElement;
    row.innerHTML =
      '<span class="tag-item">plugin.mangaTools.language (custom field) is not ko<button>x</button></span>' +
      '<span class="tag-item">plugin.mangaTools.language (custom field) is ja<button>x</button></span>';
    const tags = Array.from(row.querySelectorAll(".tag-item")) as HTMLElement[];
    render(
      React.createElement(DialogFilterCards, {
        filter: makeFilterModel([
          customFieldsCriterion([
            conditionsOf("NOT_EQUALS", ["ko"]),
            conditionsOf("EQUALS", ["ja"]),
          ]),
        ]),
      })
    );

    expect(tags[0].firstChild?.nodeValue).toBe("Language is not Korean");
    expect(tags[1].firstChild?.nodeValue).toBe("Language is Japanese");

    fireEvent.click(tags[0].querySelector("button") as Element);
    apply();
    await waitFor(() => {
      expect(historyReplaces.length).toBeGreaterThan(0);
    });
    expect(encodedConditions()).toStrictEqual([conditionsOf("EQUALS", ["ja"])]);
  });

  it("draws its own tag when a dialog starts without one, and removes it from the card", () => {
    dialogWith(FIELD_CARD_TYPES.censorship);
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );

    fireEvent.click(
      rowWith(cardFor(FIELD_CARD_TYPES.censorship), "Uncensored").querySelector(
        "a"
      ) as Element
    );
    const own = document.querySelector(
      ".filter-tags .tag-item[data-manga-tools-own-tag]"
    ) as HTMLElement;
    expect(own, "a tag of this plugin's own").toBeTruthy();
    expect(own.textContent).toContain("Censorship is Uncensored");

    fireEvent.click(own.querySelector("button") as Element);
    expect(
      document.querySelector(".tag-item[data-manga-tools-own-tag]"),
      "removing the tag clears the card"
    ).toBeNull();
    expect(cardFor(FIELD_CARD_TYPES.censorship).textContent).toContain(
      "Uncensored"
    );
  });
});

describe("the plugin card titles", () => {
  it("puts the manga mark beside each plugin card title and restores it", async () => {
    dialogWith(
      FIELD_CARD_TYPES.censorship,
      FIELD_CARD_TYPES.manga,
      "custom_fields"
    );
    render(
      React.createElement(DialogFilterCards, { filter: makeFilterModel() })
    );

    const marks = () =>
      document.querySelectorAll(".filter-item-header .manga-tools-dialog-mark");
    await waitFor(() => {
      expect(marks().length).toBe(2);
    });
    const header = document.querySelector(
      `[data-type="${FIELD_CARD_TYPES.censorship}"] .filter-item-header .mr-auto`
    ) as HTMLElement;
    expect(header.querySelector(".manga-tools-dialog-mark")).toBeTruthy();
    expect(
      document.querySelector(
        '[data-type="custom_fields"] .filter-item-header .manga-tools-dialog-mark'
      ),
      "Stash's own card is not marked"
    ).toBeNull();

    header.innerHTML = "Censorship";
    await waitFor(() => {
      expect(marks().length).toBe(2);
      expect(header.querySelector(".manga-tools-dialog-mark")).toBeTruthy();
    });
  });
});
