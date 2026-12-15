import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} rain wets exposed urban surfaces and clears without leaking into winter`, async ({ page }, info) => {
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
      await page.getByTestId("style-varied").click();
      await page.getByTestId("size-small").click();
      await page.getByTestId("seed").fill("3");
      await page.getByTestId("biome").selectOption("temperate");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
      g.sim.state.tick = 5 * 60 * 10;
      const city = g.sim.city;
      const b = [...city.buildings].sort(
        (a, b) =>
          Math.hypot(a.entrance.x - city.width / 2, a.entrance.y - city.height / 2) -
          Math.hypot(b.entrance.x - city.width / 2, b.entrance.y - city.height / 2),
      )[0];
      const r = g.renderer;
      r.rts.jumpTo(b.entrance.x, b.entrance.y);
      r.rts.distance = r.rts.goalDistance = 100;
      r.rts.yaw = r.rts.goalYaw = 0.45;
      r.setWeather("rain", true);
    });
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.vegetation?.group.visible && r.groundMats.ground.map;
    });
    const wet = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      const r = g.renderer;
      g.uiTimer = 0.3;
      g.step(0.016);
      const rain = r.buildings.materials.roof.userData.surfaceRain;
      const gl = r.renderer.getContext();
      const pixels = () => {
        const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      // Compare only the new film at an identical rainy frame, leaving asphalt,
      // weather lighting, rain particles and simulation fixed in both draws.
      rain.value = 0;
      r.renderFrame();
      const dry = pixels();
      rain.value = 1;
      r.renderFrame();
      const film = pixels();
      rain.value = 0;
      r.renderFrame();
      const restored = pixels();
      rain.value = 1;
      r.renderFrame();
      let changed = 0;
      let residual = 0;
      for (let i = 0; i < dry.length; i += 4) {
        if (Math.max(...[0, 1, 2].map((c) => Math.abs(dry[i + c] - film[i + c]))) > 2) changed++;
        if (Math.max(...[0, 1, 2].map((c) => Math.abs(dry[i + c] - restored[i + c]))) > 2) residual++;
      }
      return {
        changed: changed / (dry.length / 4),
        residual: residual / (dry.length / 4),
        roof: rain.value,
        paving: r.groundMats.blocks.userData.surfaceRain === rain,
        facade: r.buildings.materials.residential.userData.surfaceRain ?? null,
        decor: r.decorBuildings ? r.decorBuildings.materials.roof.userData.surfaceRain === rain : true,
        bank: r.scene.getObjectByName("quays")?.material.userData.surfaceRain === rain,
        layout: JSON.stringify(g.sim.city.buildings),
        navigation: Array.from(g.sim.grid.kind),
      };
    });
    expect(errors).toEqual([]);
    expect(wet.changed).toBeGreaterThan(0.0001);
    expect(wet.residual).toBe(0);
    expect(wet.roof).toBe(1);
    expect(wet.paving).toBe(true);
    expect(wet.decor).toBe(true);
    expect(wet.facade).toBeNull();
    if (kind === "real") expect(wet.bank).toBe(true);
    console.log("RAIN FILM", { kind, changed: wet.changed });
    await page.screenshot({ path: info.outputPath(`${kind}-rain-day.png`) });
    const resources = page.getByRole("button", { name: /Recursos|Resources/, exact: true });
    await resources.click();
    await expect(resources).toHaveClass(/active/);
    const overlay = await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.refreshBuildingColors();
      r.render(0.016);
      return r.overlay;
    });
    expect(overlay).toBe("resources");
    await page.screenshot({ path: info.outputPath(`${kind}-rain-resources.png`) });
    const view = page.getByRole("button", { name: /Ameaças|Threats/, exact: true });
    await view.click();
    await expect(view).toHaveClass(/active/);
    await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.sim.state.tick = 15 * 60 * 10;
      g.renderer.refreshBuildingColors();
      g.uiTimer = 0.3;
      g.step(0.016);
    });
    await page.screenshot({ path: info.outputPath(`${kind}-rain-night-threats.png`) });
    const cleared = await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.setWeather("clear");
      r.render(0.016);
      const easing = r.surfaceRain.value;
      r.setWeather("clear", true);
      r.render(0.016);
      return { easing, dry: r.surfaceRain.value };
    });
    expect(cleared.easing).toBeGreaterThan(0);
    expect(cleared.easing).toBeLessThan(1);
    expect(cleared.dry).toBe(0);
    const winter = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", "snow");
      g.renderer.setWeather("snow", true);
      g.renderer.render(0.016);
      return {
        wetness: g.renderer.surfaceRain.value,
        snow: g.renderer.buildings.materials.roof.userData.snowSurface,
        layout: JSON.stringify(g.sim.city.buildings),
        navigation: Array.from(g.sim.grid.kind),
      };
    });
    expect(winter.wetness).toBe(0);
    expect(winter.snow).toBe("roof");
    expect(winter.layout).toBe(wet.layout);
    expect(winter.navigation).toEqual(wet.navigation);
    const reset = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", "temperate");
      g.renderer.render(0.016);
      return { rain: g.renderer.surfaceRain.value, weather: g.renderer.weather };
    });
    expect(reset).toEqual({ rain: 0, weather: "clear" });
    expect(errors).toEqual([]);
  });
}
