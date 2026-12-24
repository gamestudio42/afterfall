import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

// Controlled, opt-in visual/performance review; not a campaign difficulty test.
// NIGHT_DEFENSE=1 PW_GPU=hardware pnpm test:e2e tests/e2e/night-defense.spec.ts --workers=1
test.skip(process.env.NIGHT_DEFENSE !== "1", "set NIGHT_DEFENSE=1 with a hardware GPU");

for (const cast of ["current", "reference"]) {
  for (const weather of ["clear", "rain", "snow"]) {
    test(`night defense ${cast} ${weather}`, async ({ page }, info) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 1920, height: 1080 });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`/?characters=${cast}&quality=high&post=on`);
      await page.getByTestId("new-game").click();
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("biome").selectOption(weather === "snow" ? "snow" : "temperate");
      await page.getByTestId("start").click();
      await expect(page.getByTestId("help")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => {
        const r = (window as any).__afterfall.renderer;
        return (
          r.unitParts.length &&
          r.infectedParts.length &&
          r.structuresReady &&
          r.vfx.muzzleReady &&
          r.vfx.meleeReady &&
          r.vfx.deathReady &&
          r.vfx.collapseReady &&
          r.groundMats.ground.map
        );
      });
      const result = await page.evaluate(
        async ({ weather, tick }) => {
          const g = (window as any).__afterfall,
            s = g.sim,
            r = g.renderer;
          cancelAnimationFrame(g.raf);
          g.setSpeed(0);
          g.ignoreMouse = true;
          g.keys.clear();
          const at = s.city.intersections.find(
            (p: any) => p.x > 120 && p.y > 120 && s.grid.walkable(p.x - 12, p.y, p.x + 16, p.y, "survivor", 0),
          );
          if (!at) throw new Error("No clear street for the defense fixture");
          const hq = [...s.city.buildings].sort(
            (a: any, b: any) => Math.hypot(a.entrance.x - at.x, a.entrance.y - at.y) - Math.hypot(b.entrance.x - at.x, b.entrance.y - at.y),
          )[0];
          s.enqueue({ type: "setBase", building: hq.index });
          s.update(0, 0);
          s.state.entities.clear();
          s.state.tick = tick;
          s.accumulator = 0;
          r.time = 0;
          // A completed, weakened defensive line makes a breach observable
          // without changing runtime balance. Normal AI decides whether to attack it.
          const cell = s.grid.cellOf(at.x, at.y),
            cx = cell % s.grid.cols,
            cy = Math.floor(cell / s.grid.cols);
          const cells: [number, number][] = [];
          for (let dy = -6; dy <= 6; dy++) if (g.cellValid("wall", cx, cy + dy, 0)) cells.push([cx, cy + dy]);
          s.enqueue({ type: "placeStructures", kind: "wall", cells });
          s.update(0, 0);
          let towerCell: [number, number] | undefined;
          for (let dy = 2; dy <= 8 && !towerCell; dy++) if (g.cellValid("tower", cx + 2, cy + dy, 0)) towerCell = [cx + 2, cy + dy];
          if (!towerCell) throw new Error("No exposed watchtower site");
          s.enqueue({ type: "placeStructures", kind: "tower", cells: [towerCell] });
          s.update(0, 0);
          for (const e of s.structures()) {
            e.structure.built = true;
            e.health = { hp: 30, max: 600 };
            s.stampStructure(e);
          }
          s.state.tasks.clear();
          const initialStructures = [...s.structures()].length;
          const tower = [...s.structures()].find((e: any) => e.structure.kind === "tower");
          const spots: { x: number; y: number }[] = [];
          for (let y = -25; y <= 25; y += 1.4)
            for (let x = -25; x <= 25; x += 1.4) {
              if (s.grid.walkable(at.x + x, at.y + y, at.x + x, at.y + y, "survivor", 0)) spots.push({ x: at.x + x, y: at.y + y });
            }
          const left = spots
            .filter((p) => p.x < at.x - 2)
            .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
          const right = spots
            .filter((p) => p.x > at.x + 2)
            .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
          if (left.length < 40 || right.length < 256) throw new Error(`Insufficient fixture positions: ${left.length}/${right.length}`);
          for (let i = 0; i < 40; i++) {
            const p = left[i],
              e = s.spawnSurvivor(p.x, p.y, { weapon: "rifle" });
            e.survivor.manual = true;
            if (i === 0) {
              e.survivor.mounted = tower.id;
              Object.assign(e.transform, { x: tower.transform.x, y: tower.transform.y, px: tower.transform.x, py: tower.transform.y });
            }
          }
          for (let i = 0; i < 256; i++) {
            const p = right[i];
            s.spawnInfected(["walker", "runner", "brute"][i % 3], p.x, p.y, 0);
          }
          r.rts.jumpTo(at.x, at.y);
          r.rts.distance = r.rts.goalDistance = 92;
          r.rts.pitch = r.rts.goalPitch = 0.92;
          r.rts.yaw = r.rts.goalYaw = 0.4;
          r.renderer.setPixelRatio(1);
          r.resize(1920, 1080);
          r.setWeather(weather, true);
          const gl = r.renderer.getContext() as WebGL2RenderingContext;
          const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
          if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error(`Hardware GPU required: ${r.gpuName}`);
          const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
          // Warm scene/character programs while the encounter is paused.
          for (let i = 0; i < 60; i++) {
            await frame();
            r.render(0);
          }
          const emitted: Record<string, number> = {},
            dropped: Record<string, number> = {};
          const emit = r.vfx.emitOne.bind(r.vfx);
          r.vfx.emitOne = (fx: any) => {
            emitted[fx.type] = (emitted[fx.type] ?? 0) + 1;
            const old = new Set(r.vfx.bursts);
            emit(fx);
            if (fx.type !== "noise" && !r.vfx.bursts.some((b: any) => !old.has(b))) dropped[fx.type] = (dropped[fx.type] ?? 0) + 1;
          };
          const pending: WebGLQuery[] = [],
            gpu: number[] = [],
            cpu: number[] = [],
            frames: number[] = [];
          const captures: { frame: number; png: string }[] = [];
          let maxSprites = 0,
            maxParticles = 0,
            maxCalls = 0;
          const poll = () => {
            if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU timer query");
            while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
              const q = pending.shift()!;
              gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
              gl.deleteQuery(q);
            }
          };
          g.setSpeed(1);
          let previous = await frame();
          // Ten seconds of genuine simulation. Timing excludes the first four
          // seconds of combat and screenshot readback frames.
          for (let i = 0; i < 600; i++) {
            const now = await frame(),
              measured = i >= 240 && i < 420;
            if (measured) frames.push(now - previous);
            previous = now;
            const q = measured ? gl.createQuery()! : null;
            if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
            const start = performance.now();
            g.step(1 / 60);
            if (measured) cpu.push(performance.now() - start);
            if (q) {
              gl.endQuery(ext.TIME_ELAPSED_EXT);
              pending.push(q);
            }
            poll();
            maxSprites = Math.max(maxSprites, r.vfx.pool.filter((m: any) => m.visible).length);
            maxParticles = Math.max(maxParticles, r.vfx.active);
            maxCalls = Math.max(maxCalls, r.drawCalls);
            if ([6, 90, 180, 450, 540, 599].includes(i)) captures.push({ frame: i, png: r.canvas.toDataURL("image/png") });
          }
          for (let i = 0; pending.length && i < 120; i++) {
            await frame();
            poll();
          }
          const dist = (a: number[]) => {
            a.sort((a, b) => a - b);
            return { p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)] };
          };
          return {
            adapter: r.gpuName,
            canvas: { width: r.canvas.width, height: r.canvas.height },
            quality: r.quality,
            post: r.postEnabled,
            camera: r.rts.target.toArray(),
            expectedCamera: [at.x, 0, at.y],
            samples: gpu.length,
            cpuMs: dist(cpu),
            gpuMs: dist(gpu),
            frameMs: dist(frames),
            emitted,
            dropped,
            maxSprites,
            maxParticles,
            maxCalls,
            initialStructures,
            structures: [...s.structures()].length,
            survivors: [...s.survivors()].length,
            infected: [...s.infected()].length,
            tick: s.state.tick,
            simulation: JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v)),
            captures,
          };
        },
        { weather, tick: tickAt(2, 23) },
      );
      const { captures, simulation, ...report } = result;
      await writeFile(info.outputPath("timing.json"), JSON.stringify(report, null, 2));
      await writeFile(info.outputPath("simulation.json"), simulation);
      for (const c of captures) await writeFile(info.outputPath(`frame-${c.frame}.png`), Buffer.from(c.png.split(",")[1], "base64"));
      console.log("NIGHT DEFENSE", cast, weather, JSON.stringify(report));
      expect(result.samples).toBe(180);
      expect(result.canvas).toEqual({ width: 1920, height: 1080 });
      expect(result.post).toBe(true);
      expect(result.quality).toBe("high");
      expect(result.camera).toEqual(result.expectedCamera);
      expect([result.initialStructures, result.structures, result.survivors, result.infected]).toEqual([14, 13, 39, 149]);
      expect(result.tick).toBe(tickAt(2, 23) + 100);
      expect(result.emitted.shot).toBeGreaterThan(0);
      expect(result.emitted.melee).toBeGreaterThan(0);
      expect(result.emitted.collapse).toBeGreaterThan(0);
      expect(result.maxSprites).toBeLessThanOrEqual(24);
      expect(result.maxParticles).toBeLessThanOrEqual(720);
      expect(errors).toEqual([]);
    });
  }
}
