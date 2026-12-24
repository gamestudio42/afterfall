import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

type Win = { __afterfall: any; __afterfallUi: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} headquarters light preserves nearby detail at night`, async ({ page }, info) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1280, height: 800 });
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
    await page.goto("/?quality=high&post=on");
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("biome").selectOption("temperate");
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => cancelAnimationFrame((window as unknown as Win).__afterfall.raf));
    for (const [biome, weather] of [
      ["temperate", "clear"],
      ["temperate", "rain"],
      ["snow", "snow"],
    ] as const) {
      await page.evaluate(
        ({ biome, weather }) => {
          const w = window as unknown as Win,
            g = w.__afterfall;
          g.newGame(g.sim.city.seed, g.sim.city, "classic", "small", biome);
          cancelAnimationFrame(g.raf);
          g.setSpeed(0);
          const r = g.renderer;
          const b = [...g.sim.city.buildings]
            .filter((b: any) => b.floors >= 2 && b.height < 18)
            .sort(
              (a: any, b: any) =>
                Math.hypot(a.entrance.x - g.sim.city.width / 2, a.entrance.y - g.sim.city.height / 2) -
                Math.hypot(b.entrance.x - g.sim.city.width / 2, b.entrance.y - g.sim.city.height / 2),
            )[0];
          g.sim.enqueue({ type: "setBase", building: b.index });
          g.sim.update(0, 0);
          g.sim.state.tick = 15 * 600;
          r.rts.jumpTo(b.entrance.x, b.entrance.y);
          r.rts.yaw = r.rts.goalYaw = Math.atan2(b.facing.x, b.facing.y) + 0.35;
          r.rts.pitch = r.rts.goalPitch = 0.65;
          r.setWeather(weather, true);
          r.refreshBuildingColors();
          w.__afterfallUi.getState().set({ frame: w.__afterfallUi.getState().frame + 1 });
        },
        { biome, weather },
      );
      await page.waitForFunction(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return r.buildings.materials.residential.map && r.vegetation?.group.visible && r.unitParts.length && r.propScene;
      });
      for (const post of ["on", "off"] as const) {
        const measured = await page.evaluate((post) => {
          const g = (window as unknown as Win).__afterfall,
            r = g.renderer;
          r.setPost(post);
          r.rts.distance = r.rts.goalDistance = 36;
          r.render(0);
          const intensity = r.hqLight.intensity;
          const flicker = 0.93 + 0.07 * Math.sin(g.sim.state.tick * 0.021) * Math.sin(g.sim.state.tick * 0.0037);
          const snapshot = () => JSON.stringify({ city: g.sim.city, state: g.sim.state, grid: Array.from(g.sim.grid.kind) });
          const before = snapshot();
          const b = g.sim.city.buildings[g.sim.state.hq],
            p = r.toScreen(b.entrance.x, b.entrance.y, 2);
          const gl = r.renderer.getContext();
          const frame = (power: number) => {
            r.hqLight.intensity = power;
            r.renderFrame();
            const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
            gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            const sx = gl.drawingBufferWidth / r.canvas.clientWidth,
              sy = gl.drawingBufferHeight / r.canvas.clientHeight;
            let sum = 0,
              bright = 0,
              count = 0;
            // Fixed close-view region around the entrance, in CSS pixels.
            for (let y = Math.max(0, Math.floor((p.y - 120) * sy)); y < Math.min(gl.drawingBufferHeight, (p.y + 120) * sy); y++)
              for (let x = Math.max(0, Math.floor((p.x - 120) * sx)); x < Math.min(gl.drawingBufferWidth, (p.x + 120) * sx); x++) {
                const i = ((gl.drawingBufferHeight - y - 1) * gl.drawingBufferWidth + x) * 4;
                const luma = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
                sum += luma;
                if (luma > 0.9) bright++;
                count++;
              }
            return {
              mean: sum / count,
              nearWhite: bright / count,
              calls: r.renderer.info.render.calls,
              triangles: r.renderer.info.render.triangles,
              textures: r.renderer.info.memory.textures,
              png: r.canvas.toDataURL("image/png"),
            };
          };
          const unlit = frame(0),
            legacy = frame(260 * flicker),
            current = frame(intensity);
          return { unlit, legacy, current, unchanged: before === snapshot(), visible: p.visible, intensity };
        }, post);
        const { current, legacy, unlit } = measured;
        console.info("HQ LIGHT", {
          kind,
          biome,
          weather,
          post,
          intensity: measured.intensity,
          current: { mean: current.mean, nearWhite: current.nearWhite },
          legacy: { mean: legacy.mean, nearWhite: legacy.nearWhite },
          unlit: unlit.mean,
        });
        for (const [label, frame] of [
          ["before", legacy],
          ["after", current],
        ] as const)
          await writeFile(info.outputPath(`${kind}-${weather}-${post}-${label}.png`), Buffer.from(frame.png.split(",")[1], "base64"));
        expect(measured.visible).toBe(true);
        expect(measured.unchanged).toBe(true);
        expect(current.mean).toBeGreaterThan(unlit.mean + 0.03);
        expect(current.mean).toBeLessThan(legacy.mean - 0.03);
        if (post === "on") {
          expect(current.nearWhite).toBeLessThan(legacy.nearWhite * 0.5);
          expect(current.nearWhite).toBeLessThan(0.25);
        }
        expect([current.calls, current.triangles, current.textures]).toEqual([legacy.calls, legacy.triangles, legacy.textures]);
      }
      await page.evaluate(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        r.setPost("on");
        r.rts.distance = r.rts.goalDistance = 110;
        r.render(0);
      });
      await page.screenshot({ path: info.outputPath(`${kind}-${weather}-rts.png`) });
      const daylight = await page.evaluate(() => {
        const g = (window as unknown as Win).__afterfall;
        g.sim.state.tick = 3000;
        g.renderer.render(0);
        return g.renderer.hqLight.intensity;
      });
      expect(daylight).toBe(0);
    }
    expect(errors).toEqual([]);
  });
}
