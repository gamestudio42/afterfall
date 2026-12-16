import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} water follows weather without changing banks or crossings`, async ({ page }, testInfo) => {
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

    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.vegetation?.group.visible);
    const result = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.sim.state.tick = 3000;
      const water = r.scene.getObjectByName("water");
      // A triangle centroid lies inside water even when several disconnected
      // lakes/canals make the combined bounding-box centre fall on land.
      const positions = water.geometry.getAttribute("position");
      let area = -1,
        x = 0,
        z = 0;
      for (let i = 0; i < positions.count; i += 3) {
        const ax = positions.getX(i),
          az = positions.getZ(i);
        const bx = positions.getX(i + 1),
          bz = positions.getZ(i + 1);
        const cx = positions.getX(i + 2),
          cz = positions.getZ(i + 2);
        const next = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
        if (next > area) {
          area = next;
          x = (ax + bx + cx) / 3;
          z = (az + bz + cz) / 3;
        }
      }
      r.rts.jumpTo(x, z);
      r.rts.distance = r.rts.goalDistance = 40;
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.setWeather("rain", true);
      r.render(0);
      const weather = water.material.userData.waterWeather;
      const geometry = Array.from(water.geometry.getAttribute("position").array);
      const grid = Array.from(g.sim.grid.kind);
      const tick = g.sim.state.tick;
      const hidden: any[] = [];
      r.scene.traverse((o: any) => {
        if ((o.isMesh || o.isLine || o.isPoints) && o.visible && o !== water) {
          hidden.push(o);
          o.visible = false;
        }
      });
      const gl = r.renderer.getContext();
      const pixels = () => {
        r.renderFrame();
        const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      const frame = (wind: number, rain: number) => {
        weather.wind.value = wind;
        weather.rain.value = rain;
        return pixels();
      };
      const diff = (a: Uint8Array, b: Uint8Array) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 2)) n++;
        return n / (a.length / 4);
      };
      const clear = frame(1, 0),
        wind = frame(2.05, 0),
        rain = frame(2.05, 1),
        restored = frame(1, 0);
      frame(2.05, 1);
      r.render(0.17);
      hidden.forEach((o) => {
        o.visible = false;
      });
      const animated = pixels();
      hidden.forEach((o) => {
        o.visible = true;
      });
      r.renderFrame();
      return {
        windPixels: diff(clear, wind),
        rainPixels: diff(wind, rain),
        residual: diff(clear, restored),
        animated: diff(rain, animated),
        shared: weather.wind === r.waterWind && weather.rain === r.surfaceRain,
        unchanged:
          tick === g.sim.state.tick &&
          JSON.stringify(grid) === JSON.stringify(Array.from(g.sim.grid.kind)) &&
          JSON.stringify(geometry) === JSON.stringify(Array.from(water.geometry.getAttribute("position").array)),
      };
    });
    expect(result.windPixels).toBeGreaterThan(0.00001);
    expect(result.rainPixels).toBeGreaterThan(0.00001);
    expect(result.animated).toBeGreaterThan(0.00001);
    expect(result.residual).toBe(0);
    expect(result.shared).toBe(true);
    expect(result.unchanged).toBe(true);
    console.log("WATER WEATHER", { kind, ...result });
    await page.screenshot({ path: testInfo.outputPath(`${kind}-water-rain-close.png`) });
    const distant = await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.rts.distance = r.rts.goalDistance = 180;
      r.render(0);
      const water = r.scene.getObjectByName("water");
      const hidden: any[] = [];
      r.scene.traverse((o: any) => {
        if ((o.isMesh || o.isLine || o.isPoints) && o.visible && o !== water) {
          hidden.push(o);
          o.visible = false;
        }
      });
      const gl = r.renderer.getContext();
      const frame = (rain: number) => {
        water.material.userData.waterWeather.rain.value = rain;
        r.renderFrame();
        const a = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, a);
        return a;
      };
      const dry = frame(0),
        wet = frame(1);
      let n = 0;
      for (let i = 0; i < dry.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(dry[i + c] - wet[i + c]) > 2)) n++;
      hidden.forEach((o) => {
        o.visible = true;
      });
      r.renderFrame();
      return n / (dry.length / 4);
    });
    expect(distant).toBeLessThan(result.rainPixels);
    await page.screenshot({ path: testInfo.outputPath(`${kind}-water-rain-rts.png`) });
    const clearing = await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.setWeather("clear");
      r.render(0.016);
      const front = { rain: r.surfaceRain.value, wind: r.waterWind.value };
      r.setWeather("clear", true);
      r.render(0);
      return { front, rain: r.surfaceRain.value, wind: r.waterWind.value };
    });
    expect(clearing.front.rain).toBeGreaterThan(0);
    expect(clearing.front.rain).toBeLessThan(1);
    expect(clearing.front.wind).toBeGreaterThan(1);
    expect(clearing.front.wind).toBeLessThan(2.05);
    expect(clearing.rain).toBe(0);
    expect(clearing.wind).toBe(1);
    for (const biome of ["snow", "temperate"] as const) {
      const state = await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer;
        g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", biome);
        if (biome === "snow") r.setWeather("snow", true);
        r.render(0);
        const w = r.scene.getObjectByName("water").material.userData.waterWeather;
        return { rain: w.rain.value, wind: w.wind.value, shared: w.rain === r.surfaceRain && w.wind === r.waterWind };
      }, biome);
      expect(state.shared).toBe(true);
      expect(state.rain).toBe(0);
      if (biome === "snow") expect(state.wind).toBeCloseTo(1.86);
      else expect(state.wind).toBe(1);
    }
    expect(errors).toEqual([]);
  });
}
