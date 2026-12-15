import { expect, test } from "@playwright/test";

const PAGES = ["/", "/runes", "/launch", "/portfolio", "/pass", "/vault", "/editions", "/developers", "/labs"];
const DEPLOYER = "0xb58de05cc819f7b04ca611f23e4be9e4be0c23f9";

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
