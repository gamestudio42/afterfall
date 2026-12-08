import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

// Hardware-only diagnosis; disabled in routine CI.
test.skip(process.env.ADAPTIVE_PROFILE !== "1", "set ADAPTIVE_PROFILE=1 and PW_GPU=hardware");
for (const mode of ["normal-auto", "horde-auto", "full", "no-post", "no-shadows", "no-scenery", "floor75", "floor60"]) {
  test(`adaptive profile ${mode}`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(
      `/?characters=reference&quality=${mode.endsWith("auto") ? "auto" : "high"}&post=${mode.endsWith("auto") ? "auto" : "on"}`,
    );
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map;
    });
    const stats = await page.evaluate(
      async ({ tick, mode }) => {
        const g = (window as any).__afterfall,
          s = g.sim,
          r = g.renderer;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        // Menu clicks can leave the pointer at an edge. Benchmark a fixed view.
        g.ignoreMouse = true;
        g.keys.clear();
        const at = s.city.intersections.find((p: any) => p.x > 120 && p.y > 120);
        const hq = [...s.city.buildings].sort(
          (a: any, b: any) => Math.hypot(a.entrance.x - at.x, a.entrance.y - at.y) - Math.hypot(b.entrance.x - at.x, b.entrance.y - at.y),
        )[0];
        g.command({ type: "setBase", building: hq.index });
        s.update(0, 0);
        s.state.tick = tick;
        if (mode !== "normal-auto") s.state.entities.clear();
        // A deterministic crowded street fixture, not a campaign difficulty claim.
        const spots: { x: number; y: number }[] = [];
        for (let y = -24; y <= 24; y += 1.4) {
          for (let x = -24; x <= 24; x += 1.4) {
            if (s.grid.walkable(at.x + x, at.y + y, at.x + x, at.y + y, "survivor", 0)) spots.push({ x: at.x + x, y: at.y + y });
          }
        }
        if (spots.length < 296) throw new Error("Not enough walkable horde fixture positions");
        spots.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
        const kinds = ["walker", "runner", "brute"];
        for (let i = 0; i < (mode === "normal-auto" ? 0 : 296); i++) {
          const p = spots[i];
          const e = i < 40 ? s.spawnSurvivor(p.x, p.y, { weapon: "crowbar" }) : s.spawnInfected(kinds[(i - 40) % 3], p.x, p.y, -1);
          // Keep the population comparable while real AI, movement and combat run.
          e.health.hp = e.health.max = 1e9;
        }
        r.rts.jumpTo(at.x, at.y);
        r.rts.distance = r.rts.goalDistance = 92;
        r.rts.pitch = r.rts.goalPitch = 0.92;
        r.rts.yaw = r.rts.goalYaw = 0.4;
        const adaptive = mode.endsWith("auto");
        if (!adaptive) {
          r.renderer.setPixelRatio(1);
          r.resize(1920, 1080);
        }
        if (mode.startsWith("floor")) {
          r.setQuality("low");
          r.setPost("auto");
          r.renderer.setPixelRatio(mode === "floor75" ? 0.75 : 0.6);
          r.resize(1920, 1080);
        }
        if (mode === "no-post") r.setPost("off");
        if (mode === "no-shadows") {
          r.renderer.shadowMap.enabled = false;
          // Recompile lit materials too: skipping only shadow-map updates leaves
          // existing programs sampling the old maps and is not a full ablation.
          r.scene.traverse((object: any) => {
            const material = object.material;
            for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
          });
        }
        if (mode === "no-scenery") {
          const draw = r.draw.bind(r);
          r.draw = () => {
            r.cityGroup.visible = false;
            draw();
          };
        }
        g.setSpeed(1);
        const gl = r.renderer.getContext() as WebGL2RenderingContext;
        const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error(`Hardware GPU timing required: ${r.gpuName}`);
        const pending: WebGLQuery[] = [],
          cpu: number[] = [],
          gpu: number[] = [],
          frames: number[] = [];
        const poll = () => {
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU query; measurement invalid");
          while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
            const q = pending.shift()!;
            gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(q);
          }
        };
        const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const step = () => (adaptive ? g.frame() : g.step(1 / 60));
        if (adaptive) {
          const warmupEnd = performance.now() + 20000;
          do {
            await frame();
            step();
          } while (performance.now() < warmupEnd);
        } else {
          // Equal simulation advancement for diagnostic comparisons.
          for (let i = 0; i < 60; i++) {
            await frame();
            step();
          }
        }
        const warmTick = s.state.tick;
        let previous = await frame();
        for (let i = 0; i < 180; i++) {
          const now = await frame();
          frames.push(now - previous);
          previous = now;
          const q = gl.createQuery()!;
          gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
          const start = performance.now();
          step();
          cpu.push(performance.now() - start);
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          pending.push(q);
          poll();
        }
        for (let i = 0; pending.length && i < 120; i++) {
          await frame();
          poll();
        }
        if (pending.length) throw new Error("GPU queries did not complete");
        const distribution = (a: number[]) => {
          a.sort((a, b) => a - b);
          return { p50: +a[Math.floor(a.length * 0.5)].toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(2) };
        };
        const cost = (parts: any[]) => ({
          batches: parts.filter((p) => p.count).length,
          triangles: parts.reduce((n, p) => n + (p.geometry.index.count / 3) * p.count, 0),
        });
        // Capture in the same task as a render; the default framebuffer is not preserved.
        g.step(0);
        return {
          camera: { expected: [at.x, at.y], actual: [r.rts.target.x, r.rts.target.z], distance: r.rts.distance },
          adapter: r.gpuName,
          samples: gpu.length,
          simulationTicks: s.state.tick - warmTick,
          cpuMs: distribution(cpu),
          gpuMs: distribution(gpu),
          frameMs: distribution(frames),
          canvas: { width: r.canvas.width, height: r.canvas.height },
          sceneTarget: r.postFx ? { width: r.postFx.composer.readBuffer.width, height: r.postFx.composer.readBuffer.height } : null,
          scale: r.resolutionScale,
          pixelRatio: r.renderer.getPixelRatio(),
          quality: r.quality,
          post: r.postEnabled,
          survivors: [...s.survivors()].length,
          infected: [...s.infected()].length,
          characters: { survivors: cost(r.unitParts), infected: cost(r.infectedParts) },
          drawCalls: r.drawCalls,
          png: r.canvas.toDataURL("image/png"),
        };
      },
      { tick: mode === "horde-auto" ? tickAt(2, 23) : tickAt(2, 12), mode },
    );
    const { png, ...report } = stats;
    await writeFile(info.outputPath("horde.png"), Buffer.from(png.split(",")[1], "base64"));
    await writeFile(info.outputPath("timing.json"), JSON.stringify(report, null, 2));
    console.log(`PROFILE ${mode}`, JSON.stringify(report));
    expect(stats.samples).toBe(180);
    expect(stats.camera.actual).toEqual(stats.camera.expected);
    expect(stats.camera.distance).toBe(92);
    expect(stats.simulationTicks).toBeGreaterThan(0);
    if (mode !== "normal-auto") {
      expect(stats.survivors).toBe(40);
      expect(stats.infected).toBe(256);
    }
    if (!mode.endsWith("auto") && !mode.startsWith("floor")) expect(stats.canvas).toEqual({ width: 1920, height: 1080 });
    if (mode.startsWith("floor")) {
      expect(stats.quality).toBe("low");
      expect(stats.post).toBe(false);
      expect(stats.canvas).toEqual(mode === "floor75" ? { width: 1440, height: 810 } : { width: 1152, height: 648 });
    }
    if (stats.sceneTarget) expect(stats.sceneTarget).toEqual(stats.canvas);
    expect(errors).toEqual([]);
  });
}
