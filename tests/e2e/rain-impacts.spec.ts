import { expect, test } from "@playwright/test";
import { RAIN_IMPACT_CAPACITY } from "../../packages/renderer/src/rainImpacts";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} rain contacts roads with a bounded batch that clears in winter`, async ({ page }, info) => {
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
      await page.getByTestId("style-varied").click();
      await page.getByTestId("size-small").click();
      await page.getByTestId("seed").fill("3");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.vegetation?.group.visible && r.groundMats.ground.map;
    });
    const measured = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        s = g.sim,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      s.state.tick = 3000;
      const layout = JSON.stringify(s.city),
        grid = JSON.stringify(Array.from(s.grid.kind));
      const f = r.reclamation;
      const road = (x: number, z: number) => {
        const c = Math.floor((x - f.x0) / f.cell),
          row = Math.floor((z - f.z0) / f.cell),
          i = row * f.cols + c;
        return c >= 0 && row >= 0 && c < f.cols && row < f.rows && f.road[i] && !f.building[i] && !f.water[i] && !f.wet?.[i];
      };
      let best = -1,
        at = { x: 0, z: 0 };
      for (let z = s.city.height * 0.25; z < s.city.height * 0.75; z += 4)
        for (let x = s.city.width * 0.25; x < s.city.width * 0.75; x += 4) {
          if (!road(x, z)) continue;
          let score = 0;
          for (let dz = -15; dz <= 15; dz += 3) for (let dx = -15; dx <= 15; dx += 3) if (road(x + dx, z + dz)) score++;
          if (score > best) {
            best = score;
            at = { x, z };
          }
        }
      if (best < 0) throw new Error("No exposed street in rain fixture");
      r.rts.jumpTo(at.x, at.z);
      r.rts.distance = r.rts.goalDistance = 24;
      r.rts.yaw = r.rts.goalYaw = 0.4;
      r.time = 12;
      r.setWeather("rain", true);
      r.render(0);
      const effect = r.rainImpacts,
        m = effect.mesh;
      const count = m.count,
        visible = m.visible,
        version = m.instanceMatrix.version;
      const clock = effect.time.value === r.time;
      const gl = r.renderer.getContext();
      const capture = (show: boolean) => {
        m.visible = show;
        r.renderFrame();
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return { pixels, calls: r.renderer.info.render.calls };
      };
      const changed = (a: Uint8Array, b: Uint8Array) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 2)) n++;
        return n / (a.length / 4);
      };
      const without = capture(false),
        withImpacts = capture(true),
        restored = capture(false);
      effect.update(r.time + 0.2, r.rts.target, 1, 1, 24);
      const animated = capture(true);
      return {
        count,
        visible,
        clock,
        changed: changed(without.pixels, withImpacts.pixels),
        residual: changed(without.pixels, restored.pixels),
        animated: changed(withImpacts.pixels, animated.pixels),
        calls: withImpacts.calls - without.calls,
        uploads: m.instanceMatrix.version - version,
        unchanged: layout === JSON.stringify(s.city) && grid === JSON.stringify(Array.from(s.grid.kind)) && s.state.tick === 3000,
      };
    });
    expect(measured.count).toBeGreaterThan(10);
    expect(measured.count).toBeLessThanOrEqual(RAIN_IMPACT_CAPACITY);
    expect(measured.visible).toBe(true);
    expect(measured.clock).toBe(true);
    expect(measured.changed).toBeGreaterThan(0.00001);
    expect(measured.animated).toBeGreaterThan(0.00001);
    expect(measured.residual).toBe(0);
    expect(measured.calls).toBe(1);
    expect(measured.uploads).toBe(0);
    expect(measured.unchanged).toBe(true);
    console.info("RAIN IMPACTS", { kind, ...measured });
    await page.screenshot({ path: info.outputPath(`${kind}-rain-contact.png`) });
    const modes = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer;
      r.rts.distance = r.rts.goalDistance = 100;
      r.render(0);
      const distant = r.rainImpacts.mesh.visible;
      r.rts.distance = r.rts.goalDistance = 24;
      g.sim.state.tick = 15 * 60 * 10;
      r.render(0);
      const nightLight = r.rainImpacts.light.value;
      r.setWeather("clear");
      r.render(0.1);
      const easing = r.rainImpacts.amount.value;
      r.setWeather("clear", true);
      r.render(0);
      const dry = r.rainImpacts.mesh.visible;
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "snow");
      r.setWeather("rain", true);
      r.render(0);
      const winter = { count: r.rainImpacts.mesh.count, visible: r.rainImpacts.mesh.visible };
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "temperate");
      r.render(0);
      return { distant, nightLight, easing, dry, winter, reset: { count: r.rainImpacts.mesh.count, visible: r.rainImpacts.mesh.visible } };
    });
    expect(modes.distant).toBe(false);
    expect(modes.nightLight).toBeCloseTo(0.35);
    expect(modes.easing).toBeGreaterThan(0);
    expect(modes.easing).toBeLessThan(1);
    expect(modes.dry).toBe(false);
    expect(modes.winter).toEqual({ count: 0, visible: false });
    expect(modes.reset).toEqual({ count: 0, visible: false });
    expect(errors).toEqual([]);
  });
}
