/**
 * `configurePlugin` replaces the whole settings map, so two overlapping
 * read-modify-write passes can drop one key. The store serializes the writes;
 * these tests hold one write open while the next starts.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { answers, queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import {
  readPluginSettings,
  writePluginSettings,
} from "../../src/core/settings/transport";

beforeEach(() => {
  resetClient();
});

describe("writePluginSettings", () => {
  it("keeps both keys when two writes overlap", async () => {
    answers.pluginConfig = { mangaTools: { existing: "kept" } };

    await Promise.all([
      writePluginSettings({ first: 1 }),
      writePluginSettings({ second: 2 }),
    ]);

    expect(answers.pluginConfig.mangaTools).toStrictEqual({
      existing: "kept",
      first: 1,
      second: 2,
    });
  });

  it("does not block the next write when one fails", async () => {
    answers.pluginConfig = { mangaTools: { existing: "kept" } };
    answers.failMutations = true;

    await expect(writePluginSettings({ first: 1 })).rejects.toThrow(
      "the write was refused"
    );
    answers.failMutations = false;
    await writePluginSettings({ second: 2 });

    expect(answers.pluginConfig.mangaTools).toStrictEqual({
      existing: "kept",
      second: 2,
    });
  });
});

describe("readPluginSettings", () => {
  it("reads this plugin's own map, not another plugin's", async () => {
    answers.pluginConfig = {
      stashDiscoverLite: { recentDays: "30" },
      mangaTools: { fields: "true" },
    };
    await expect(readPluginSettings(true)).resolves.toStrictEqual({
      fields: "true",
    });
  });

  it("shares one request between concurrent readers", async () => {
    answers.pluginConfig = { mangaTools: { recentDays: "30" } };
    const [a, b] = await Promise.all([
      readPluginSettings(),
      readPluginSettings(),
    ]);
    expect(a).toStrictEqual({ recentDays: "30" });
    expect(b).toBe(a);
    expect(
      queries.filter((query) => query.text.includes("configuration")).length
    ).toBe(1);
  });
});
