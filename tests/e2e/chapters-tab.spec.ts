import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The Chapters tab, on a real page.
 *
 * Stash draws the tab and its panel; the plugin takes the panel over — it takes
 * over Stash's own Create button (which then opens *its* form) and adds its
 * bulk-editor entry beside it. Both leave a marker on Stash's markup, which is
 * what makes the takeover visible from outside:
 *
 *   `data-manga-reader-taken` on the Create button, `#manga-reader-chapters-bulk`.
 *
 * The import control is deliberately not asserted: it is drawn only when Stash
 * has chapter rows to bring over, and these galleries have none.
 */
async function openChaptersTab(
  page: import("@playwright/test").Page
): Promise<void> {
  // The tab reads the mark from the store, so it needs the first answer.
  await expect
    .poll(
      () => page.evaluate(() => window.MangaTools?.settingsLoaded === true),
      { timeout: 20_000 }
    )
    .toBe(true);

  // The UI language decides the label; match either spelling.
  const tab = page
    .locator(".gallery-tabs .nav-link")
    .filter({ hasText: /章节|Chapters/ })
    .first();
  await expect(tab).toBeVisible();
  await tab.click();
}

test("a managed gallery's Chapters tab is the plugin's", async ({ page }) => {
  await openRoute(page, "/galleries/1");
  await pluginLoaded(page);
  await openChaptersTab(page);

  // Stash's Create button is now the way into the plugin's form…
  const create = page.locator("[data-manga-reader-taken]");
  await expect(create).toHaveCount(1);
  // …and the bulk entry sits beside it.
  await expect(page.locator("#manga-reader-chapters-bulk")).toBeVisible();

  // Pressing it draws the plugin's own form, inside the panel it took over.
  await create.click();
  await expect(page.locator(".container form")).toHaveCount(1);
});

test("a gallery the plugin does not manage keeps Stash's tab untouched", async ({
  page,
}) => {
  await openRoute(page, "/galleries/2");
  await pluginLoaded(page);
  await openChaptersTab(page);

  await expect(page.locator("[data-manga-reader-taken]")).toHaveCount(0);
  await expect(page.locator("#manga-reader-chapters-bulk")).toHaveCount(0);
  // Stash's own Create button, untouched.
  await expect(
    page.getByRole("button", { name: /创建章节|Create Chapter/ }).first()
  ).toBeVisible();
});
