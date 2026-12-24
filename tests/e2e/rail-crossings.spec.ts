import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { FIXTURE_CENTER, syntheticOverpass } from "../../packages/world/tests/fixtures/osm";

for (const biome of ["temperate", "snow"]) {
  test(`mapped railway barriers remain raised and off the road in ${biome}`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    const { lat, lon } = FIXTURE_CENTER,
      kLon = 111_320 * Math.cos((lat * Math.PI) / 180);
    const cx = -Math.sin((17 * Math.PI) / 180) * 35,
      cy = Math.cos((17 * Math.PI) / 180) * 35;
    const geo = (x: number, y: number) => ({ lat: lat - y / 111_132, lon: lon + x / kLon });
    await page.route("**/api/interpreter", (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(
          decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"')
            ? {
                elements: [
                  { type: "way", id: 99001, tags: { railway: "rail" }, geometry: [geo(-200, cy), geo(200, cy)] },
                  { type: "node", id: 99002, tags: { railway: "level_crossing", "crossing:barrier": "half" }, ...geo(cx, cy) },
                ],
              }
            : syntheticOverpass(),
        ),
      }),
    );
    await page.route("**/elevation-tiles-prod/**", (route) => route.abort());
    await page.goto("/?quality=high&post=on");
    await page.getByTestId("new-game").click();
    await page.getByTestId("biome").selectOption(biome);
    await page.getByTestId("map-real").click();
    await page.getByTestId("start-real").click();
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => (window as any).__afterfall.renderer.groundMats.ground.map);
    const result = await page.evaluate(
      async ({ source }) => {
        const g = (window as any).__afterfall,
          r = g.renderer;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        g.ignoreMouse = true;
        g.sim.state.tick = 3000;
        const crossing = g.sim.city.railCrossings[0];
        r.rts.jumpTo(crossing.x, crossing.y);
        r.rts.distance = r.rts.goalDistance = 45;
        r.rts.pitch = r.rts.goalPitch = 0.8;
        r.rts.yaw = r.rts.goalYaw = 0.4;
        const group = r.scene.getObjectByName("rail-crossings");
        const before = JSON.stringify(g.sim.state, (_, v) => (v instanceof Map ? [...v] : v));
        r.render(0);
        r.renderFrame(); // Include the same shadow pass in both comparisons.
        const draws = r.drawCalls;
        group.visible = false;
        r.renderFrame();
        const hiddenDraws = r.drawCalls;
        group.visible = true;
        r.renderFrame();
        const railMesh = r.scene.getObjectByName("rail-steel");
        const centre = r.toScreen(crossing.x, crossing.y, 0.05);
        const gl = r.renderer.getContext();
        const read = () => {
          r.renderFrame();
          const data = new Uint8Array(40 * 40 * 4);
          const scale = r.canvas.width / r.canvas.clientWidth;
          gl.readPixels(
            Math.round(centre.x * scale) - 20,
            r.canvas.height - Math.round(centre.y * scale) - 20,
            40,
            40,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            data,
          );
          return data;
        };
        const railsOn = read();
        railMesh.visible = false;
        const railsOff = read();
        railMesh.visible = true;
        let railPixels = 0;
        for (let i = 0; i < railsOn.length; i += 4)
          if (Math.max(...[0, 1, 2].map((c) => Math.abs(railsOn[i + c] - railsOff[i + c]))) > 3) railPixels++;
        const unchanged = before === JSON.stringify(g.sim.state, (_, v) => (v instanceof Map ? [...v] : v));
        const { serialize, deserialize } = await import(source);
        const loaded = deserialize(serialize(g.sim));
        r.renderFrame();
        return {
          png: r.canvas.toDataURL("image/png"),
          railPixels,
          count: group.children.length,
          extraDraws: draws - hiddenDraws,
          unchanged,
          crossings: g.sim.city.railCrossings,
          loaded: loaded.city.railCrossings,
          grid: JSON.stringify(Array.from(g.sim.grid.kind)) === JSON.stringify(Array.from(loaded.grid.kind)),
        };
      },
      { source: `/@fs/${process.cwd()}/packages/core/src/index.ts`, cx, cy },
    );
    console.log("CROSSING", biome, result.railPixels);
    expect(result.railPixels).toBeGreaterThan(5);
    expect(result.count).toBe(3);
    expect(result.extraDraws).toBeGreaterThanOrEqual(3);
    expect(result.extraDraws).toBeLessThanOrEqual(6);
    expect(result.unchanged).toBe(true);
    expect(result.grid).toBe(true);
    expect(result.loaded).toEqual(result.crossings);
    await writeFile(info.outputPath(`${biome}.png`), Buffer.from(result.png.split(",")[1], "base64"));
    expect(errors).toEqual([]);
  });
}
