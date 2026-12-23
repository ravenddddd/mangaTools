// @vitest-environment jsdom
/**
 * What the management half hangs itself off, once.
 *
 * Ported from the registration block of `tests/sections/02-settings.js`. A
 * patch onto a component name Stash does not have registers happily and simply
 * never fires — the callback is pushed onto a list nobody reads — so the one
 * thing worth pinning is that every surface the plugin draws is registered,
 * with the order it asked for.
 */
import { describe, expect, it } from "vitest";
import { patches } from "./fakes/plugin-api";
import "../../src/manage";
import { installSettingsCardLink } from "../../src/features/settings/settings-card";

installSettingsCardLink();

const targetsOf = (order: "before" | "instead" | "after") =>
  patches.filter((patch) => patch.order === order).map((patch) => patch.target);

describe("patch registration", () => {
  it("registers the patches that replace or wrap a component", () => {
    // CustomFields (plural, the container), not CustomField: the latter is a
    // plain React.FC, so patching it reports no error and never runs.
    expect(targetsOf("instead")).toContain("CustomFieldsInput");
    expect(targetsOf("instead")).toContain("CustomFieldInput");
    expect(targetsOf("instead")).toContain("CustomFields");
    // The plugin's settings moved to its own page, so Stash's plugin settings
    // component is left alone; the card's header row gets the link instead.
    expect(targetsOf("instead")).not.toContain("PluginSettings");
    expect(targetsOf("before")).toContain("SettingGroup");
  });

  it("adds to Stash's own output rather than replacing it, where it can", () => {
    // After-patches leave the original component uncalled — one with hooks
    // inside cannot be broken by them — and let the output pass through
    // untouched when the plugin has nothing to add.
    for (const target of [
      "GalleryCard.Overlays",
      "GalleryCard.Popovers",
      "RatingSystem",
      "FilteredGalleryList",
      "FilteredGalleryList.SidebarSections",
    ]) {
      expect(targetsOf("after"), target).toContain(target);
    }
  });

  it("wraps GalleryList instead of replacing it, and observes its selection first", () => {
    // Two patches on one target is allowed: Stash runs the before-functions
    // first and passes their result on to the instead-functions.
    expect(targetsOf("before")).toContain("GalleryList");
    expect(targetsOf("instead")).toContain("GalleryList");
  });
});
