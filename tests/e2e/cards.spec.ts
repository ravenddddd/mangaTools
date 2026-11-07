import { expect, test } from "@playwright/test";
import { openRoute, pluginLoaded } from "./helpers";

/**
 * The mark on a gallery card, on the real list.
 *
 * The card is Stash's, and the button is portalled into its popover row — so
 * this is the one place to see that the row is found in the page Stash actually
 * renders. The instance's required state is in `tests/e2e/README.md`: gallery 1
 * is marked manga, gallery 2 is not.
 */
test("the marked gallery's card carries the mark, and the unmarked one's does not", async ({
  page,
}) => {
  await openRoute(page, "/galleries");
  await pluginLoaded(page);

  const cardOf = (id: string) =>
    page
      .locator(".gallery-card")
      .filter({ has: page.locator(`a[href="/galleries/${id}"]`) })
      .first();

  const marked = cardOf("1");
  await expect(marked).toBeVisible();
  // The button lives inside Stash's own popover row, not beside it.
  await expect(marked.locator(".manga-tools-mark")).toHaveCount(1);

  // Not "no other card anywhere": the instance may hold more galleries than the
  // two this suite is about, and what the plugin promises is per card.
  await expect(cardOf("2").locator(".manga-tools-mark")).toHaveCount(0);
});
