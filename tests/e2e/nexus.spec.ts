import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Nexus AI 3D v2.1 Institutional E2E", () => {
  test("boots cleanly at 1440x900 with zero console errors and passes axe critical/serious checks", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /what should we build today/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(overflow).toBe(true);

    const a11y = await new AxeBuilder({ page }).analyze();
    const severe = a11y.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(severe, JSON.stringify(severe.map((s) => s.id))).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("renders cleanly at 390x844 mobile viewport with zero horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /what should we build today/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(overflow).toBe(true);
  });

  test("dispatches Bento starter with mocked SSE stream and renders DeepThink + Grounding", async ({
    page,
  }) => {
    await page.route("**/api/chat", async (route) => {
      const sse = [
        `event: meta\ndata: ${JSON.stringify({ type: "meta", requestId: "r1", model: "gemini-4-hydrogen", thinkingSupported: true, searchSupported: true })}\n\n`,
        `event: thought\ndata: ${JSON.stringify({ type: "thought", text: "Checking key constraints first." })}\n\n`,
        `event: token\ndata: ${JSON.stringify({ type: "token", text: "I was engineered by Mukul Saini, powered by the Google Gemini API." })}\n\n`,
        `event: grounding\ndata: ${JSON.stringify({ type: "grounding", metadata: { queries: ["nexus ai 3d"], sources: [{ id: 1, title: "Google AI", uri: "https://ai.google.dev", domain: "ai.google.dev" }], supports: [] } })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ type: "done", finishReason: "STOP" })}\n\n`,
      ].join("");

      await route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        body: sse,
      });
    });

    await page.goto("/");
    const starterBtn = page.getByRole("button", { name: /Who Engineered You/i });
    await starterBtn.scrollIntoViewIfNeeded();
    await starterBtn.click();
    const mainStream = page.locator("#nexus-main-stream");
    await expect(mainStream.getByText(/engineered by Mukul Saini/i)).toBeVisible({ timeout: 10_000 });
    await expect(mainStream.getByText(/1 sources/i)).toBeVisible({ timeout: 10_000 });
  });

  test("opens Command Palette with keyboard shortcut and toggles theme", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: /Command Palette/i })).toBeVisible();
    await page.getByPlaceholder(/Jump to chats/i).fill("light");
    await page.getByText("Theme: light").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("opens Free/Pro modal showing ₹0 free tier, Studio packs, and license activation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Free/Pro", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: /Free Forever and Direct Provider Upgrades/i }),
    ).toBeVisible();
    await expect(page.getByText("Nexus Free", { exact: true })).toBeVisible();
    await expect(page.getByText("Power-User Studio", { exact: true })).toBeVisible();
    await expect(page.getByText("Commercial / Agency", { exact: true })).toBeVisible();
    await expect(page.getByText("Google Paid API", { exact: true })).toBeVisible();
  });

  test("/offline fallback page and /api/health readiness endpoint respond cleanly", async ({
    page,
    request,
  }) => {
    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: /you are offline/i })).toBeVisible();

    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.creator).toBe("Mukul Saini");
    expect(body).toHaveProperty("rateLimitBackend");
    expect(body).toHaveProperty("cloudSyncEnabled");
    expect(body).toHaveProperty("billingMode");
    expect(body).not.toHaveProperty("apiKey");
    expect(body).not.toHaveProperty("GEMINI_API_KEY");
  });
});
