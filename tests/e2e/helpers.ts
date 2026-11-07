import { expect, type Page } from "@playwright/test";

/**
 * Opens a page by client-side navigation.
 *
 * A direct `goto("/galleries/1")` is bounced back to the front page by the SPA,
 * so the shell is loaded first and the route pushed onto the history. The
 * plugin watches the URL, so what it draws appears a moment later.
 */
export async function openRoute(page: Page, route: string): Promise<void> {
  await page.goto("/");
  // The nav bar is the first thing the SPA renders on every page; waiting for it
  // means the router is mounted and the history push below will be heard.
  await page.waitForSelector("nav.top-nav", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, route);
}

/** Waits for the plugin to have loaded, by asking it for its diagnostics. */
export async function pluginLoaded(page: Page): Promise<void> {
  await expect
    .poll(
      () => page.evaluate(() => typeof window.MangaTools?.diag === "function"),
      { timeout: 20_000 }
    )
    .toBe(true);
}
