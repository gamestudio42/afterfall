import { expect, test } from "@playwright/test";
import { tickAt } from "../../packages/shared/src/time";
import { weatherFor } from "../../packages/renderer/src/weather";

for (const kind of ["generated", "real"] as const) {
  test(`${kind} winter precipitation draws sparse flakes with wind instead of rain`, async ({ page }, info) => {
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
    await page.goto("/?quality=high");
    await page.getByTestId("new-game").click();
    if (kind === "real") await page.getByTestId("map-real").click();
    else await page.getByTestId("seed").fill("4242");
    await page.getByTestId("biome").selectOption("snow");
    await page.getByTestId(kind === "real" ? "start-real" : "start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("speed-0").click();
    await page.waitForFunction(() => {
      const g = (window as any).__afterfall;
      return g.renderer.groundMats.ground.map && g.audio?.soundscape.has("wind");
    });
    expect(await page.evaluate(() => (window as any).__afterfall.renderer.weather)).toBe("clear");
    await page.evaluate(() => cancelAnimationFrame((window as any).__afterfall.raf));

    const seed = await page.evaluate(() => (window as any).__afterfall.sim.state.seed);
    const day = Array.from({ length: 40 }, (_, i) => i + 2).find((d) => weatherFor(seed, d, "snow") === "snow")!;
    expect(day).toBeDefined();
    await page.evaluate(
      (tick) => {
        const g = (window as any).__afterfall;
        g.sim.state.tick = tick;
        g.renderer.setWeather(null, true);
        const rts = g.renderer.rts;
        rts.jumpTo(g.sim.city.width / 2, g.sim.city.height / 2);
        rts.distance = rts.goalDistance = 115;
        // Software rendering may take seconds per frame. Publish the HUD through
        // the real loop explicitly instead of waiting for the RAF-driven UI cadence.
        g.uiTimer = 0.3;
        g.step(0.016);
      },
      tickAt(day, 12),
    );
    await expect(page.getByTestId("weather")).toContainText(/Neve|Snowfall/);

    for (const distance of [60, 115, 320]) {
      const result = await page.evaluate((distance) => {
        const g = (window as any).__afterfall,
          r = g.renderer;
        r.rts.distance = r.rts.goalDistance = distance;
        r.render(0.016);
        // Compare identical frozen frames with only the flake draw toggled.
        const capture = () => {
          if (r.postEnabled) r.postFx.render();
          else r.renderer.render(r.scene, r.rts.camera);
          const gl = r.renderer.getContext();
          const pixels = new Uint8Array(r.canvas.width * r.canvas.height * 4);
          gl.readPixels(0, 0, r.canvas.width, r.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return pixels;
        };
        r.snowfall.points.visible = false;
        const bare = capture();
        r.snowfall.points.visible = true;
        const snow = capture();
        r.snowfall.points.material.uniforms.uTime.value += 1;
        const moved = capture();
        let changed = 0;
        let animated = 0;
        for (let i = 0; i < bare.length; i += 4) {
          if (Math.max(...[0, 1, 2].map((c) => Math.abs(bare[i + c] - snow[i + c]))) > 2) changed++;
          if (Math.max(...[0, 1, 2].map((c) => Math.abs(moved[i + c] - snow[i + c]))) > 2) animated++;
        }
        g.updateSoundscape(g.sim, { x: r.rts.target.x, y: r.rts.target.z }, 0.016);
        return {
          changed: changed / (bare.length / 4),
          animated: animated / (bare.length / 4),
          rain: r.rain.lines.visible,
          wetness: r.groundMats.roads.roughness,
          rainAudio: g.audio.soundscape.get("rain")?.level ?? 0,
          windAudio: g.audio.soundscape.get("wind")?.level ?? 0,
        };
      }, distance);
      expect(result.changed).toBeGreaterThan(0.00001);
      expect(result.changed).toBeLessThan(0.03);
      expect(result.animated).toBeGreaterThan(0.00001);
      expect(result.rain).toBe(false);
      expect(result.wetness).toBeCloseTo(0.9);
      expect(result.rainAudio).toBe(0);
      expect(result.windAudio).toBeGreaterThan(0);
      console.log("SNOWFALL", { kind, distance, ...result });
      await page.screenshot({ path: info.outputPath(`snow-${distance}.png`) });
    }
    await page.getByRole("button", { name: /Ameaças|Threats/, exact: true }).click();
    await page.evaluate(
      (tick) => {
        const r = (window as any).__afterfall.renderer;
        (window as any).__afterfall.sim.state.tick = tick;
        r.rts.distance = r.rts.goalDistance = 115;
        r.refreshBuildingColors();
        r.render(1);
        const g = (window as any).__afterfall;
        g.uiTimer = 0.3;
        g.step(0.016);
      },
      tickAt(day, 23),
    );
    await page.screenshot({ path: info.outputPath("snow-night-threats.png") });

    const reset = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        r = g.renderer;
      r.setWeather("snow", true);
      g.newGame(4242, undefined, "classic", "small", "temperate");
      r.render(0.016);
      const clear = { kind: r.weather, snow: r.snowfall.points.visible, rain: r.rain.lines.visible };
      r.setWeather("rain", true);
      r.render(0.016);
      return { clear, rain: r.rain.lines.visible, snow: r.snowfall.points.visible, wetness: r.groundMats.roads.roughness };
    });
    expect(reset.clear).toEqual({ kind: "clear", snow: false, rain: false });
    expect(reset.rain).toBe(true);
    expect(reset.snow).toBe(false);
    expect(reset.wetness).toBeCloseTo(0.42);
    expect(errors).toEqual([]);
  });
}
