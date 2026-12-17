import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";

type Win = { __afterfall: any };

test("regional facade wear follows rotated footprints instead of map axes", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/");
  await expect(page.getByTestId("new-game")).toBeVisible();
  await page.getByTestId("new-game").click();
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  const results = await page.evaluate(async (source) => {
    const g = (window as unknown as Win).__afterfall;
    cancelAnimationFrame(g.raf);
    const three = performance.getEntriesByType("resource").find((e) => /\/three\.js\?/.test(e.name))?.name;
    if (!three) throw new Error("Missing loaded Three.js module");
    const T = await import(three),
      { BuildingBatch } = await import(source);
    const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setSize(512, 384);
    const scene = new T.Scene();
    scene.add(new T.AmbientLight(0xffffff, 3));
    const camera = new T.OrthographicCamera(-6.4, 6.4, 4.8, -4.8, 0.1, 100);
    const gl = renderer.getContext();
    const frames: { pixels: Uint8Array; png: string; calls: number; triangles: number }[] = [];
    // At -45 degrees the old world-X-plus-Z projection collapses a whole wall
    // into one column. Rotate the footprint and camera, not the finished mesh.
    for (const angle of [0, -Math.PI / 4, Math.PI / 2]) {
      const rotate = (x: number, z: number) => ({
        x: x * Math.cos(angle) - z * Math.sin(angle),
        y: x * Math.sin(angle) + z * Math.cos(angle),
      });
      const b = {
        id: "inspection",
        index: 0,
        type: "apartment",
        zone: "residential",
        rect: { x: 0, y: 0, w: 12.8, h: 9.6 },
        area: 122.88,
        floors: 3,
        height: 10.2,
        entrance: rotate(6.4, -1),
        facing: rotate(0, -1),
        footprint: [rotate(0, 0), rotate(12.8, 0), rotate(12.8, 9.6), rotate(0, 9.6)],
      };
      const batch = new BuildingBatch([b]);
      batch.setColors(0, new T.Color(0.6, 0.6, 0.6), new T.Color(0.6, 0.6, 0.6), 0);
      batch.commitColors();
      scene.add(batch.mesh);
      const centre = rotate(6.4, 0),
        front = rotate(6.4, -30);
      camera.position.set(front.x, 5, front.y);
      camera.lookAt(centre.x, 5, centre.y);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(512 * 384 * 4);
      gl.readPixels(0, 0, 512, 384, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      frames.push({
        pixels,
        png: renderer.domElement.toDataURL(),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      });
      scene.remove(batch.mesh);
      batch.dispose();
    }
    const differences = frames.slice(1).map((frame) => {
      let delta = 0;
      for (let i = 0; i < frame.pixels.length; i += 4)
        delta += Math.max(...[0, 1, 2].map((c) => Math.abs(frame.pixels[i + c] - frames[0].pixels[i + c])));
      return delta / (512 * 384);
    });
    renderer.dispose();
    return { differences, frames: frames.map((frame) => ({ png: frame.png, calls: frame.calls, triangles: frame.triangles })) };
  }, `/@fs/${process.cwd()}/packages/renderer/src/buildingBatch.ts`);
  for (let i = 0; i < results.frames.length; i++)
    await writeFile(info.outputPath(`facade-angle-${i}.png`), Buffer.from(results.frames[i].png.split(",")[1], "base64"));
  console.info("FACADE ROTATION", results.differences);
  for (const delta of results.differences) expect(delta).toBeLessThan(0.1);
  for (const frame of results.frames) {
    expect(frame.calls).toBe(results.frames[0].calls);
    expect(frame.triangles).toBe(results.frames[0].triangles);
  }
  expect(errors).toEqual([]);
});

for (const kind of ["generated", "real"] as const) {
  test(`${kind} weathered facades retain regional appearance and night lighting`, async ({ page }, info) => {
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
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("biome").selectOption("temperate");
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
    });
    const layouts: string[] = [];
    for (const biome of ["temperate", "tropical-humid", "arid", "snow"]) {
      const inspectedBuilding = await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        g.newGame(g.sim.city.seed, g.sim.city, "classic", "small", biome);
        g.sim.state.tick = 3000;
        const b = [...g.sim.city.buildings]
          .filter((b: any) => b.floors >= 2 && b.height < 18)
          .sort(
            (a: any, b: any) =>
              Math.hypot(a.entrance.x - g.sim.city.width / 2, a.entrance.y - g.sim.city.height / 2) -
              Math.hypot(b.entrance.x - g.sim.city.width / 2, b.entrance.y - g.sim.city.height / 2),
          )[0];
        if (!b) throw new Error("Missing facade inspection building");
        const r = g.renderer;
        r.rts.jumpTo(b.entrance.x, b.entrance.y);
        r.rts.yaw = r.rts.goalYaw = Math.atan2(b.facing.x, b.facing.y) + 0.35;
        r.rts.pitch = r.rts.goalPitch = 0.65;
        r.setWeather("clear", true);
        return b.index;
      }, biome);
      await page.waitForFunction(() => {
        const r = (window as unknown as Win).__afterfall.renderer;
        return r.buildings.materials.residential.map && r.vegetation?.group.visible;
      });
      for (const distance of [36, 110]) {
        const result = await page.evaluate((distance) => {
          const g = (window as unknown as Win).__afterfall,
            r = g.renderer;
          r.rts.distance = r.rts.goalDistance = distance;
          r.render(0);
          return {
            layout: JSON.stringify(g.sim.city.buildings),
            calls: r.renderer.info.render.calls,
            triangles: r.renderer.info.render.triangles,
            textures: r.renderer.info.memory.textures,
          };
        }, distance);
        layouts.push(result.layout);
        console.info("FACADE CITY", { kind, biome, distance, ...result, layout: undefined });
        await page.screenshot({ path: info.outputPath(`${kind}-${biome}-${distance}.png`) });
      }
      if (biome === "temperate") {
        const lit = await page.evaluate((index) => {
          const g = (window as unknown as Win).__afterfall,
            r = g.renderer;
          g.sim.enqueue({ type: "setBase", building: index });
          g.sim.tick();
          g.sim.state.tick = 15 * 600;
          r.rts.distance = r.rts.goalDistance = 36;
          r.refreshBuildingColors();
          r.render(0);
          return { hq: g.sim.state.hq, emission: r.buildings.materials.office.emissiveIntensity };
        }, inspectedBuilding);
        expect(lit.hq).toBe(inspectedBuilding);
        expect(lit.emission).toBeGreaterThan(0);
        await page.screenshot({ path: info.outputPath(`${kind}-temperate-night.png`) });
      }
    }
    expect(new Set(layouts).size).toBe(1);
    expect(errors).toEqual([]);
  });
}
