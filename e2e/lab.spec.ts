import { test, expect } from "@playwright/test";

test("test a rule, then check it on the hidden season", async ({ page }) => {
  await page.goto("/leaderboard");
  await page.getByRole("link", { name: "Giant Killer" }).click();

  await expect(page.getByLabel("Bet on")).toHaveValue("underdog");
  await expect(page.getByLabel("Odds from")).toHaveValue("5");
  await expect(page.getByRole("region", { name: "Result" })).toContainText("2020–21 to 2024–25");

  const real = page.getByRole("region", { name: "The real test" });
  await expect(real).not.toContainText("Return");
  await real.getByRole("button", { name: "Test my rule" }).click();
  await expect(real).toContainText("Return per 100 PC");

  // A new rule hides the last season again, and counts as another try.
  await page.getByLabel("League").selectOption("E0");
  await expect(real).not.toContainText("Return");
  await expect(page.getByText(/You've tried 2 rules/)).toBeVisible();
  await expect(page).toHaveURL(/league=E0/);
});
