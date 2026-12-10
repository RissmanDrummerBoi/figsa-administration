import { expect, test } from "@playwright/test";

const DEMO_EMAIL = "super@figsa.local";
const DEMO_PASSWORD = "FigsaDemo2026!";

test.describe("public scoreboard", () => {
  test("is available without signing in and never exposes personal data", async ({ page, request }) => {
    const response = await request.get("/api/public/live-scores/");
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.live)).toBe(true);
    expect(Array.isArray(body.recent)).toBe(true);
    expect(Array.isArray(body.upcoming)).toBe(true);

    const serialized = JSON.stringify(body);
    for (const field of ["firstName", "lastName", "idNumber", "phone", "email", "addressLine1"]) {
      expect(serialized).not.toContain(`"${field}"`);
    }

    await page.goto("/live");
    await expect(page.getByRole("heading", { level: 1, name: "Live scores" })).toBeVisible();
    await expect(page.getByRole("link", { name: /administrator sign in/i })).toBeVisible();
    await expect(page.getByText("Live Scoreboard Demo").first()).toBeVisible();
    await expect(page.locator(".period-chip").first()).toBeVisible();
  });
});

test.describe("administrator workspace", () => {
  test("signs in and opens the scores page", async ({ page }) => {
    await page.goto("/");

    await page.getByLabel("Email address").fill(DEMO_EMAIL);
    await page.locator("#auth-password").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: /^Welcome,/ })).toBeVisible();

    await page.goto("/scores");
    await expect(page.getByRole("heading", { name: "Scores and results" })).toBeVisible();
    await expect(page.getByRole("link", { name: /public board/i })).toHaveAttribute("href", "/live");
  });

  test("keeps the events list usable on a phone viewport", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Email address").fill(DEMO_EMAIL);
    await page.locator("#auth-password").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: /^Welcome,/ })).toBeVisible();

    await page.goto("/events");
    await expect(page.getByRole("heading", { name: /events/i }).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
