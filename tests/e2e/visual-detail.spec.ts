import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";

test("inspection portraits follow survivor identity and panels stay usable on a narrow screen", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.unitParts.length && r.infectedParts.length && r.buildings.materials.residential.map;
  });
  const ids = await page.evaluate(() => {
    const g = (window as any).__afterfall;
    g.command({ type: "setBase", building: 0 });
    g.setSpeed(0);
    g.sim.update(0, 0);
    const ids = [...g.sim.survivors()].map((e: any) => e.id);
    (window as any).__afterfallUi.getState().set({ selectedUnits: [ids[0]], selectedBuilding: -1, guideDismissed: true });
    return ids;
  });
  expect(ids).toHaveLength(4);
  const portrait = page.getByTestId("portrait");
  await expect(portrait).toBeVisible();
  const first = await portrait.getAttribute("src");
  await page.screenshot({ path: info.outputPath("survivor-panel.png") });
  await page.evaluate((id) => (window as any).__afterfallUi.setState({ selectedUnits: [id] }), ids[1]);
  await expect(portrait).not.toHaveAttribute("src", first!);
  const second = await portrait.getAttribute("src");
  const cache = await page.evaluate((id) => {
    const r = (window as any).__afterfall.renderer;
    const count = r.portraits.size;
    const target = r.renderer.getRenderTarget();
    const a = r.survivorPortrait(id),
      b = r.survivorPortrait(id);
    return { same: a === b, count, after: r.portraits.size, targetRestored: target === r.renderer.getRenderTarget() };
  }, ids[1]);
  expect(cache.same && cache.targetRestored).toBe(true);
  expect(cache.after).toBe(cache.count);
  for (const [name, data] of [
    ["portrait-one", first],
    ["portrait-two", second],
  ]) {
    expect(data).toMatch(/^data:image\/png;base64,/);
    await writeFile(info.outputPath(`${name}.png`), Buffer.from(data!.split(",")[1], "base64"));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("open-panel").click();
  await expect(portrait).toBeVisible();
  const panel = page.getByTestId("side-panel");
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.getByTestId("auto-work").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("auto-work")).toBeInViewport();
  await page.getByTestId("auto-work").focus();
  await expect(page.getByTestId("auto-work")).toBeFocused();
  await page.getByTestId("auto-work").press("Enter");
  await page.screenshot({ path: info.outputPath("survivor-mobile.png") });
  await page.getByTestId("close-panel").click();
  await expect(page.getByTestId("open-panel")).toBeVisible();
  if (process.env.DETAIL_SHOT) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => (window as any).__afterfallUi.getState().set({ selectedUnits: [], selectedBuilding: 1 }));
    await expect(page.getByTestId("side-panel")).toBeVisible();
    await page.screenshot({ path: info.outputPath("building-panel.png") });
    await page.evaluate(() => {
      const w = window as any;
      w.__afterfall.sim.state.pendingEvent = { eventId: "refugees", tick: w.__afterfall.sim.state.tick };
      const ui = w.__afterfallUi.getState();
      ui.set({ frame: ui.frame + 1 });
    });
    await expect(page.getByTestId("event-modal")).toBeVisible();
    await page.screenshot({ path: info.outputPath("event-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath("event-mobile.png") });
  }
  expect(errors).toEqual([]);
});
