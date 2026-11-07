import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The mark on a gallery card, on the real list.
 *
 * The card is Stash's, and the button is portalled into its popover row — so
 * this is the one place to see that the row is found in the page Stash actually
 * renders. Exactly one gallery on the test instance is marked, which is what
 * makes "one mark, on that card" an assertion rather than a guess.
 */
test("the marked gallery's card carries the mark, and only it", async ({
  page,
}) => {
  await openRoute(page, "/galleries");
  await pluginLoaded(page);

  const card = page
    .locator(".gallery-card")
    .filter({ has: page.locator('a[href="/galleries/1"]') })
    .first();
  await expect(card).toBeVisible();

  // The button lives inside Stash's own popover row, not beside it.
  await expect(card.locator(".manga-tools-mark")).toHaveCount(1);

  // And no other card on the list has one.
  await expect(page.locator(".manga-tools-mark")).toHaveCount(1);

  const other = page
    .locator(".gallery-card")
    .filter({ has: page.locator('a[href="/galleries/2"]') })
    .first();
  await expect(other.locator(".manga-tools-mark")).toHaveCount(0);
});
