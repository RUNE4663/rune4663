import { expect, test } from "@playwright/test";

const PAGES = ["/", "/runes", "/launch", "/portfolio", "/pass", "/vault", "/editions", "/developers", "/labs", "/docs"];
const DEPLOYER = "0xb58de05cc819f7b04ca611f23e4be9e4be0c23f9";

test.beforeEach(async ({ page }, info) => {
  // Playwright is an automated browser, so the site skips the gate for it; gate tests pose as a person.
  if (info.title.startsWith("gate"))
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
      Object.defineProperty(Navigator.prototype, "userAgent", { get: () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
    });
});

for (const path of PAGES) {
  test(`${path} renders without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/WalletConnect|walletconnect|Lit is in dev/.test(m.text())) errors.push(m.text()); });
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    const html = (await page.content()).toLowerCase();
    expect(html).not.toContain(DEPLOYER);
    expect(html).not.toContain("github.com/rune4663");
    expect(errors).toEqual([]);
  });
}

test("landing lists every contract in the registry", async ({ page }) => {
  await page.goto("/");
  for (const n of ["RuneOriginRegistry", "RuneLaunchpad", "RuneMirrorToken", "RuneOriginPass", "RuneBlindBatch", "RuneMirrorVault", "RuneRewardRounds", "RunePQVault", "RuneEditions"]) {
    await expect(page.getByText(n).first()).toBeVisible();
  }
});

test("lifecycle track switches state on click", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /Flowing/ }).click();
  await expect(page.getByText("launchpad.buy(id, minOut)")).toBeVisible();
});

test("markets open into an Origin Passport with chart and terminal", async ({ page }) => {
  await page.goto("/runes");
  const first = page.locator("a[href^='/runes/']").first();
  await first.click();
  await expect(page.getByText("Origin Passport")).toBeVisible();
  await expect(page.getByText("Receipt chain")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Buy" })).toBeVisible();
});

test("theme toggle switches to dark", async ({ page }) => {
  await page.goto("/runes");
  await page.getByRole("button", { name: /theme|dark|light/i }).first().click();
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("gate: picking a rune dives into the landing page", async ({ page }) => {
  await page.goto("/");
  const gate = page.getByRole("dialog", { name: "Enter RUNE4663" });
  await expect(gate).toBeVisible({ timeout: 20_000 }); // the gate opens once the page hydrates
  // The stones drift, so the pointer goes straight to the button.
  await page.getByRole("button", { name: /Enter through Raido/ }).click({ force: true, timeout: 15_000 });
  await expect(page.locator("html")).not.toHaveClass(/splash/, { timeout: 10_000 });
  await expect(page.locator(".splash-root")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: /Bitcoin Runes. Building on Robinhood Chain/ })).toBeVisible();
});

test("gate: opens on every arrival, from another page or the logo on the landing page", async ({ page }) => {
  const gate = page.getByRole("dialog", { name: "Enter RUNE4663" });
  await page.goto("/runes");
  await page.getByRole("link", { name: "RUNE4663 home" }).click();
  await expect(gate).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.locator(".splash-root")).toBeHidden({ timeout: 5_000 });
  await page.getByRole("link", { name: "RUNE4663 home" }).click();
  await expect(gate).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(gate).toBeVisible({ timeout: 20_000 });
});

test("crawlers land straight on the page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-agent", "bot");
  await expect(page.locator("html")).not.toHaveClass(/splash/);
  await expect(page.getByRole("link", { name: /Launch a Rune/ }).first()).toBeVisible();
});

test("gate: skip intro opens the landing page", async ({ page }) => {
  await page.goto("/?intro");
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(page.locator(".splash-root")).toBeHidden({ timeout: 5_000 });
  await expect(page.getByRole("link", { name: /Launch a Rune/ }).first()).toBeVisible();
});

test("docs table of contents jumps to a section", async ({ page }) => {
  await page.goto("/docs");
  await page.getByRole("navigation", { name: "Docs" }).getByRole("link", { name: "Blind Batch" }).click();
  await expect(page).toHaveURL(/#batch$/);
  await expect(page.getByRole("heading", { name: "A fair opening with one clearing price." })).toBeInViewport();
});
