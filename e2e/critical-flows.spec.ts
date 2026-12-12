import { expect, test } from "@playwright/test";

const API = process.env.E2E_API_URL ?? "http://127.0.0.1:4000";

test("API health and OpenAPI document are reachable", async ({ request }) => {
  const health = await request.get(`${API}/health`);
  expect(health.ok()).toBeTruthy();
  expect((await health.json()).status).toBe("ok");

  const ready = await request.get(`${API}/ready`);
  expect(ready.ok()).toBeTruthy();

  const spec = await request.get(`${API}/docs/openapi.json`);
  expect(spec.ok()).toBeTruthy();
  const document = await spec.json();
  expect(document.openapi).toMatch(/^3\./);
  expect(document.paths["/api/v1/quotes"]).toBeTruthy();
});

test("policyholder can sign in and see their dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("you@example.com").fill("customer@insurecore.test");
  await page.getByPlaceholder("Your password").fill("Customer@12345");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Good day");
  await expect(page.getByText("Active policies")).toBeVisible();
});

test("staff can review the claims register and audit trail", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("you@example.com").fill("admin@insurecore.test");
  await page.getByPlaceholder("Your password").fill("Admin@12345");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByRole("link", { name: "Claims" }).first().click();
  await expect(page).toHaveURL(/\/claims/);
  await expect(page.getByRole("heading", { name: "Claims register" })).toBeVisible();

  await page.getByRole("link", { name: "Audit trail" }).click();
  await expect(page.getByRole("heading", { name: "Audit trail" })).toBeVisible();
  await expect(page.getByText("entry", { exact: false }).first()).toBeVisible();
});

test("unauthenticated visitors are redirected away from the app", async ({ page }) => {
  await page.goto("/policies");
  await expect(page).toHaveURL(/\/login/);
});

test("public landing page presents products and sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Insurance, engineered around/ })).toBeVisible();
  await expect(page.getByText("Auto Secure")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});
