import { expect, test } from "@playwright/test";

test.describe("Nexus AI 3D v2.0 E2E", () => {
  test("boots cleanly with zero console errors and no horizontal overflow", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /what should we build today/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(overflow).toBe(true);
    expect(consoleErrors).toEqual([]);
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
    await page.getByRole("button", { name: /Who Engineered You/i }).click();
    await expect(page.getByText(/engineered by Mukul Saini/i).first()).toBeVisible();
    await expect(page.getByText(/1 sources/i)).toBeVisible();
  });

  test("opens Command Palette with keyboard shortcut and toggles theme", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: /Command Palette/i })).toBeVisible();
    await page.getByPlaceholder(/Jump to chats/i).fill("light");
    await page.getByText("Theme: light").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("/api/health responds cleanly without leaking keys", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.creator).toBe("Mukul Saini");
    expect(body).not.toHaveProperty("apiKey");
    expect(body).not.toHaveProperty("GEMINI_API_KEY");
  });
});
