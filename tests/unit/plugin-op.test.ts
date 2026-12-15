// @vitest-environment jsdom
/**
 * The shared `runPluginOperation` helper: one GraphQL mutation carrying the
 * plugin id and the operation's args map, answering what the backend returned.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { runPluginOp } from "../../src/core/plugin-op";

beforeEach(() => {
  resetClient();
  mutations.length = 0;
});

describe("runPluginOp", () => {
  it("sends the args map through runPluginOperation and returns its answer", async () => {
    answers.pluginOperation = { state: "ok" };

    await expect(
      runPluginOp({ mode: "demo", value: "x" })
    ).resolves.toStrictEqual({ state: "ok" });

    expect(mutations.length).toBe(1);
    expect(mutations[0].text).toContain("runPluginOperation");
    expect(mutations[0].variables).toStrictEqual({
      plugin_id: "mangaTools",
      args: { mode: "demo", value: "x" },
    });
  });
});
