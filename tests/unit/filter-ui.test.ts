// @vitest-environment jsdom
/** Shared filter presentation helpers and tag marking. */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { render } from "@testing-library/react";
import * as React from "react";
import {
  flagElement,
  taggedField,
  translationGroupOptions,
  visibleOptions,
  writeTagLabels,
} from "../../src/features/filters/filter-ui";

beforeEach(() => {
  resetClient();
});

describe("filter presentation helpers", () => {
  it("draws row flags with both the shared size and row spacing classes", () => {
    const { container } = render(
      React.createElement(React.Fragment, null, flagElement("jp"))
    );
    const flag = container.querySelector(".fi") as HTMLElement;
    expect(flag.className).toContain("manga-tools-flag");
    expect(flag.className).toContain("manga-tools-row-flag");
  });

  it("keeps chosen translation groups whose names shadow Object properties", () => {
    const options = translationGroupOptions({
      modifier: "",
      included: ["constructor", "__proto__", "toString"],
      excluded: [],
    });
    const values = options.map((option) => option.value);
    expect(values).toContain("constructor");
    expect(values).toContain("__proto__");
    expect(values).toContain("toString");
  });

  it("keeps unknown languages from the selection so they can be toggled", () => {
    const options = visibleOptions({
      modifier: "",
      included: ["qaa"],
      excluded: ["qab"],
    });
    const included = options.find((option) => option.value === "qaa");
    const excluded = options.find((option) => option.value === "qab");
    expect(included, "an unknown included language has a row").toBeTruthy();
    expect(excluded, "an unknown excluded language has a row").toBeTruthy();
    expect(included?.label).toBe("qaa");
    expect(included?.flag).toBeNull();
  });

  it("refuses to guess the field for an unknown tag name", () => {
    expect(() => taggedField("missing")).toThrow("unknown tagged filter field");
  });

  it("stamps the tag mark even when the label text already matches", () => {
    const tag = document.createElement("span");
    tag.className = "tag-item";
    tag.appendChild(document.createTextNode("Language is Japanese"));
    document.body.appendChild(tag);

    writeTagLabels(
      [tag],
      ["Language is Japanese"],
      "data-manga-tools-language"
    );
    expect(tag.getAttribute("data-manga-tools-language")).toBe(
      "Language is Japanese"
    );
  });
});
