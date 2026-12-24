import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

test.skip(process.env.ENVIRONMENT_PROFILE !== "1", "set ENVIRONMENT_PROFILE=1 and PW_GPU=hardware");
for (const hour of [12, 23]) {
  test(`paired environment and character cost at hour ${hour}`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.goto("/?characters=reference&quality=high&post=on");
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map && r.vegetation?.group.visible;
    });
    const result = await page.evaluate(
      async (tick) => {
        const g = (window as any).__afterfall,
          s = g.sim,
          r = g.renderer;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        g.ignoreMouse = true;
        g.keys.clear();
        const at = s.city.intersections.find((p: any) => p.x > 120 && p.y > 120);
        s.state.entities.clear();
        const spots = [];
        for (let y = -24; y <= 24; y += 1.4)
          for (let x = -24; x <= 24; x += 1.4)
            if (s.grid.walkable(at.x + x, at.y + y, at.x + x, at.y + y, "survivor", 0)) spots.push({ x: at.x + x, y: at.y + y });
        spots.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
        if (spots.length < 296) throw new Error("Insufficient horde positions");
        for (let i = 0; i < 296; i++) {
          const p = spots[i];
          if (i < 40) s.spawnSurvivor(p.x, p.y);
          else s.spawnInfected(["walker", "runner", "brute"][(i - 40) % 3], p.x, p.y, 0);
        }
        s.state.tick = tick;
        r.rts.jumpTo(at.x, at.y);
        r.rts.distance = r.rts.goalDistance = 92;
        r.rts.pitch = r.rts.goalPitch = 0.92;
        r.rts.yaw = r.rts.goalYaw = 0.4;
        r.renderer.setPixelRatio(1);
        r.resize(1920, 1080);
        r.setWeather("clear", true);
        r.render(0);
        const original = JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v)),
          env = r.scene.environment;
        if (!env) throw new Error("Full environment required");
        const characterParts = [...r.unitParts, ...r.infectedParts].filter((m: any) => m.visible);
        const gl = r.renderer.getContext() as WebGL2RenderingContext,
          ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error(`Hardware timing required: ${r.gpuName}`);
        const modes = ["full", "no-environment", "no-effects", "no-characters"] as const;
        type Mode = (typeof modes)[number];
        const samples: Record<Mode, number[]> = { full: [], "no-environment": [], "no-effects": [], "no-characters": [] };
        const calls: Partial<Record<Mode, number>> = {},
          triangles: Partial<Record<Mode, number>> = {};
        const pending: { q: WebGLQuery; mode: Mode }[] = [];
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const poll = () => {
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU timing");
          while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
            const p = pending.shift()!;
            samples[p.mode].push(gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(p.q);
          }
        };
        const setMode = (mode: Mode) => {
          r.setPost(mode === "no-effects" ? "off" : "on");
          // Keep sky lighting and the scene MSAA target for the effects-only ablation.
          r.scene.environment = mode === "no-environment" ? null : env;
          for (const m of characterParts) m.visible = mode !== "no-characters";
          r.scene.traverse((o: any) => {
            for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.needsUpdate = true;
          });
        };
        const captures: Record<string, string> = {};
        // Forward/reverse blocks reduce order bias. Recompile and warm outside timing.
        for (const mode of [...modes, ...[...modes].reverse()]) {
          setMode(mode);
          for (let i = 0; i < 30; i++) {
            await frame();
            r.renderFrame();
          }
          for (let i = 0; i < 60; i++) {
            await frame();
            const q = gl.createQuery()!;
            gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
            r.renderFrame();
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            pending.push({ q, mode });
            poll();
          }
          calls[mode] = r.drawCalls;
          triangles[mode] = r.trianglesRendered;
          if (mode !== "no-characters") {
            r.renderFrame();
            captures[mode] = r.canvas.toDataURL("image/png");
          }
        }
        for (let i = 0; pending.length && i < 120; i++) {
          await frame();
          poll();
        }
        if (pending.length) throw new Error("Incomplete GPU samples");
        setMode("full");
        r.renderFrame();
        const stats = (a: number[]) => {
          a.sort((a, b) => a - b);
          return { samples: a.length, p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)] };
        };
        return {
          adapter: r.gpuName,
          stats: Object.fromEntries(modes.map((m) => [m, stats(samples[m])])),
          calls,
          triangles,
          captures,
          canvas: [r.canvas.width, r.canvas.height],
          target: [r.postFx.composer.readBuffer.width, r.postFx.composer.readBuffer.height],
          unchanged: original === JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v)),
          survivors: [...s.survivors()].length,
          infected: [...s.infected()].length,
        };
      },
      tickAt(2, hour),
    );
    const { captures, ...timing } = result;
    for (const [name, png] of Object.entries(captures))
      await writeFile(info.outputPath(`${name}.png`), Buffer.from(png.split(",")[1], "base64"));
    await writeFile(info.outputPath("timing.json"), JSON.stringify(timing, null, 2));
    console.log("ENVIRONMENT COST", JSON.stringify(timing));
    for (const row of Object.values(result.stats)) expect(row.samples).toBe(120);
    expect(result.calls.full).toBe(result.calls["no-environment"]);
    expect(result.calls["no-effects"]!).toBeLessThan(result.calls.full!);
    expect(result.calls["no-characters"]!).toBeLessThan(result.calls.full!);
    expect(result.canvas).toEqual([1920, 1080]);
    expect(result.target).toEqual(result.canvas);
    expect(result.unchanged).toBe(true);
    expect(result.survivors).toBe(40);
    expect(result.infected).toBe(256);
    expect(errors).toEqual([]);
  });
}
