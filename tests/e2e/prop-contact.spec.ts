import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} street objects keep local contact without directional shadows`, async ({ page }, info) => {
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
    await page.getByTestId("biome").selectOption(kind === "real" ? "snow" : "temperate");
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
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.propScene && r.vegetation?.group.visible && r.groundMats.ground.map;
    });
    const measured = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        s = g.sim,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      s.state.tick = 3000;
      r.renderer.shadowMap.enabled = false;
      // Three.js compiles shadow sampling into the material; turning off the
      // shadow renderer alone would retain the previously sampled sun map.
      r.sun.castShadow = false;
      r.scene.traverse((o: any) => {
        for (const mat of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) mat.needsUpdate = true;
      });
      const layout = JSON.stringify(s.city),
        grid = JSON.stringify(Array.from(s.grid.kind));
      const m = r.propScene.meshes.find((m: any) => m.name === "street-contact-shadows");
      const paint = r.propScene.meshes.find((m: any) => m.name === "prop-car-surface_paint");
      const a = paint.instanceMatrix.array;
      let chosen = 0,
        best = Infinity;
      for (let i = 0; i < paint.count; i++) {
        const d = Math.hypot(a[i * 16 + 12] - s.city.width / 2, a[i * 16 + 14] - s.city.height / 2);
        if (d < best) {
          best = d;
          chosen = i;
        }
      }
      r.rts.jumpTo(a[chosen * 16 + 12], a[chosen * 16 + 14]);
      r.rts.distance = r.rts.goalDistance = 26;
      r.rts.yaw = r.rts.goalYaw = 0.4;
      r.rts.pitch = r.rts.goalPitch = 0.9;
      const version = m.instanceMatrix.version;
      const gl = r.renderer.getContext();
      const capture = (show: boolean) => {
        m.visible = show;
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
      const modes = [];
      for (const [weather, tick] of [
        ["clear", 3000],
        ["rain", 3000],
        ["clear", 9000],
      ]) {
        s.state.tick = tick;
        r.setWeather(weather, true);
        r.render(0);
        const baseline = capture(false),
          contact = capture(true),
          restored = capture(false);
        modes.push({
          weather,
          tick,
          changed: changed(baseline.pixels, contact.pixels),
          residual: changed(baseline.pixels, restored.pixels),
          calls: contact.calls - baseline.calls,
          triangles: contact.triangles - baseline.triangles,
        });
      }
      s.state.tick = 3000;
      r.setWeather("clear", true);
      m.visible = true;
      r.render(0);
      return {
        count: m.count,
        modes,
        shadowsOff: !r.renderer.shadowMap.enabled && !r.sun.castShadow,
        uploads: m.instanceMatrix.version - version,
        unchanged: layout === JSON.stringify(s.city) && grid === JSON.stringify(Array.from(s.grid.kind)),
      };
    });
    console.info("PROP CONTACT", { kind, ...measured });
    await page.screenshot({ path: info.outputPath(`${kind}-contact.png`) });
    expect(measured.count).toBeGreaterThan(0);
    expect(measured.shadowsOff).toBe(true);
    expect(measured.uploads).toBe(0);
    expect(measured.unchanged).toBe(true);
    for (const mode of measured.modes) {
      expect(mode.changed).toBeGreaterThan(0.00001);
      expect(mode.residual).toBe(0);
      expect(mode.calls).toBe(1);
      expect(mode.triangles).toBe(measured.count * 2);
    }
    await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.propScene.meshes.find((m: any) => m.name === "street-contact-shadows").visible = false;
      r.renderFrame();
    });
    await page.screenshot({ path: info.outputPath(`${kind}-baseline.png`) });
    const reset = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer;
      const old = r.propScene.meshes.find((m: any) => m.name === "street-contact-shadows");
      let disposed = 0;
      for (const resource of [old, old.geometry, old.material]) resource.addEventListener("dispose", () => disposed++);
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "temperate");
      return { detached: old.parent === null, disposed };
    });
    expect(reset).toEqual({ detached: true, disposed: 3 });
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.propScene);
    expect(
      await page.evaluate(
        () => (window as unknown as Win).__afterfall.renderer.scene.children.filter((m: any) => m.name === "street-contact-shadows").length,
      ),
    ).toBe(1);
    expect(errors).toEqual([]);
  });
}
