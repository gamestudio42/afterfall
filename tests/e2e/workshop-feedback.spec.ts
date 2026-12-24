import { expect, test } from "@playwright/test";

test("workshop activity keeps its tool sound without construction dust", async ({ page }, info) => {
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => (window as any).__afterfall.renderer.vfx.dustReady);
  const initial = await page.evaluate(() => {
    const g = (window as any).__afterfall;
    cancelAnimationFrame(g.raf);
    g.setSpeed(0);
    g.ignoreMouse = true;
    return (window as any).__afterfallAudio().played.build ?? 0;
  });
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const g = (window as any).__afterfall;
          const at = g.renderer.groundPoint(0, 0);
          g.sim.emitFx("craft", at.x, at.y);
          g.step(0.1);
          return (window as any).__afterfallAudio().played.build ?? 0;
        }),
      { timeout: 30000 },
    )
    .toBeGreaterThan(initial);
  const activity = await page.evaluate(() => {
    const g = (window as any).__afterfall;
    return { particles: g.renderer.vfx.active, sprites: g.renderer.vfx.pool.filter((m: any) => m.visible).length };
  });
  expect(activity).toEqual({ particles: 0, sprites: 0 });
  if (process.env.WORKSITE_SHOT) await page.screenshot({ path: info.outputPath("workshop.png") });
  const construction = await page.evaluate(() => {
    const g = (window as any).__afterfall,
      at = g.renderer.groundPoint(0, 0);
    g.sim.emitFx("build", at.x, at.y);
    g.step(0.1);
    return g.renderer.vfx.pool.filter((m: any) => m.visible).length;
  });
  expect(construction).toBeGreaterThan(0);
  if (process.env.WORKSITE_SHOT) await page.screenshot({ path: info.outputPath("construction.png") });
});
