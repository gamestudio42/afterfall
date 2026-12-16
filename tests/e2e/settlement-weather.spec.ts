import { expect, test } from "@playwright/test";

type Win = { __afterfall: any; __weatherFixture: () => void };
for (const kind of ["generated", "real", "fallback"] as const) {
  test(`${kind} settlement surfaces share snow and rain while ghosts stay readable`, async ({ page }, info) => {
    test.setTimeout(180_000);
    let releaseModels: (() => void) | undefined;
    if (kind === "generated") {
      const modelsAllowed = new Promise<void>((resolve) => {
        releaseModels = resolve;
      });
      await page.route("**/art/structures/*.glb", async (route) => {
        await modelsAllowed;
        await route.continue();
      });
    }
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
    if (kind === "fallback")
      await page.route("**/art/structures/*.glb", (route) => route.fulfill({ status: 404, body: "Missing structure fixture" }));
    await page.goto("/");
    await page.getByTestId("new-game").click();
    await page.getByTestId("biome").selectOption("snow");
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else {
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    if (releaseModels) {
      const pending = await page.evaluate(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return { snow: r.structureSnow.value, ready: r.structuresReady };
      });
      expect(pending).toEqual({ snow: 1, ready: false });
      releaseModels();
    }
    if (kind !== "fallback") await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.structuresReady);
    await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.vegetation?.group.visible);
    await page.evaluate(() => {
      const w = window as unknown as Win;
      const g = w.__afterfall;
      cancelAnimationFrame(g.raf);
      w.__weatherFixture = () => {
        const { sim, renderer: r } = g;
        const park = sim.city.parks[0].rect;
        const cx = Math.floor((park.x + park.w / 2) / 2),
          cy = Math.floor((park.y + park.h / 2) / 2);
        const pieces: [string, number, number, boolean][] = [
          ["wall", -5, 5, true],
          ["wall", -4, 5, true],
          ["wall", -3, 5, true],
          ["wall", -3, 4, true],
          ["gate", -2, 5, true],
          ["wall", -1, 5, true],
          ["tower", -4, -3, true],
          ["well", 1, -3, true],
          ["farm", 1, 1, true],
          ["tower", -5, 0, false],
        ];
        pieces.forEach(([kind, dx, dy, built], i) => {
          const e = {
            id: 9000 + i,
            health: { hp: i === 1 ? 25 : 100, max: 100 },
            structure: {
              kind,
              cx: cx + dx,
              cy: cy + dy,
              cells: [sim.grid.index(cx + dx, cy + dy)],
              built,
              progress: built ? 100 : 10,
              task: -1,
              output: {},
            },
          };
          sim.state.entities.set(e.id, e);
          sim.stampStructure(e);
        });
        sim.state.tick = 5 * 600;
        r.rts.jumpTo(cx * 2, cy * 2);
        r.rts.distance = r.rts.goalDistance = 45;
        r.rts.yaw = r.rts.goalYaw = 0.45;
        r.render(0);
        // Isolate the construction kit from overlapping park canopies for review.
        r.vegetation.group.visible = false;
        const fallback = r.cityGroup.getObjectByName("park-tree-fallback");
        if (fallback) fallback.visible = false;
        r.renderFrame();
      };
      w.__weatherFixture();
    });
    const result = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer;
      const state = JSON.stringify(g.sim.state),
        grid = JSON.stringify(Array.from(g.sim.grid.kind));
      const gl = r.renderer.getContext();
      const pixels = () => {
        r.renderFrame();
        const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      const diff = (a: Uint8Array, b: Uint8Array) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4)
          if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 2) n++;
        return n / (a.length / 4);
      };
      const initialSnow = r.structureSnow.value;
      r.structureSnow.value = 0;
      const dry = pixels();
      r.structureSnow.value = 1;
      const snowy = pixels();
      r.structureSnow.value = 0;
      const restored = pixels();
      r.structureSnow.value = 1;
      r.selection.structure = 9006;
      r.render(0);
      const selected = pixels();
      const models = [...r.structureModels.values()] as any[];
      return {
        initialSnow,
        changed: diff(dry, snowy),
        residual: diff(dry, restored),
        selected: diff(snowy, selected),
        unchanged: state === JSON.stringify(g.sim.state) && grid === JSON.stringify(Array.from(g.sim.grid.kind)),
        shared: models.every((m) =>
          m.parts.every(
            (p: any) => p.material.userData.snowAmount === r.structureSnow && p.material.userData.surfaceRain === r.surfaceRain,
          ),
        ),
        materials: models.flatMap((m) => m.parts.map((p: any) => p.material.uuid)),
        fallback: r.structures.material.userData.snowAmount === r.structureSnow,
        ghost: r.blueprints.material.userData.snowSurface ?? null,
        preview: r.preview.material.userData.snowSurface ?? null,
        damage: models.flatMap((m) =>
          m.ids.includes(9001) ? [m.parts[0].geometry.getAttribute("structureDamage").getX(m.ids.indexOf(9001))] : [],
        ),
      };
    });
    expect(errors).toEqual([]);
    expect(result.initialSnow).toBe(1);
    expect(result.changed).toBeGreaterThan(0.0001);
    expect(result.residual).toBe(0);
    expect(result.unchanged).toBe(true);
    expect(result.shared).toBe(true);
    expect(result.fallback).toBe(true);
    expect(result.ghost).toBeNull();
    expect(result.preview).toBeNull();
    if (kind !== "fallback") {
      expect(result.selected).toBeGreaterThan(0.00001);
      expect(result.damage[0]).toBeCloseTo(0.75);
    }
    await page.screenshot({ path: info.outputPath(`${kind}-snow-settlement.png`) });
    const reset = await page.evaluate(() => {
      const w = window as unknown as Win,
        g = w.__afterfall,
        r = g.renderer;
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "temperate");
      w.__weatherFixture();
      return {
        snow: r.structureSnow.value,
        rain: r.surfaceRain.value,
        materials: ([...r.structureModels.values()] as any[]).flatMap((m) => m.parts.map((p: any) => p.material.uuid)),
      };
    });
    expect(reset.snow).toBe(0);
    expect(reset.rain).toBe(0);
    expect(reset.materials).toEqual(result.materials);
    const wet = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer;
      r.setWeather("rain", true);
      r.render(0);
      r.vegetation.group.visible = false;
      // The uniform is shared with the city: compare the structure region by hiding
      // unrelated renderables, without adding a separate rendering path in production.
      const hidden: any[] = [];
      const structures = new Set([...r.structureModels.values()].flatMap((m: any) => m.parts));
      structures.add(r.structures);
      structures.add(r.plinths);
      r.scene.traverse((child: any) => {
        if (child.isMesh && !structures.has(child) && child.visible) {
          hidden.push(child);
          child.visible = false;
        }
      });
      const gl = r.renderer.getContext();
      const frame = (amount: number) => {
        r.surfaceRain.value = amount;
        r.renderFrame();
        const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      const dry = frame(0),
        rain = frame(1);
      let changed = 0;
      for (let i = 0; i < dry.length; i += 4)
        if (Math.max(Math.abs(dry[i] - rain[i]), Math.abs(dry[i + 1] - rain[i + 1]), Math.abs(dry[i + 2] - rain[i + 2])) > 2) changed++;
      hidden.forEach((c) => (c.visible = true));
      r.renderFrame();
      return { changed: changed / (dry.length / 4), snow: r.structureSnow.value, wet: r.surfaceRain.value };
    });
    expect(wet.changed).toBeGreaterThan(0.00001);
    expect(wet.snow).toBe(0);
    expect(wet.wet).toBe(1);
    await page.screenshot({ path: info.outputPath(`${kind}-rain-settlement.png`) });
    console.log("SETTLEMENT WEATHER", { kind, snowPixels: result.changed, rainPixels: wet.changed });
    expect(errors).toEqual([]);
  });
}
