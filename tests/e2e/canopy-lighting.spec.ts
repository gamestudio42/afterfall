import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} canopies retain detail, shadows and wind across three zooms`, async ({ page }, info) => {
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
        plants = r.vegetation.species.flatMap((s: any) => s.list).filter((p: any) => p.species === "manaca" || p.species === "pequi");
      const plant = plants.sort(
        (a: any, b: any) =>
          Math.hypot(a.x - g.sim.city.width / 2, a.z - g.sim.city.height / 2) -
          Math.hypot(b.x - g.sim.city.width / 2, b.z - g.sim.city.height / 2),
      )[0];
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      g.sim.state.tick = 3000;
      r.setWeather("clear", true);
      r.rts.jumpTo(plant.x, plant.z);
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.rts.pitch = r.rts.goalPitch = 0.85;
    });
    for (const distance of [32, 110, 210]) {
      const measured = await page.evaluate((distance) => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer,
          leaves = r.vegetation.group.children.filter((m: any) => m.name.includes("-leaves"));
        r.rts.distance = r.rts.goalDistance = distance;
        r.render(0);
        const visible = leaves.map((m: any) => m.visible);
        const snapshot = () =>
          JSON.stringify({
            city: g.sim.city,
            grid: Array.from(g.sim.grid.kind),
            tick: g.sim.state.tick,
            matrices: r.vegetation.species.map((s: any) => Array.from(s.matrices)),
            versions: leaves.map((m: any) => m.instanceMatrix.version),
          });
        const before = snapshot();
        const gl = r.renderer.getContext();
        const frame = (shown: boolean, time: number) => {
          leaves.forEach((m: any, i: number) => {
            m.visible = shown && visible[i];
          });
          r.vegetation.update(time, undefined, 1.7);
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
          count: r.vegetation.species.reduce((n: number, s: any) => n + s.list.length, 0),
          changed: changed(hidden.pixels, shown.pixels),
          animated: changed(shown.pixels, moved.pixels),
          residual: changed(hidden.pixels, restored.pixels),
          calls: shown.calls - hidden.calls,
          triangles: shown.triangles - hidden.triangles,
          unchanged: before === snapshot(),
          steadyBudget: shown.calls === moved.calls && shown.triangles === moved.triangles,
        };
      }, distance);
      console.info("CANOPY LIGHTING", { kind, distance, ...measured });
      expect(measured.count).toBeGreaterThan(0);
      expect(measured.count).toBeLessThanOrEqual(900);
      expect(measured.changed).toBeGreaterThan(0.00005);
      expect(measured.animated).toBeGreaterThan(0.00001);
      expect(measured.residual).toBe(0);
      expect(measured.calls).toBeGreaterThan(0);
      expect(measured.triangles).toBeGreaterThan(0);
      expect(measured.steadyBudget).toBe(true);
      expect(measured.unchanged).toBe(true);
      await page.screenshot({ path: info.outputPath(`${kind}-canopy-${distance}.png`) });
    }
    // Reverse the view, then let normal night lighting darken the same canopy.
    const light = [];
    for (const night of [false, true]) {
      light.push(
        await page.evaluate((night) => {
          const g = (window as unknown as Win).__afterfall,
            r = g.renderer;
          g.sim.state.tick = night ? 15 * 600 : 3000;
          r.rts.distance = r.rts.goalDistance = 60;
          r.rts.yaw = r.rts.goalYaw = Math.PI + 0.45;
          r.render(0);
          const gl = r.renderer.getContext();
          const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          let sum = 0;
          for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
          return sum / (pixels.length * 0.75);
        }, night),
      );
      await page.screenshot({ path: info.outputPath(`${kind}-canopy-${night ? "night" : "reverse"}.png`) });
    }
    expect(light[1]).toBeLessThan(light[0]);
    expect(errors).toEqual([]);
  });
}
