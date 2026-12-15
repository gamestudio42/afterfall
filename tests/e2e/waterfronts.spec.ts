import { expect, test } from "@playwright/test";
import { BIOME_VISUALS } from "../../packages/renderer/src/biomes";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} waterfronts keep their crossings while changing regional materials`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    if (kind === "real") {
      const { FIXTURE_CENTER, syntheticOverpass, syntheticTerrain } = await import("../../packages/world/tests/fixtures/osm");
      const { lat, lon } = FIXTURE_CENTER;
      const kLon = 111_320 * Math.cos((lat * Math.PI) / 180);
      // A crossing along the central rotated street, away from the camera pan limit.
      const bridge = {
        type: "way",
        id: 9101,
        tags: { man_made: "bridge" },
        geometry: [
          [-11, 20],
          [-1, 20],
          [-19, 80],
          [-29, 80],
          [-11, 20],
        ].map(([x, y]) => ({
          lat: lat - y / 111_132,
          lon: lon + x / kLon,
        })),
      };
      await page.route("**/api/interpreter", (route) => {
        const terrain = decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"');
        return route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(terrain ? { elements: [...syntheticTerrain(), bridge] } : syntheticOverpass()),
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
      await page.getByTestId("seed").fill("3");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    const baseline = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
      return { waters: JSON.stringify(g.sim.city.waters), navigation: Array.from(g.sim.grid.kind) };
    });
    let geometry: string | undefined;
    for (const biome of ["tropical-humid", "arid", "cold", "snow", "temperate"] as const) {
      await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", biome);
        g.sim.state.tick = 5 * 60 * 10;
        const deck = g.renderer.scene.getObjectByName("bridge-decks");
        const p = deck.geometry.getAttribute("position");
        // Frame the first deck, rather than the centre of all bridges in a city.
        const x = (p.getX(0) + p.getX(1) + p.getX(2)) / 3;
        const z = (p.getZ(0) + p.getZ(1) + p.getZ(2)) / 3;
        g.renderer.rts.jumpTo(x, z);
        g.renderer.rts.distance = g.renderer.rts.goalDistance = 100;
        g.renderer.rts.yaw = g.renderer.rts.goalYaw = 0.45;
      }, biome);
      await page.waitForFunction(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return r.vegetation?.group.visible && r.groundMats.ground.map;
      });
      const result = await page.evaluate(() => {
        const g = (window as unknown as Win).__afterfall;
        g.uiTimer = 0.3;
        g.step(0.016);
        const meshes = ["water", "quays", "bridge-decks", "bridge-parapets"].map((n) => g.renderer.scene.getObjectByName(n));
        const water = meshes[0].material;
        return {
          colours: Object.values(water.userData.waterColours).map((u: any) => u.value.toArray()),
          waterSnow: water.userData.snowSurface ?? null,
          banks: [meshes[1], meshes[3]].filter(Boolean).map((m) => ({
            colour: m.material.color.getHex(),
            snow: m.material.userData.snowSurface ?? null,
          })),
          geometry: JSON.stringify(meshes.map((m) => (m ? Array.from(m.geometry.getAttribute("position").array) : null))),
          waters: JSON.stringify(g.sim.city.waters),
          navigation: Array.from(g.sim.grid.kind),
        };
      });
      const palette = BIOME_VISUALS[biome].water;
      expect(result.colours).toEqual([palette.shallow, palette.deep, palette.edge]);
      expect(result.waterSnow).toBeNull();
      expect(result.banks).toEqual(Array(kind === "real" ? 2 : 1).fill({ colour: palette.stone, snow: biome === "snow" ? "roof" : null }));
      expect(result.waters).toBe(baseline.waters);
      expect(result.navigation).toEqual(baseline.navigation);
      geometry ??= result.geometry;
      expect(result.geometry).toBe(geometry);
      await page.screenshot({ path: testInfo.outputPath(`${kind}-${biome}.png`) });
    }
    expect(errors).toEqual([]);
  });
}
