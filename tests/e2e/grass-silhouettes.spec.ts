import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} grass remains readable at three zooms within its existing draw budget`, async ({ page }, info) => {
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
    await page.getByTestId("biome").selectOption("temperate");
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else {
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.vegetation?.group.visible && r.groundMats.ground.map && r.propScene;
    });
    await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer,
        park = g.sim.city.parks[0].rect;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      g.sim.state.tick = 3000;
      r.setWeather("clear", true);
      r.rts.jumpTo(park.x + park.w / 2, park.y + park.h / 2);
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.rts.pitch = r.rts.goalPitch = 0.85;
    });
    for (const distance of [28, 65, 115]) {
      const measured = await page.evaluate((distance) => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer,
          m = r.grass.mesh;
        const snapshot = () =>
          JSON.stringify({
            city: g.sim.city,
            grid: Array.from(g.sim.grid.kind),
            tick: g.sim.state.tick,
            matrices: Array.from(m.instanceMatrix.array),
            version: m.instanceMatrix.version,
          });
        const before = snapshot();
        r.rts.distance = r.rts.goalDistance = distance;
        r.render(0);
        // Inspection fixture: remove the tree canopy to expose the actual grass layer.
        r.vegetation.group.visible = false;
        const gl = r.renderer.getContext();
        const frame = (visible: boolean, time: number) => {
          m.visible = visible;
          r.grass.update(time, 1.7);
          r.renderFrame();
          const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return { pixels, calls: r.renderer.info.render.calls, triangles: r.renderer.info.render.triangles };
        };
        const changed = (a: Uint8Array, b: Uint8Array) => {
          let n = 0;
          for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 2)) n++;
          return n / (a.length / 4);
        };
        const hidden = frame(false, 3),
          shown = frame(true, 3),
          moved = frame(true, 4.2),
          restored = frame(false, 3);
        frame(true, 3);
        return {
          count: m.count,
          changed: changed(hidden.pixels, shown.pixels),
          animated: changed(shown.pixels, moved.pixels),
          residual: changed(hidden.pixels, restored.pixels),
          calls: shown.calls - hidden.calls,
          triangles: shown.triangles - hidden.triangles,
          unchanged: before === snapshot(),
        };
      }, distance);
      console.info("GRASS SILHOUETTES", { kind, distance, ...measured });
      expect(measured.count).toBeGreaterThan(0);
      expect(measured.count).toBeLessThanOrEqual(10_000);
      expect(measured.changed).toBeGreaterThan(0.00005);
      expect(measured.animated).toBeGreaterThan(0.00001);
      expect(measured.residual).toBe(0);
      expect(measured.calls).toBe(1);
      expect(measured.triangles).toBe(measured.count * 8);
      expect(measured.unchanged).toBe(true);
      await page.screenshot({ path: info.outputPath(`${kind}-grass-${distance}.png`) });
    }
    expect(errors).toEqual([]);
  });
}
