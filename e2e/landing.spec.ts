import { expect, test } from "@playwright/test";

test("changing motion preferences clears the progress animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const bar = page.locator(".score i");
  await expect(bar).toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(bar).toHaveAttribute("style", /transform:.*scale/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(bar).toHaveCSS("transform", "none");
  await expect(page.locator(".paid")).toHaveCSS("opacity", "1");
  await expect(page.locator("#home h1")).toHaveCSS("transform", "none");
});

for (const width of [375, 820, 1440]) {
  test(`homepage and wallet onboarding at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: width === 375 ? "reduce" : "no-preference" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("reputation");
    await expect(page.locator("#home img")).toHaveJSProperty("complete", true);
    await expect(page.locator(".paid")).toHaveCSS("opacity", "1");
    expect(await page.locator("body").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/home-${width}.png` });
    if (width < 1024) {
      await page.getByRole("button", { name: "Open menu" }).click();
      await expect(page.getByRole("navigation", { name: "Primary mobile" })).toBeVisible();
      await page.getByRole("button", { name: "Close menu" }).click();
    }
    await expect(page.getByRole("navigation", { name: "Primary mobile" })).toHaveCount(0);
    await page.getByRole("radio", { name: "Dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: `test-results/dark-${width}.png` });
    await page.getByRole("radio", { name: "Light theme" }).click();
    const tabs = page.getByRole("tab");
    await tabs.first().click();
    await page.keyboard.press("ArrowDown");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    if (width === 375) {
      await expect(page.getByText("Resume walkthrough")).toBeHidden();
    } else {
      await page.getByText("Resume walkthrough").click();
      await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true", { timeout: 8500 });
    }
    await page.getByRole("link", { name: "Start lending" }).click();
    await expect(page.locator("#role-tab-lender")).toHaveAttribute("aria-pressed", "true", { timeout: 15000 });
    await page.locator("#role-tab-borrower").click();
    await expect(page.locator("#role-tab-borrower")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({ path: `test-results/auth-${width}.png` });
    await page.getByRole("button", { name: "Sign in with Stellar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const dialog = page.getByRole("dialog");
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Close wallet selection dialog" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.locator("button:enabled").last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign in with Stellar" })).toBeFocused();
    expect(errors).toEqual([]);
  });
}
