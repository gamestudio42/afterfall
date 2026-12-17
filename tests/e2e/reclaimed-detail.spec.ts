import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} reclaimed surfaces retain colour detail without new draws`, async ({ page }, info) => {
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
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      g.sim.state.tick = 3000;
      const b = [...g.sim.city.buildings]
        .filter((b: any) => b.height < 12)
        .sort(
          (a: any, b: any) =>
            Math.hypot(a.entrance.x - g.sim.city.width / 2, a.entrance.y - g.sim.city.height / 2) -
            Math.hypot(b.entrance.x - g.sim.city.width / 2, b.entrance.y - g.sim.city.height / 2),
        )[0];
      r.rts.jumpTo(b.entrance.x, b.entrance.y);
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.rts.pitch = r.rts.goalPitch = 0.95;
      r.setWeather("clear", true);
    });
    for (const distance of [36, 85, 170]) {
      await page.evaluate((d) => {
        const r = (window as unknown as Win).__afterfall.renderer;
        r.rts.distance = r.rts.goalDistance = d;
        r.render(0);
        // Inspection fixture: expose the paving under vegetation.
        r.vegetation.group.visible = false;
        r.grass.mesh.visible = false;
        r.renderFrame();
      }, distance);
      const measured = await page.evaluate(() => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer;
        const materials = Object.values(r.groundMats).filter(Boolean) as any[];
        const detail = materials[0].userData.reclaimDetail;
        const snapshot = () =>
          JSON.stringify({
            city: g.sim.city,
            grid: Array.from(g.sim.grid.kind),
            tick: g.sim.state.tick,
            field: Array.from(r.reclamation.growth),
          });
        const before = snapshot(),
          gl = r.renderer.getContext();
        const frame = (strength: number) => {
          detail.value = strength;
          r.renderFrame();
          const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return {
            pixels,
            calls: r.renderer.info.render.calls,
            triangles: r.renderer.info.render.triangles,
            textures: r.renderer.info.memory.textures,
          };
        };
        const difference = (a: Uint8Array, b: Uint8Array) => {
          let count = 0,
            delta = 0;
          for (let i = 0; i < a.length; i += 4) {
            const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
            if (d > 2) count++;
            delta += d;
          }
          return { changed: count / (a.length / 4), mean: delta / (a.length / 4) };
        };
        const plain = frame(0),
          detailed = frame(1),
          restored = frame(0);
        frame(1);
        return {
          shared: materials.every((m) => m.userData.reclaimDetail === detail),
          ...difference(plain.pixels, detailed.pixels),
          residual: difference(plain.pixels, restored.pixels).mean,
          sameBudget: plain.calls === detailed.calls && plain.triangles === detailed.triangles && plain.textures === detailed.textures,
          unchanged: before === snapshot(),
        };
      });
      console.info("RECLAIMED DETAIL", { kind, distance, ...measured });
      expect(measured.shared).toBe(true);
      expect(measured.changed).toBeGreaterThan(0.00001);
      expect(measured.mean).toBeLessThan(12);
      expect(measured.residual).toBe(0);
      expect(measured.sameBudget).toBe(true);
      expect(measured.unchanged).toBe(true);
      await page.screenshot({ path: info.outputPath(`${kind}-surface-${distance}.png`) });
    }
    expect(errors).toEqual([]);
  });
}
