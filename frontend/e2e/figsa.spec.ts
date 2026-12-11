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

test.describe("public registration", () => {
  test("registers a player and checks the active status and level", async ({ page }) => {
    const unique = `${Date.now()}-${test.info().project.name}`;
    const email = `e2e-player-${unique}@example.com`;

    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Register and check your profile" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "New registration" })).toBeVisible();

    await page.getByLabel("First name").fill("E2E");
    await page.getByLabel("Surname").fill("Player");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Province").selectOption({ label: "Gauteng" });
    const districts = page.locator("#registration-district option");
    await expect(districts).not.toHaveCount(1);
    await page.getByLabel("District").selectOption({ index: 1 });
    const municipalities = page.locator("#registration-municipality option");
    await expect(municipalities).not.toHaveCount(1);
    await page.getByLabel("Municipality").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Submit registration" }).click();

    await expect(page.getByRole("heading", { name: "Registration received" })).toBeVisible();
    const profile = page.locator(".registration-profile");
    await expect(profile.getByText("Account active")).toBeVisible();
    await expect(profile.getByText("No, not active")).toBeVisible();
    await expect(profile.getByText("Not yet assigned")).toBeVisible();

    const summary = await profile.innerText();
    const match = summary.match(/FIG-\d{4}-[A-Z0-9]{6}/);
    expect(match).not.toBeNull();
    const reference = match![0];

    await page.getByRole("button", { name: "Check this profile" }).click();
    await expect(page.getByRole("heading", { name: "Check profile status" })).toBeVisible();
    await page.getByLabel("Registration reference").fill(reference);
    await page.getByLabel("Email or phone number").fill(email);
    await page.getByRole("button", { name: "Check status" }).click();

    await expect(page.getByText(reference)).toBeVisible();
    await expect(page.getByText("Pending review").first()).toBeVisible();
    await expect(page.getByText("Not yet assigned").first()).toBeVisible();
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
