import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} foliage follows weather without moving roots or simulation`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    if (kind === "real") {
      const { syntheticOverpass, syntheticTerrain } = await import("../../packages/world/tests/fixtures/osm");
      await page.route("**/api/interpreter", (route) =>
        route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(
            decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"')
              ? { elements: syntheticTerrain() }
              : syntheticOverpass(),
          ),
        }),
      );
      await page.route("**/elevation-tiles-prod/**", (route) => route.abort());
    }
    await page.goto("/");
    await page.getByTestId("new-game").click();
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else {
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("biome").selectOption("temperate");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.vegetation?.group.visible);
    const state = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
      const r = g.renderer;
      g.sim.state.tick = 5 * 600;
      const plants = r.vegetation.species.flatMap((s: any) => s.list).filter((p: any) => p.species !== "dead" && p.species !== "bush");
      const plant = plants.sort(
        (a: any, b: any) =>
          Math.hypot(a.x - g.sim.city.width / 2, a.z - g.sim.city.height / 2) -
          Math.hypot(b.x - g.sim.city.width / 2, b.z - g.sim.city.height / 2),
      )[0];
      r.rts.jumpTo(plant.x, plant.z);
      r.rts.distance = r.rts.goalDistance = 60;
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.setWeather("clear", true);
      r.render(0);
      const clear = r.vegetation.wind.strength.value;
      r.setWeather("rain");
      r.render(0.016);
      const eased = r.vegetation.wind.strength.value;
      r.setWeather("rain", true);
      r.render(0);
      return { clear, eased, rain: r.vegetation.wind.strength.value, grass: r.grass.wind.strength.value };
    });
    expect(state.clear).toBeCloseTo(0.75);
    expect(state.eased).toBeGreaterThan(state.clear);
    expect(state.eased).toBeLessThan(state.rain);
    expect(state.rain).toBeCloseTo(1.7);
    expect(state.grass).toBe(state.rain);
    const motion = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      const r = g.renderer;
      const snapshot = () =>
        JSON.stringify({
          state: g.sim.state,
          grid: Array.from(g.sim.grid.kind),
          matrices: r.vegetation.species.map((s: any) => Array.from(s.matrices)),
          grass: Array.from(r.grass.mesh.instanceMatrix.array),
        });
      const before = snapshot();
      const gl = r.renderer.getContext();
      const frame = (time: number, strength: number) => {
        r.vegetation.update(time, r.rts.camera, strength);
        r.grass.update(time, strength);
        r.renderFrame();
        const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      const pixelsChanged = (a: Uint8Array, b: Uint8Array) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4)
          if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 2) n++;
        return n / (a.length / 4);
      };
      const still = frame(3, 0);
      const moving = frame(3, 1.7);
      const later = frame(4.2, 1.7);
      const restored = frame(3, 0);
      frame(3, 1.7);
      return {
        changed: pixelsChanged(still, moving),
        animated: pixelsChanged(moving, later),
        residual: pixelsChanged(still, restored),
        unchanged: before === snapshot(),
      };
    });
    expect(errors).toEqual([]);
    expect(motion.changed).toBeGreaterThan(0.00001);
    expect(motion.animated).toBeGreaterThan(0.00001);
    expect(motion.residual).toBe(0);
    expect(motion.unchanged).toBe(true);
    console.log("FOLIAGE WIND", { kind, ...motion });
    await page.screenshot({ path: info.outputPath(`${kind}-rain-foliage.png`) });
    // Render each LOD, then winter composition and a fresh clear city.
    for (const distance of [120, 210])
      await page.evaluate((d) => {
        const r = (window as unknown as Win).__afterfall.renderer;
        r.rts.distance = r.rts.goalDistance = d;
        r.render(0);
      }, distance);
    const winter = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "snow");
      g.renderer.setWeather("snow", true);
      g.renderer.render(0);
      return g.renderer.grass.wind.strength.value;
    });
    expect(winter).toBeCloseTo(1.38);
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.vegetation?.group.visible);
    await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.render(0);
    });
    await page.screenshot({ path: info.outputPath(`${kind}-snow-foliage.png`) });
    const reset = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "temperate");
      g.renderer.render(0);
      return { tree: g.renderer.vegetation.wind.strength.value, grass: g.renderer.grass.wind.strength.value };
    });
    expect(reset.tree).toBeCloseTo(0.75);
    expect(reset.grass).toBeCloseTo(0.75);
    expect(errors).toEqual([]);
  });
}
