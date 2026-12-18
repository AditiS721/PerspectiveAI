import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
test("analysis, edit history and exports", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByText("Analyze a drawing").click();
  await page.locator("input[type=file]").setInputFiles("public/Corner.jpg");
  await page.getByText("Analyze drawing", { exact: true }).click();
  await expect(page.locator(".score")).toBeVisible({ timeout: 20000 });
  await page.locator(".issues button").first().click();
  await expect(page.locator(".inspect article")).toContainText("Edge");
  const field = page.getByLabel("VP 1 x", { exact: true });
  const x = await field.inputValue();
  await field.fill("-600");
  await field.press("Enter");
  await expect(page.locator(".inspect")).toContainText("Manual geometry");
  await page.getByTitle("Undo").click();
  await expect(field).toHaveValue(x);
  await page.getByTitle("Redo").click();
  await expect(field).toHaveValue("-600");
  await page.getByText("Projects", { exact: true }).click();
  await page.getByText("Corner.jpg", { exact: true }).click();
  await expect(field).toHaveValue("-600");
  await page.locator(".canvas").hover();
  await page.mouse.wheel(0, -20);
  for (const format of [
    "Analysis PNG",
    "Transparent PNG",
    "SVG",
    "PDF",
    "Original",
    "JSON",
    "Project",
  ]) {
    const d = page.waitForEvent("download", { timeout: 10000 });
    await page.getByLabel("Export", { exact: true }).selectOption(format);
    const data = await fs.readFile(await (await d).path());
    expect(data.length).toBeGreaterThan(200);
    if (format.includes("PNG"))
      expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([
        2400, 1160,
      ]);
    if (format === "SVG")
      expect(data.toString()).toContain('viewBox="0 0 2400 1160"');
    if (format === "Original")
      expect(data.equals(await fs.readFile("public/Corner.jpg"))).toBe(true);
    if (format === "JSON")
      expect(JSON.parse(data.toString()).vps[0][0]).toBe(-600);
    if (format === "PDF") expect(data.subarray(0, 4).toString()).toBe("%PDF");
  }
  expect(errors).toEqual([]);
});
test("mobile drawers and file errors", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByText("Analyze a drawing").click();
  const input = page.locator("input[type=file]");
  await input.setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("bad"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await input.setInputFiles("public/Cube.png");
  await page.getByText("Analyze drawing", { exact: true }).click();
  await page.getByTitle("Toggle inspector").click();
  await expect(page.locator(".inspect")).toContainText("One-point");
  await page.getByTitle("Toggle tools").click();
  await expect(page.getByRole("heading", { name: "Layers" })).toBeVisible();
});
