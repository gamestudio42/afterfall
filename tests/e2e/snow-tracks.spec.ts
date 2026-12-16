import { expect, test } from "@playwright/test";
import { SNOW_TRACK_CAPACITY, SURVIVOR_TRACK_CAPACITY, SNOW_TRACK_LIFE } from "../../packages/renderer/src/snowTracks";
import { TICK_SECONDS } from "../../packages/shared/src/time";

type Win = { __afterfall: any };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} moving characters leave bounded snow tracks that pause and clear`, async ({ page }, info) => {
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
    await page.goto(kind === "real" ? "/?characters=reference" : "/");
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
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.unitParts.length && r.infectedParts.length && r.vegetation?.group.visible && r.groundMats.ground.map;
    });
    const moved = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        s = g.sim,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      const f = r.reclamation;
      const clear = (x: number, z: number) => {
        const c = Math.floor((x - f.x0) / f.cell),
          row = Math.floor((z - f.z0) / f.cell),
          i = row * f.cols + c;
        return (
          c >= 0 &&
          row >= 0 &&
          c < f.cols &&
          row < f.rows &&
          !f.road[i] &&
          !f.water[i] &&
          !f.building[i] &&
          s.grid.passable(x, z, "survivor")
        );
      };
      let at: { x: number; z: number } | undefined;
      for (let z = 40; z < s.city.height - 40 && !at; z += 4)
        for (let x = 40; x < s.city.width - 40 && !at; x += 4) {
          let free = true;
          for (let dx = -12; dx <= 12 && free; dx += 1)
            for (let dz = -4; dz <= 4; dz += 1)
              if (!clear(x + dx, z + dz)) {
                free = false;
                break;
              }
          if (free) at = { x, z };
        }
      if (!at) throw new Error("No open snowy corridor for the movement fixture");
      const base = s.city.buildings[0];
      g.command({ type: "setBase", building: base.index });
      s.update(0, 0);
      for (const [id, e] of s.state.entities) if (e.survivor || e.infected) s.state.entities.delete(id);
      s.state.tick = 3000;
      const human = s.spawnSurvivor(at.x - 3, at.z, { weapon: "crowbar" });
      human.survivor.stance = "passive";
      human.survivor.manual = true;
      s.setDestination(human, at.x + 10, at.z, "survivor");
      const infected = s.spawnInfected("walker", at.x - 10, at.z + 2, -1);
      const start = { human: human.transform.x, infected: infected.transform.x };
      r.rts.jumpTo(at.x, at.z);
      r.rts.distance = r.rts.goalDistance = 24;
      r.rts.yaw = r.rts.goalYaw = 0.4;
      r.vegetation.group.visible = false; // expose sole marks beneath park canopies
      r.render(0);
      for (let i = 0; i < 50; i++) {
        s.update(100, 1);
        r.render(0.1);
      }
      r.vegetation.group.visible = false;
      r.renderFrame();
      const tracks = r.snowTracks.mesh;
      const births = Array.from(tracks.geometry.getAttribute("trackBirth").array) as number[];
      return {
        human: human.transform.x - start.human,
        infected: infected.transform.x - start.infected,
        count: tracks.count,
        visible: tracks.visible,
        births,
      };
    });
    expect(moved.human).toBeGreaterThan(3);
    expect(Math.abs(moved.infected)).toBeGreaterThan(1);
    expect(moved.count).toBeLessThanOrEqual(SNOW_TRACK_CAPACITY);
    expect(moved.births.slice(0, SURVIVOR_TRACK_CAPACITY).some((t) => t > 0)).toBe(true);
    expect(moved.births.slice(SURVIVOR_TRACK_CAPACITY).some((t) => t > 0)).toBe(true);
    expect(moved.visible).toBe(true);
    const visual = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall,
        r = g.renderer,
        m = r.snowTracks.mesh;
      const gl = r.renderer.getContext();
      const capture = (visible: boolean) => {
        m.visible = visible;
        r.renderFrame();
        const p = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, p);
        return { pixels: p, calls: r.renderer.info.render.calls };
      };
      const without = capture(false),
        withTracks = capture(true);
      let changed = 0;
      for (let i = 0; i < without.pixels.length; i += 4)
        if ([0, 1, 2].some((c) => Math.abs(without.pixels[i + c] - withTracks.pixels[i + c]) > 2)) changed++;
      const before = JSON.stringify([Array.from(m.instanceMatrix.array), Array.from(m.geometry.getAttribute("trackBirth").array)]);
      const tick = g.sim.state.tick,
        version = m.instanceMatrix.version;
      r.render(0.2);
      r.render(0.2);
      return {
        changed: changed / (without.pixels.length / 4),
        calls: withTracks.calls - without.calls,
        paused:
          g.sim.state.tick === tick &&
          before === JSON.stringify([Array.from(m.instanceMatrix.array), Array.from(m.geometry.getAttribute("trackBirth").array)]),
        uploads: m.instanceMatrix.version - version,
      };
    });
    expect(visual.changed).toBeGreaterThan(0.00001);
    expect(visual.calls).toBe(1);
    expect(visual.paused).toBe(true);
    expect(visual.uploads).toBe(0);
    await page.screenshot({ path: info.outputPath(`${kind}-snow-tracks.png`) });
    const expired = await page.evaluate(
      ({ life, tickSeconds }) => {
        const g = (window as unknown as Win).__afterfall,
          r = g.renderer;
        r.rts.distance = r.rts.goalDistance = 180;
        r.render(0);
        const distant = r.snowTracks.mesh.visible;
        r.rts.distance = r.rts.goalDistance = 24;
        g.sim.state.tick += Math.ceil((life + 1) / tickSeconds);
        r.render(0);
        return { distant, expired: r.snowTracks.mesh.visible };
      },
      { life: SNOW_TRACK_LIFE, tickSeconds: TICK_SECONDS },
    );
    expect(expired).toEqual({ distant: false, expired: false });
    const reset = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.newGame(g.sim.city.seed, g.sim.city, "classic", "medium", "temperate");
      g.renderer.render(0);
      return { count: g.renderer.snowTracks.mesh.count, visible: g.renderer.snowTracks.mesh.visible };
    });
    expect(reset).toEqual({ count: 0, visible: false });
    expect(errors).toEqual([]);
  });
}
