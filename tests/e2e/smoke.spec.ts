import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The baseline, on a real Stash.
 *
 * This is not a feature suite: it only answers what no unit test can — that
 * Stash loads the bundle and that the management half mounts into Stash's own
 * pages. Everything about what those surfaces say is the vitest suite's
 * business; a specific browser check is written as a temporary script.
 */
test("the management half loads on a gallery page", async ({ page }) => {
  await openRoute(page, "/galleries/1");
  await pluginLoaded(page);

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
