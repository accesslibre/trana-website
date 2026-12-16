import { test, expect } from "@playwright/test";

test("glossary filter and reset work through the keyboard", async ({
  page,
}) => {
  await page.goto("/glossari-em/", { waitUntil: "domcontentloaded" });

  const search = page.getByRole("searchbox", { name: "Busca un terme" });
  const status = page.locator("#gl-status");
  const empty = page.locator("[data-gl-empty]");
  const reset = page.getByRole("link", { name: "mostra’ls tots" });
  const terms = page.locator("[data-gl-term]");
  const allTermCount = await terms.count();

  // Reach the search field using the real keyboard tab order.
  for (let step = 0; step < 40; step++) {
    if (await search.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(search).toBeFocused();

  // Search for Mielina using keyboard input.
  await page.keyboard.type("mielina");

  const mielina = terms.filter({
    has: page.locator("dt", { hasText: /^Mielina$/ }),
  });

  await expect(mielina).toBeVisible();

  const firstVisibleCount = await page
    .locator("[data-gl-term]:visible")
    .count();
  expect(firstVisibleCount).toBeGreaterThan(0);

  await expect(status).toHaveText(
    firstVisibleCount === 1 ? "1 terme" : `${firstVisibleCount} termes`,
  );
  await expect(empty).toBeHidden();

  // Replace the query with a value that should return no results.
  await search.press("ControlOrMeta+A");
  await page.keyboard.type("zztest987");

  await expect(mielina).toBeHidden();
  await expect(empty).toBeVisible();
  await expect(status).toHaveText("0 termes");

  // Reach the reset link through Tab and activate it with Enter.
  for (let step = 0; step < 60; step++) {
    if (await reset.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }

  await expect(reset).toBeFocused();
  await page.keyboard.press("Enter");

  // The complete list returns and focus moves back to the search field.
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(empty).toBeHidden();
  await expect(page.locator("[data-gl-term]:visible")).toHaveCount(
    allTermCount,
  );

  // Typing again must work without clicking the search field.
  await page.keyboard.type("mielina");
  await expect(mielina).toBeVisible();

  const secondVisibleCount = await page
    .locator("[data-gl-term]:visible")
    .count();
  expect(secondVisibleCount).toBeGreaterThan(0);

  await expect(status).toHaveText(
    secondVisibleCount === 1 ? "1 terme" : `${secondVisibleCount} termes`,
  );
});
