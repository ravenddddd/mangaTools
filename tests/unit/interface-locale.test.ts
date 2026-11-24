// @vitest-environment jsdom
/**
 * The interface language the DOM surfaces read: Stash's, not the browser's.
 */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { PluginState } from "./fakes/plugin-api";
import {
  loadInterfaceLocale,
  localeNow,
  subscribeLocale,
} from "../../src/core/interface-locale";

describe("interface locale", () => {
  it("asks Stash, and tells the listeners", async () => {
    PluginState.currentLocale = "zh-CN";
    const seen: string[] = [];
    const stop = subscribeLocale((locale) => seen.push(locale));

    const locale = await loadInterfaceLocale();

    expect(locale).toBe("zh-CN");
    expect(localeNow()).toBe("zh-CN");
    expect(seen).toContain("zh-CN");
    stop();
  });
});
