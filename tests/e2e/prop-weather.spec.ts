import { expect, test } from "@playwright/test";

type Win = { __afterfall: any };

for (const kind of ["generated", "real"] as const) {
  test(`${kind} street and roof props follow rain, late loads and winter reset`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /THREE|WebGL|shader/i.test(message.text())) errors.push(message.text());
    });
    let releaseProps!: () => void;
    const allowed = new Promise<void>((resolve) => {
      releaseProps = resolve;
    });
    await page.route("**/art/props/*.glb", async (route) => {
      await allowed;
      await route.continue();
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
    const pending = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
      g.sim.state.tick = 3000;
      g.renderer.setWeather("rain", true);
      g.renderer.render(0);
      return { pending: g.renderer.propScene === null, rain: g.renderer.surfaceRain.value };
    });
    expect(pending).toEqual({ pending: true, rain: 1 });
    releaseProps();
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.propScene);
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.vegetation?.group.visible);

    for (const category of ["street", "roof"] as const) {
      const result = await page.evaluate((category) => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer;
        const props = r.propScene.meshes as any[];
        const target = props.find((mesh) =>
          category === "street" ? mesh.name === "prop-car-surface_paint" : mesh.name.startsWith("prop-roof_"),
        );
        const matrix = target.matrix.clone();
        target.getMatrixAt(0, matrix);
        r.rts.jumpTo(matrix.elements[12], matrix.elements[14]);
        r.rts.distance = r.rts.goalDistance = category === "street" ? 20 : 60;
        r.rts.yaw = r.rts.goalYaw = -0.8;
        r.render(0);
        const solids = props.filter((p) => p.material?.isMeshStandardMaterial);
        const rain = r.surfaceRain;
        const transforms = solids.map((p) => Array.from(p.instanceMatrix.array));
        const grid = Array.from(g.sim.grid.kind);
        const tick = g.sim.state.tick;
        const own = new Set(
          props.filter((p) => (category === "roof" ? p.name.startsWith("prop-roof_") : !p.name.startsWith("prop-roof_"))),
        );
        // Hide unrelated surfaces because the city shares the same rain uniform.
        const hidden: any[] = [];
        r.scene.traverse((mesh: any) => {
          if (mesh.isMesh && mesh.visible && !own.has(mesh)) {
            hidden.push(mesh);
            mesh.visible = false;
          }
        });
        const gl = r.renderer.getContext();
        const frame = (amount: number) => {
          rain.value = amount;
          r.renderFrame();
          const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return pixels;
        };
        const dry = frame(0),
          wet = frame(1),
          restored = frame(0);
        let changed = 0,
          residual = 0;
        for (let i = 0; i < dry.length; i += 4) {
          if ([0, 1, 2].some((c) => Math.abs(dry[i + c] - wet[i + c]) > 2)) changed++;
          if ([0, 1, 2].some((c) => Math.abs(dry[i + c] - restored[i + c]) > 2)) residual++;
        }
        rain.value = 1;
        hidden.forEach((mesh) => {
          mesh.visible = true;
        });
        r.renderFrame();
        return {
          changed: changed / (dry.length / 4),
          residual,
          parts: solids.length,
          shared: solids.every((p) => p.material.userData.surfaceRain === rain),
          halo: props.filter((p) => p.material?.isMeshBasicMaterial).every((p) => !p.material.userData.surfaceRain),
          unchanged:
            tick === g.sim.state.tick &&
            JSON.stringify(grid) === JSON.stringify(Array.from(g.sim.grid.kind)) &&
            JSON.stringify(transforms) === JSON.stringify(solids.map((p) => Array.from(p.instanceMatrix.array))),
        };
      }, category);
      expect(result.parts).toBeGreaterThan(10);
      expect(result.changed).toBeGreaterThan(0.00001);
      expect(result.residual).toBe(0);
      expect(result.shared).toBe(true);
      expect(result.halo).toBe(true);
      expect(result.unchanged).toBe(true);
      console.log("PROP RAIN", { kind, category, changed: result.changed });
      await page.screenshot({ path: info.outputPath(`${kind}-${category}-rain.png`) });
    }
    const clearing = await page.evaluate(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      r.setWeather("clear");
      r.render(0.016);
      const eased = r.surfaceRain.value;
      r.setWeather("clear", true);
      r.render(0);
      return { eased, dry: r.surfaceRain.value };
    });
    expect(clearing.eased).toBeGreaterThan(0);
    expect(clearing.eased).toBeLessThan(1);
    expect(clearing.dry).toBe(0);
    for (const biome of ["snow", "temperate"] as const) {
      await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", biome);
      }, biome);
      await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.propScene);
      const state = await page.evaluate(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        r.render(0);
        const solids = r.propScene.meshes.filter((p: any) => p.material?.isMeshStandardMaterial);
        return {
          rain: r.surfaceRain.value,
          snow: solids.every((p: any) => p.material.userData.snowSurface === "roof"),
          bare: solids.every((p: any) => !p.material.userData.snowSurface),
          shared: solids.every((p: any) => p.material.userData.surfaceRain === r.surfaceRain),
        };
      });
      expect(state.rain).toBe(0);
      expect(state.shared).toBe(true);
      expect(biome === "snow" ? state.snow : state.bare).toBe(true);
    }
    expect(errors).toEqual([]);
  });
}
