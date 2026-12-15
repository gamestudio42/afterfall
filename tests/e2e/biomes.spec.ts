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
    for (const biome of [...BIOMES, "cold"] as const) {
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
          snowGround: g.renderer.groundMats.ground.userData.snowSurface ?? null,
          snowRoof: g.renderer.buildings.materials.roof.userData.snowSurface ?? null,
          buildingRegion: g.renderer.buildings.materials.roof.userData.buildingRegion.value.toArray(),
          snowFacade: g.renderer.buildings.materials.residential.userData.snowSurface ?? null,
          layout: JSON.stringify(g.sim.city.buildings),
        };
      });
      expect(result.biome).toBe(biome);
      expect(result.buildingRegion).toEqual([BIOME_VISUALS[biome].dampness, BIOME_VISUALS[biome].sediment]);
      expect(result.snowGround).toBe(biome === "snow" ? "ground" : null);
      expect(result.snowRoof).toBe(biome === "snow" ? "roof" : null);
      expect(result.snowFacade).toBeNull();
      expect(result.layout).toBe(layout);
      expect(result.tint).toBe(result.imported ? BIOME_VISUALS[biome].urbanGround : BIOME_VISUALS[biome].ground);
      await page.screenshot({ path: testInfo.outputPath(`${kind}-${biome}.png`) });
      if (biome === "snow") {
        for (const [mode, label] of [
          ["resources", /Recursos|Resources/],
          ["danger", /Ameaças|Threats/],
          ["none", /Normal/],
        ] as const) {
          await page.getByRole("button", { name: label, exact: true }).click();
          const tint = await page.evaluate(() => {
            const r = (window as unknown as Win).__afterfall.renderer;
            r.refreshBuildingColors();
            r.render(0.016);
            return r.buildings.materials.roof.userData.snowTint.value;
          });
          expect(tint).toBe(mode === "none" ? 0 : 1);
          await page.screenshot({ path: testInfo.outputPath(`${kind}-snow-${mode}.png`) });
        }
      }
    }
    expect(errors).toEqual([]);
  });
}

test("biome override is usable on a narrow menu and applies to the classic grid", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("biome").selectOption("snow");
  await page.getByTestId("seed").fill("4242");
  await page.screenshot({ path: testInfo.outputPath("biome-menu-mobile.png") });
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Win).__afterfall.sim.city.biome)).toBe("snow");
});
