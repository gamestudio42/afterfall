import { expect, test } from "@playwright/test";
import { BIOMES, generatedBiome } from "../../packages/world/src/biome";
import { BIOME_VISUALS } from "../../packages/renderer/src/biomes";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} biomes render with loaded textures and retain the same city`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    if (kind === "real") {
      const { syntheticOverpass, syntheticTerrain } = await import("../../packages/world/tests/fixtures/osm");
      await page.route("**/api/interpreter", (route) => {
        const terrain = decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"');
        return route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(terrain ? { elements: syntheticTerrain() } : syntheticOverpass()),
        });
      });
      await page.route("**/elevation-tiles-prod/**", (route) => route.abort());
    }
    await page.goto("/");
    await page.getByTestId("new-game").click();
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else {
      await page.getByTestId("style-varied").click();
      await page.getByTestId("size-small").click();
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as Win).__afterfall.sim.city.biome)).toBe(
      kind === "real" ? "tropical-seasonal" : generatedBiome(4242),
    );
    const layout = await page.evaluate(() => JSON.stringify((window as unknown as Win).__afterfall.sim.city.buildings));
    await page.evaluate(() => cancelAnimationFrame((window as unknown as Win).__afterfall.raf));
    for (const biome of BIOMES) {
      await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", biome);
        g.sim.state.tick = 5 * 60 * 10;
        const park = g.sim.city.parks[0];
        g.renderer.rts.jumpTo(
          park ? park.rect.x + park.rect.w / 2 : g.sim.city.width / 2,
          park ? park.rect.y + park.rect.h / 2 : g.sim.city.height / 2,
        );
        g.renderer.rts.distance = g.renderer.rts.goalDistance = 115;
        g.renderer.rts.yaw = g.renderer.rts.goalYaw = 0.45;
      }, biome);
      await page.waitForFunction(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return r.vegetation?.group.visible && r.groundMats.ground.map;
      });
      const result = await page.evaluate(() => {
        const g = (window as unknown as Win).__afterfall;
        g.renderer.render(0.016);
        return {
          biome: g.sim.city.biome,
          imported: g.renderer.groundImported,
          tint: g.renderer.groundMats.ground.color.getHex(),
          layout: JSON.stringify(g.sim.city.buildings),
        };
      });
      expect(result.biome).toBe(biome);
      expect(result.layout).toBe(layout);
      expect(result.tint).toBe(result.imported ? BIOME_VISUALS[biome].urbanGround : BIOME_VISUALS[biome].ground);
      await page.screenshot({ path: testInfo.outputPath(`${kind}-${biome}.png`) });
    }
    expect(errors).toEqual([]);
  });
}

test("biome override is usable on a narrow menu and applies to the classic grid", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("biome").selectOption("cold");
  await page.getByTestId("seed").fill("4242");
  await page.screenshot({ path: testInfo.outputPath("biome-menu-mobile.png") });
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Win).__afterfall.sim.city.biome)).toBe("cold");
});
