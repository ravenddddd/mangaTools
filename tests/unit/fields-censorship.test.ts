// @vitest-environment jsdom
/** The censorship field's values, labels, icon and shared option list. */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { render } from "@testing-library/react";
import * as React from "react";
import { normalizeCensorship } from "../../src/core/fields/censorship";
import {
  CensorshipIcon,
  censorshipLabel,
  censorshipOptions,
} from "../../src/features/fields/censorship";

describe("the censorship field", () => {
  it("normalises stored values case-insensitively", () => {
    expect(normalizeCensorship(" Censored ")).toBe("censored");
    expect(normalizeCensorship("UNCENSORED")).toBe("uncensored");
    expect(normalizeCensorship("maybe")).toBe("");
    expect(normalizeCensorship(null)).toBe("");
  });

  it("labels non-canonical values as their canonical state", () => {
    expect(censorshipLabel("Censored")).toBe(censorshipLabel("censored"));
    expect(censorshipLabel("Uncensored")).toBe(censorshipLabel("uncensored"));
    expect(censorshipLabel("maybe")).toBe(censorshipLabel(""));
  });

  it("draws the icon for a non-canonical spelling", () => {
    const { container } = render(
      React.createElement(CensorshipIcon, { value: "Censored" })
    );
    expect(
      container.querySelector(".manga-tools-censorship-icon")
    ).toBeTruthy();
  });

  it("offers both values with their localised labels", () => {
    expect(censorshipOptions()).toStrictEqual([
      { value: "censored", label: censorshipLabel("censored"), flag: null },
      { value: "uncensored", label: censorshipLabel("uncensored"), flag: null },
    ]);
  });
});
