import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The filter dialog's Language card, on the real dialog.
 *
 * The plugin adds an option to the shared criterion list, so the card is
 * Stash's own UI until it is opened — and the body it opens into is drawn by the
 * plugin, from a mount point it has to find in the dialog's DOM. That is what
 * this checks: the card is in the list, and opening it draws the plugin's own
 * selection.
 */
test("the plugin's Language card opens in Stash's filter dialog", async ({
  page,
}) => {
  await openRoute(page, "/galleries");
  await pluginLoaded(page);

  // Stash's "edit filters" button — its title follows the UI language.
  await page.locator("button.filter-button").click();
  const dialog = page.locator(".edit-filter-dialog");
  await expect(dialog).toBeVisible();

  // The card is the plugin's option, labelled with Stash's own word for it.
  const card = dialog
    .locator("li, .card")
    .filter({ hasText: /^(语言|Language)$/ })
    .first();
  await expect(card).toBeVisible();
  await card.click();

  // Opening it draws the plugin's own body: a search box and the values.
  const body = page.locator(".manga-tools-dialog-card");
  await expect(body).toBeVisible();
  await expect(body.locator("input")).toHaveCount(1);
  await expect(body).toContainText(/Japanese|日语/);
});
