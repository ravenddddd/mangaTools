// @vitest-environment jsdom
/**
 * `MangaTools.diag()` — the inputs the guards read, for a console.
 *
 * Ported from `tests/reader/16-diagnostics.js` and the diagnostic block of
 * `tests/sections/08-card.js`. Nothing in the plugin reads it; it exists because
 * the two things that decide whether a row is drawn — a patch onto a component
 * Stash may not have, and a guard reading a route the plugin may never have
 * learned — are silent by construction.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { fieldHosts, ensureFieldHost } from "../../src/features/gallery/hosts";
import "../../src/features/gallery/diag";
import * as mtDiag from "../../src/features/gallery/diag";

const diag = () => mtDiag.diag();

beforeEach(() => {
  document.body.innerHTML = "";
  resetClient();
  window.history.replaceState({}, "", "/galleries/1");
  fieldHosts.edit = null;
  fieldHosts.bulk = null;
});

describe("what the plugin makes of the page it is on", () => {
  it("reports the path, the route and the gallery", async () => {
    await storeOf([
      { id: "1", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);
    const report = diag();

    expect(report.url).toBe("/galleries/1");
    expect(report.path).toBe("/galleries/1");
    expect(report.galleryContext).toBe(true);
    expect(report.galleryId).toBe("1");
  });

  it("says whether the half started, and whether it hears navigation", () => {
    const report = diag();
    // Nothing called start() in this world — which is what a page where the
    // management half failed to install looks like.
    expect(report.started).toBe(false);
    expect(report.locationListener).toBe(false);
    expect(
      report.eventApi,
      "the fake Stash has the event; a real one without it is the case the log exists for"
    ).toBe(true);
  });

  it("reports a mount point as attached, detached or none", () => {
    expect(diag().hosts).toStrictEqual([
      ["edit", "none"],
      ["bulk", "none"],
    ]);

    document.body.innerHTML =
      '<form><div class="form-group" data-field="studio_id"></div></form>';
    expect(ensureFieldHost()).toBeTruthy();
    expect(diag().hosts).toContainEqual(["edit", "attached"]);

    // React dropped the node out of the document while the plugin still portals
    // into it — the case the word "detached" exists for.
    const host = fieldHosts.edit;
    host?.remove();
    expect(diag().hosts).toContainEqual(["edit", "detached"]);
  });

  it("counts the bulk rows, which says whether they ever ran", () => {
    // 0 with a dialog open means the RatingSystem patch did not fire, not that a
    // guard said no.
    expect(typeof diag().bulkRenders).toBe("number");
  });
});
