// @vitest-environment jsdom
/**
 * What the bulk dialog's Apply actually sends.
 *
 * Ported from `tests/sections/09-bulk.js`'s write path. The dialog builds its
 * mutation from private state, so the last point the plugin and the dialog are
 * both present is the outgoing GraphQL operation: the link this installs merges
 * the pending fields into it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { client, FakeObservable, mutations } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { settings } from "../../src/core/settings";
import { NO_LANGUAGE } from "../../src/core/fields/languages";
import { recordPendingFields } from "../../src/core/fields/pending-fields";
import { pendingValuesOf } from "./fakes/pending";
import {
  BulkFieldsRow,
  captureSelection,
} from "../../src/features/gallery/bulk";

/** A bulk dialog, as Stash draws one */
function dialog(): void {
  document.body.innerHTML = `
    <form>
      <div data-field="rating"><label>Rating</label></div>
      <div data-field="studio"><label>Studio</label></div>
    </form>`;
}

/** The dialog's own Apply, as Apollo hands it to the chain */
function operation() {
  return {
    query: {
      definitions: [
        {
          kind: "OperationDefinition",
          selectionSet: {
            selections: [{ name: { value: "bulkGalleryUpdate" } }],
          },
        },
      ],
    },
    variables: { input: { ids: ["1"] } },
  };
}

beforeEach(() => {
  // Blank the dialog before unmounting, so the rows throw away the previous
  // case's pending values the way a closed dialog does.
  document.body.innerHTML = "";
  cleanup();
  window.history.replaceState({}, "", "/galleries");
  resetClient();
  mutations.length = 0;
  captureSelection(new Set<string>());
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.icons = { ...DEFAULT_ICONS };
  settings.confirmUnmark = false;
  settings.deleteOnUnmark = false;
});

const MANGA = { "plugin.mangaTools.manga": "true" };

function linkRequest(): {
  request: (op: unknown, forward: (op: unknown) => unknown) => FakeObservable;
} {
  const chain = client.link as { __chain: unknown[] };
  return chain.__chain[0] as {
    request: (op: unknown, forward: (op: unknown) => unknown) => FakeObservable;
  };
}

const languageControl = () =>
  document.querySelector(
    'select[id="manga_tools_language"]'
  ) as HTMLSelectElement;

/** Runs Apply with a forward whose observer the test can resolve or reject. */
function deferredRequest(): {
  result: FakeObservable;
  observer: () => {
    next(value: unknown): void;
    error(error: unknown): void;
    complete(): void;
  } | null;
} {
  let observer: {
    next(value: unknown): void;
    error(error: unknown): void;
    complete(): void;
  } | null = null;
  const forward = () =>
    new FakeObservable((current) => {
      observer = current;
      return { unsubscribe() {} };
    });
  return {
    result: linkRequest().request(operation(), forward),
    observer: () => observer,
  };
}

/** Subscribes to a link result while discarding its values */
const subscribe = (result: unknown) =>
  (result as { subscribe(observer: object): void }).subscribe({});

/** A synchronous downstream observable, as Apollo's forward returns */
const syncObservable = () =>
  new FakeObservable((observer) => {
    observer.next({ data: {} });
    observer.complete();
    return { unsubscribe() {} };
  });

/** Runs the dialog's own Apply through the chain the plugin installed, and
 * returns what it merged into the operation's custom fields */
function applyCustomFields(op: unknown = operation()): unknown {
  let forwarded: unknown = null;
  const forward = (current: unknown) => {
    forwarded = current;
    return syncObservable();
  };
  subscribe(linkRequest().request(op, forward));
  return (
    forwarded as {
      variables?: { input?: { custom_fields?: unknown } };
    } | null
  )?.variables?.input?.custom_fields;
}

/** Picks a value in one of the dialog's rows */
function pick(id: string, value: string): void {
  const select = document.querySelector(
    `select[id="${id}"]`
  ) as HTMLSelectElement;
  expect(select, `the ${id} row`).toBeTruthy();
  fireEvent.change(select, { target: { value } });
}

/** A selection with the dialog open over it */
async function openFor(
  ids: string[],
  galleries: { id: string; custom_fields?: Record<string, string> }[]
): Promise<void> {
  await storeOf(galleries);
  captureSelection(new Set(ids));
  dialog();
  render(React.createElement(BulkFieldsRow));
}

describe("the bulk write", () => {
  it("carries the values picked in the dialog into the dialog's own update", async () => {
    await storeOf([
      { id: "1", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);
    captureSelection(new Set(["1"]));
    dialog();
    render(React.createElement(BulkFieldsRow));

    const select = document.querySelector(
      'select[id="manga_tools_language"]'
    ) as HTMLSelectElement;
    expect(select, "the language row is there to pick from").toBeTruthy();
    fireEvent.change(select, { target: { value: "ja" } });

    // The link the row installed on the client, in front of the chain it replaced.
    const link = linkRequest();

    let forwarded: {
      variables: { input: { custom_fields?: unknown } };
    } | null = null;
    const forward = (op: unknown) => {
      forwarded = op as typeof forwarded;
      return syncObservable();
    };

    subscribe(link.request(operation(), forward));

    const sent = forwarded as unknown as {
      variables: { input: { custom_fields?: unknown } };
    };
    expect(
      sent.variables.input.custom_fields,
      "a partial map, so the rest of every gallery's fields is left alone"
    ).toStrictEqual({ partial: { "plugin.mangaTools.language": "ja" } });
  });

  it("drops hidden field choices when the mark is returned to leave alone", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: {} }]);
    const mark = () =>
      document.querySelector("#manga_tools_manga") as HTMLInputElement;
    fireEvent.click(mark());
    pick("manga_tools_language", "ja");
    fireEvent.click(mark());

    expect(
      applyCustomFields(),
      "the hidden language choice is not written without the mark"
    ).toBeUndefined();
  });

  it("leaves the update alone when nothing was picked", async () => {
    await storeOf([
      { id: "1", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);
    captureSelection(new Set(["1"]));
    dialog();
    render(React.createElement(BulkFieldsRow));

    const link = linkRequest();
    let forwarded: unknown = null;
    const forward = (op: unknown) => {
      forwarded = op;
      return syncObservable();
    };

    const sent = operation();
    subscribe(link.request(sent, forward));

    expect(
      forwarded,
      "a bulk edit of something else goes out exactly as Stash built it"
    ).toBe(sent);
    expect(sent.variables.input).toStrictEqual({ ids: ["1"] });
  });

  it("sends a picked value once, not on every Apply after it", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");
    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.language": "ja" },
    });

    expect(
      applyCustomFields(),
      "the pending value is dropped, so a second Apply sends nothing"
    ).toBeUndefined();
  });

  it("drops group and original pendings after a successful update", async () => {
    await openFor(
      ["1"],
      [
        {
          id: "1",
          custom_fields: {
            ...MANGA,
            "plugin.mangaTools.translationGroup": "Lily Manga",
          },
        },
      ]
    );
    pick("manga_tools_translation_group", "Lily Manga");
    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.translationGroup": "Lily Manga" },
      remove: ["plugin.mangaTools.original"],
    });

    expect(
      applyCustomFields(),
      "the group and original pendings are cleared too"
    ).toBeUndefined();
  });

  it("finds the bulk operation after another definition in the document", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");

    const withFragment = operation();
    (withFragment.query.definitions as unknown[]).unshift({
      kind: "FragmentDefinition",
      name: { value: "GalleryFields" },
    });

    expect(applyCustomFields(withFragment)).toStrictEqual({
      partial: { "plugin.mangaTools.language": "ja" },
    });
  });

  it("disables the rows while Apply is in flight and restores them on failure", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");

    const pending = deferredRequest();
    const errors: unknown[] = [];
    pending.result.subscribe({
      error: (error) => errors.push(error),
    });
    await waitFor(() => {
      expect(
        languageControl().disabled,
        "the rows are disabled while waiting"
      ).toBe(true);
    });

    act(() => {
      pending.observer()?.error(new Error("refused"));
    });
    await waitFor(() => {
      expect(
        languageControl().disabled,
        "the rows return after a failure"
      ).toBe(false);
    });
    expect(errors.length, "the error still reaches Stash").toBe(1);
    expect(languageControl().value, "the pending value is kept for retry").toBe(
      "ja"
    );
    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.language": "ja" },
    });
  });

  it("keeps pending values when GraphQL errors arrive in a result", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");

    const pending = deferredRequest();
    const results: unknown[] = [];
    pending.result.subscribe({
      next: (result) => results.push(result),
    });
    await waitFor(() => expect(languageControl().disabled).toBe(true));

    const errored = { errors: [{ message: "refused" }], data: {} };
    act(() => {
      pending.observer()?.next(errored);
      pending.observer()?.complete();
    });
    await waitFor(() => {
      expect(
        languageControl().disabled,
        "the rows return after a GraphQL error"
      ).toBe(false);
    });
    expect(results, "the response still reaches Stash").toStrictEqual([
      errored,
    ]);
    expect(languageControl().value, "the pending value is kept for retry").toBe(
      "ja"
    );
    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.language": "ja" },
    });
  });

  it("re-enables the rows and clears pending values after success", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");

    const pending = deferredRequest();
    pending.result.subscribe({});
    await waitFor(() => expect(languageControl().disabled).toBe(true));

    act(() => {
      pending.observer()?.next({ data: {} });
      pending.observer()?.complete();
    });
    await waitFor(() => {
      expect(languageControl().disabled, "the rows return after success").toBe(
        false
      );
    });
    expect(
      applyCustomFields(),
      "the successful update cleared the pending value"
    ).toBeUndefined();
  });

  it("drops stale quiet writes for the fields a bulk update carries", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", "ja");
    recordPendingFields("1", {
      "plugin.mangaTools.language": "fr",
      "plugin.mangaTools.censorship": "censored",
    });
    recordPendingFields("2", { "plugin.mangaTools.language": "fr" });

    const pending = deferredRequest();
    pending.result.subscribe({});
    await waitFor(() => expect(languageControl().disabled).toBe(true));

    act(() => {
      pending.observer()?.next({ data: {} });
      pending.observer()?.complete();
    });
    await waitFor(() => expect(languageControl().disabled).toBe(false));

    expect(
      pendingValuesOf("1"),
      "the bulk-written field is superseded; other quiet writes stay"
    ).toStrictEqual({ "plugin.mangaTools.censorship": "censored" });
    expect(
      pendingValuesOf("2"),
      "another gallery is untouched by this update"
    ).toStrictEqual({ "plugin.mangaTools.language": "fr" });
  });

  it("writes the mark and a picked value in one update", async () => {
    await openFor(["1", "8"], [{ id: "1", custom_fields: MANGA }]);
    // 1 + 8 is a mix, so the mark is what has to be set before the fields exist.
    fireEvent.click(
      document.querySelector("#manga_tools_manga") as HTMLElement
    );
    pick("manga_tools_language", "ja");

    expect(applyCustomFields()).toStrictEqual({
      partial: {
        "plugin.mangaTools.manga": "true",
        "plugin.mangaTools.language": "ja",
      },
    });
  });
});

describe("removing a value across a selection", () => {
  it("writes the remove entry as a delete, not as an empty value", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);

    pick("manga_tools_language", "__manga_tools_remove__");
    expect(
      applyCustomFields(),
      "the clear button already means 'leave this field alone'; this is its opposite"
    ).toStrictEqual({ remove: ["plugin.mangaTools.language"] });

    pick("manga_tools_censorship", "__manga_tools_remove__");
    expect(applyCustomFields()).toStrictEqual({
      remove: ["plugin.mangaTools.censorship"],
    });
  });

  it("takes the translation group with a 'no language' answer", async () => {
    await openFor(["1"], [{ id: "1", custom_fields: MANGA }]);
    pick("manga_tools_language", NO_LANGUAGE);

    // A work with no language of its own was not translated, so it is the
    // original and any group goes — said as one write.
    expect(applyCustomFields()).toStrictEqual({
      partial: {
        "plugin.mangaTools.language": NO_LANGUAGE,
        "plugin.mangaTools.original": "true",
      },
      remove: ["plugin.mangaTools.translationGroup"],
    });
  });

  it.each([
    true,
    false,
  ])("clears raw when a translation group is typed (original shown: %s)", async (showOriginal) => {
    settings.fieldOriginal = showOriginal;
    await openFor(
      ["1"],
      [
        {
          id: "1",
          custom_fields: {
            ...MANGA,
            "plugin.mangaTools.original": "true",
          },
        },
      ]
    );
    const group = document.querySelector(
      'select[id="manga_tools_translation_group"]'
    ) as HTMLSelectElement & { mangaInputChange: (text: string) => void };
    group.mangaInputChange("New Group");

    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.translationGroup": "New Group" },
      remove: ["plugin.mangaTools.original"],
    });
  });

  it("keeps clearing raw when a pending group is set on a mixed selection", async () => {
    await openFor(
      ["1", "2"],
      [
        {
          id: "1",
          custom_fields: {
            ...MANGA,
            "plugin.mangaTools.language": "ja",
            "plugin.mangaTools.original": "true",
          },
        },
        {
          id: "2",
          custom_fields: {
            ...MANGA,
            "plugin.mangaTools.language": "ja",
            "plugin.mangaTools.translationGroup": "Old Group",
          },
        },
      ]
    );
    const group = document.querySelector(
      'select[id="manga_tools_translation_group"]'
    ) as HTMLSelectElement & { mangaInputChange: (text: string) => void };
    group.mangaInputChange("New Group");
    fireEvent.click(
      document.querySelector(".manga-tools-original") as HTMLElement
    );

    expect(applyCustomFields()).toStrictEqual({
      partial: { "plugin.mangaTools.translationGroup": "New Group" },
      remove: ["plugin.mangaTools.original"],
    });
  });

  it("sets a group whose name equals the remove sentinel", async () => {
    await openFor(
      ["1"],
      [
        {
          id: "1",
          custom_fields: {
            ...MANGA,
            "plugin.mangaTools.translationGroup": "__manga_tools_remove__",
          },
        },
      ]
    );
    pick("manga_tools_translation_group", "__manga_tools_remove__");

    expect(applyCustomFields()).toStrictEqual({
      partial: {
        "plugin.mangaTools.translationGroup": "__manga_tools_remove__",
      },
      remove: ["plugin.mangaTools.original"],
    });
  });
});

describe("unmarking a selection", () => {
  const LANGUAGE = "plugin.mangaTools.language";
  const CENSORSHIP = "plugin.mangaTools.censorship";
  const MARK = "plugin.mangaTools.manga";

  const selection = () =>
    openFor(
      ["1", "2"],
      [
        {
          id: "1",
          custom_fields: {
            [MARK]: "true",
            [LANGUAGE]: "ja",
            [CENSORSHIP]: "censored",
          },
        },
        { id: "2", custom_fields: { [MARK]: "true" } },
      ]
    );

  it("removes every field the selection carries, when the setting says so", async () => {
    settings.deleteOnUnmark = true;
    await selection();
    fireEvent.click(
      document.querySelector("#manga_tools_manga") as HTMLElement
    );

    // One mutation covers N galleries and names one key list, so the list is the
    // union of what any of them carries — removing a key a gallery does not have
    // is a no-op on the server.
    expect(applyCustomFields()).toStrictEqual({
      remove: [MARK, LANGUAGE, CENSORSHIP],
    });
  });

  it("removes only the mark when the setting promised to keep the values", async () => {
    settings.deleteOnUnmark = false;
    await selection();
    fireEvent.click(
      document.querySelector("#manga_tools_manga") as HTMLElement
    );

    expect(applyCustomFields()).toStrictEqual({ remove: [MARK] });
  });
});
