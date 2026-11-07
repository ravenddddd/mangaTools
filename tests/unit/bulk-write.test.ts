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
import { client, mutations } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { DEFAULT_ICONS } from "../../src/icons/icon-model";
import { BulkFieldsRow, captureSelection } from "../../src/gallery/bulk";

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
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries");
  resetClient();
  mutations.length = 0;
  captureSelection(new Set<string>());
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
  NS.confirmUnmark = false;
});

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
    const chain = client.link as { __chain: unknown[] };
    const link = chain.__chain[0] as {
      request: (op: unknown, forward: unknown) => unknown;
    };

    let forwarded: {
      variables: { input: { custom_fields?: unknown } };
    } | null = null;
    const forward = (op: typeof forwarded) => {
      forwarded = op;
      return { map: (fn: (value: unknown) => unknown) => fn({ data: {} }) };
    };

    link.request(operation(), forward);

    const sent = forwarded as unknown as {
      variables: { input: { custom_fields?: unknown } };
    };
    expect(
      sent.variables.input.custom_fields,
      "a partial map, so the rest of every gallery's fields is left alone"
    ).toStrictEqual({ partial: { "plugin.mangaTools.language": "ja" } });
  });

  it("leaves the update alone when nothing was picked", async () => {
    await storeOf([
      { id: "1", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);
    captureSelection(new Set(["1"]));
    dialog();
    render(React.createElement(BulkFieldsRow));

    const chain = client.link as { __chain: unknown[] };
    const link = chain.__chain[0] as {
      request: (op: unknown, forward: unknown) => unknown;
    };
    let forwarded: unknown = null;
    const forward = (op: unknown) => {
      forwarded = op;
      return { map: (fn: (value: unknown) => unknown) => fn({ data: {} }) };
    };

    const sent = operation();
    link.request(sent, forward);

    expect(
      forwarded,
      "a bulk edit of something else goes out exactly as Stash built it"
    ).toBe(sent);
    expect(sent.variables.input).toStrictEqual({ ids: ["1"] });
  });
});
