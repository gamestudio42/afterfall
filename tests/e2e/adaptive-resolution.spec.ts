import { expect, test } from "@playwright/test";

test("adaptive scale reaches both render targets without resizing the HTML controls", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto("/?characters=reference&quality=high&post=off");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => (window as any).__afterfall.renderer.unitParts.length);
  const before = await page.getByRole("button", { name: "Ajuda", exact: true }).boundingBox();
  const result = await page.evaluate(() => {
    const g = (window as any).__afterfall,
      r = g.renderer;
    cancelAnimationFrame(g.raf);
    g.setSpeed(0);
    r.setPost("on");
    // Exercise the hardware-only governor deterministically in software CI.
    Object.defineProperty(r, "gpuName", { value: "test hardware adapter" });
    for (let i = 0; i < 300; i++) r.observeFrame(40);
    return {
      requested: r.resolutionScale,
      actual: r.renderer.getPixelRatio(),
      dpr: Math.min(devicePixelRatio, 2),
      canvas: [r.canvas.width, r.canvas.height],
      scene: [r.postFx.composer.readBuffer.width, r.postFx.composer.readBuffer.height],
      quality: r.quality,
    };
  });
  expect(result.requested).toBe(0.6);
  expect(result.actual).toBeCloseTo(result.dpr * result.requested);
  expect(result.canvas).toEqual([600, 360]);
  expect(result.scene).toEqual(result.canvas);
  expect(result.quality).toBe("high");
  expect(await page.getByRole("button", { name: "Ajuda", exact: true }).boundingBox()).toEqual(before);
});
