// @vitest-environment jsdom
/**
 * The sidebar-filter multiselect: which fields are offered, what is shown as
 * selected, and how hidden filters are written back.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { settings, type SettingsPatch } from "../../src/core/settings";
import { SidebarFiltersSetting } from "../../src/features/settings/sidebar-filters-setting";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.sidebarFilters = null;
});

const mount = (persist: (patch: SettingsPatch) => void = () => {}) => {
  const { container } = render(
    React.createElement(SidebarFiltersSetting, { persist })
  );
  return {
    container,
    select: container.querySelector(
      "#mangaTools-sidebarFilters"
    ) as HTMLSelectElement,
  };
};

const chooseOnly = (select: HTMLSelectElement, value: string) => {
  for (const option of select.options) option.selected = option.value === value;
  fireEvent.change(select);
};

describe("SidebarFiltersSetting", () => {
  it("offers all four filters and selects them when the setting is unset", () => {
    const { select } = mount();
    expect(
      [...select.options].map((option) => option.value).filter(Boolean)
    ).toEqual(["language", "censorship", "translationGroup", "original"]);
    expect([...select.selectedOptions].map((option) => option.value)).toEqual([
      "language",
      "censorship",
      "translationGroup",
      "original",
    ]);
  });

  it("writes the selected filters", () => {
    const persist = vi.fn();
    const { select } = mount(persist);
    chooseOnly(select, "language");

    expect(persist).toHaveBeenCalledWith({
      sidebarFilters: new Set(["language"]),
    });
  });

  it("writes hidden filters back as on when a field is off", () => {
    settings.fieldCensorship = false;
    const persist = vi.fn();
    const { select } = mount(persist);
    expect([...select.options].map((option) => option.value)).not.toContain(
      "censorship"
    );
    chooseOnly(select, "language");

    expect(persist).toHaveBeenCalledWith({
      sidebarFilters: new Set(["censorship", "language"]),
    });
  });

  it("is omitted when no filter field is on", () => {
    settings.fields = false;
    const { select } = mount();
    expect(select).toBeNull();
  });
});
