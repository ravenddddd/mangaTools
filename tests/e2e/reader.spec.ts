import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The reading half, on a real Stash.
 *
 * This is the one thing the unit suite cannot prove about the reader: that the
 * takeover finds Stash's lightbox in the page it actually renders, claims it,
 * and draws its own pages beside the carousel. What the pages *are* — pairing,
 * order, chapters — is tested where it can be, directly.
 */
test("a marked gallery is read in the plugin's lightbox", async ({ page }) => {
  await openRoute(page, "/galleries/1");
  await pluginLoaded(page);

  // Stash's own grid, opened the way a reader opens it.
  const thumb = page.locator(".image-card-preview-image").first();
  await expect(thumb).toBeVisible();
  await thumb.click();

  const lightbox = page.locator(".Lightbox");
  await expect(lightbox).toBeVisible();
  await expect(
    lightbox,
    "the takeover marks the lightbox as its own"
  ).toHaveClass(/manga-reader-active/);

  // And draws the pages itself, beside the carousel it hid.
  await expect(page.locator(".manga-reader-spread img").first()).toBeVisible();
  await expect(page.locator(".manga-reader-chrome")).toBeVisible();
});

/** Opens gallery 1's lightbox, as the first spec does */
async function openReader(
  page: import("@playwright/test").Page
): Promise<void> {
  await openRoute(page, "/galleries/1");
  await pluginLoaded(page);
  await page.locator(".image-card-preview-image").first().click();
  await expect(page.locator(".Lightbox")).toHaveClass(/manga-reader-active/);
  await expect(page.locator(".manga-reader-spread img").first()).toBeVisible();
}

test("a turn moves the reader, and the bar wakes for it", async ({ page }) => {
  await openReader(page);

  const page0 = page.locator(".manga-reader-spread img").first();
  const before = await page0.getAttribute("src");
  expect(before).toBeTruthy();

  await page.keyboard.press("ArrowRight");
  await expect(
    page.locator(".manga-reader-spread img").first(),
    "the page on show is a different one"
  ).not.toHaveAttribute("src", before as string);

  // The bar is the plugin's own; a turn is what brings it out of `is-idle`.
  const bar = page.locator(".manga-reader-progress");
  await expect(bar).toBeVisible();
  await expect(bar).not.toHaveClass(/is-idle/);
});
