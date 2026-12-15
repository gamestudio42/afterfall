import { expect, test } from "@playwright/test";
import { BIOME_VISUALS } from "../../packages/renderer/src/biomes";
import { moodAt } from "../../packages/renderer/src/post";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} regional daylight keeps the shared night and fog range`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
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
      await page.getByTestId("seed").fill("3");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => cancelAnimationFrame((window as unknown as Win).__afterfall.raf));
    let nightReference: unknown;
    for (const biome of ["arid", "snow", "temperate"] as const) {
      await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", biome);
        const r = g.renderer;
        r.setWeather("clear", true);
        r.rts.jumpTo(g.sim.city.width / 2, g.sim.city.height / 2);
        r.rts.distance = r.rts.goalDistance = 160;
        r.rts.yaw = r.rts.goalYaw = 0.45;
        r.rts.pitch = r.rts.goalPitch = 0.26;
      }, biome);
      await page.waitForFunction(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return r.vegetation?.group.visible && r.groundMats.ground.map;
      });
      for (const phase of ["day", "night"] as const) {
        const view = page.getByRole("button", { name: phase === "day" ? /Normal/ : /Ameaças|Threats/, exact: true });
        await view.click();
        await expect(view).toHaveClass(/active/);
        const result = await page.evaluate((phase) => {
          const g = (window as unknown as Win).__afterfall;
          g.sim.state.tick = (phase === "day" ? 5 : 15) * 60 * 10;
          g.renderer.refreshBuildingColors();
          g.uiTimer = 0.3;
          g.step(0.016);
          const r = g.renderer;
          const sky = r.skyDome.mesh.material.uniforms;
          const grade = r.postFx?.effects ? r.postFx.output.uniforms : null;
          return {
            overlay: r.overlay,
            daylight: r.daylight,
            sun: r.sun.color.getHex(),
            fill: r.hemi.color.getHex(),
            ground: r.hemi.groundColor.getHex(),
            intensities: [r.sun.intensity, r.hemi.intensity, r.scene.environmentIntensity],
            skyVisible: r.skyDome.mesh.visible,
            horizon: sky.uHorizon.value.toArray(),
            background: r.scene.background.toArray(),
            fog: r.scene.fog.color.toArray(),
            range: [r.scene.fog.near, r.scene.fog.far],
            grade: grade ? { shadows: grade.uShadows.value.toArray(), highlights: grade.uHighlights.value.toArray() } : null,
          };
        }, phase);
        expect(result.overlay).toBe(phase === "day" ? "none" : "danger");
        expect(result.skyVisible).toBe(true);
        expect(result.horizon).toEqual(result.background);
        expect(result.fog).toEqual(result.background);
        expect(result.range).toEqual(phase === "day" ? [225, 660] : [190, 560]);
        if (phase === "day") {
          const palette = BIOME_VISUALS[biome].atmosphere;
          expect(result.daylight).toBe(1);
          expect(result.sun).toBe(palette.sun);
          expect(result.fill).toBe(palette.skyFill);
          expect(result.ground).toBe(palette.groundFill);
          if (result.grade) expect(result.grade).toEqual({ shadows: palette.shadows, highlights: palette.highlights });
        } else {
          expect(result.daylight).toBe(0);
          expect(result.sun).toBe(0x8ea6e6);
          expect(result.fill).toBe(0x6a84cc);
          expect(result.ground).toBe(0x232838);
          if (result.grade) {
            const mood = moodAt(0);
            expect(result.grade).toEqual({ shadows: mood.shadows, highlights: mood.highlights });
          }
          nightReference ??= result;
          expect(result).toEqual(nightReference);
        }
        await page.screenshot({ path: testInfo.outputPath(`${kind}-${biome}-${phase}.png`) });
      }
    }
    // Also exercise the lighting fallback without the post chain.
    const fallback = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.renderer.setPost("off");
      g.sim.state.tick = 5 * 60 * 10;
      g.renderer.render(0.016);
      return { enabled: g.renderer.postEnabled, sun: g.renderer.sun.color.getHex(), fill: g.renderer.hemi.color.getHex() };
    });
    expect(fallback).toEqual({
      enabled: false,
      sun: BIOME_VISUALS.temperate.atmosphere.sun,
      fill: BIOME_VISUALS.temperate.atmosphere.skyFill,
    });
    expect(errors).toEqual([]);
  });
}
