import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The plugin, on a real Stash.
 *
 * The two things below are the ones no unit test can answer: that Stash loads
 * the bundle and the management half starts, and that what it patches into
 * Stash's own pages is actually on those pages. Everything about *what* those
 * surfaces say is the vitest suite's business.
 */
test("the management half loads on a gallery page", async ({ page }) => {
  await openRoute(page, "/galleries/1");
  await pluginLoaded(page);

  const diag = await page.evaluate(() => window.MangaTools?.diag());
  expect(diag?.started).toBe(true);
  expect(diag?.galleryContext).toBe(true);
  expect(diag?.galleryId).toBe("1");

  // The toolbar's mount point, with the switch in it.
  await expect(page.locator(".manga-tools-manga-toggle")).toBeVisible();
  await expect(page.locator(".manga-tools-toolbar-host")).toHaveCount(1);
});

test("the sidebar sections are on the gallery list", async ({ page }) => {
  await openRoute(page, "/galleries");
  await pluginLoaded(page);

  // One section per field, in the list's own sidebar.
  await expect(page.locator(".sidebar-list-filter").first()).toBeVisible();
  await expect(
    page.locator(".sidebar-list-filter .manga-tools-sidebar-mark").first()
  ).toBeVisible();
});
