import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

test.skip(process.env.POST_PROFILE !== "1", "set POST_PROFILE=1 and PW_GPU=hardware");
test("paired GPU cost of fused output on an identical frozen city", async ({ page }, info) => {
  test.setTimeout(180_000);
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
    return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map;
  });
  const result = await page.evaluate(
    async ({ source, noon }) => {
      const g = (window as any).__afterfall,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      r.renderer.setPixelRatio(1);
      r.resize(1920, 1080);
      g.sim.state.tick = noon;
      r.rts.jumpTo(150, 150);
      r.rts.distance = r.rts.goalDistance = 92;
      r.render(0);
      const { PostFx: Reference } = await import(source);
      const legacy = new Reference(r.renderer, r.scene, r.rts.camera, true, 4);
      legacy.setSize(1920, 1080, 1);
      legacy.setMood(r.daylight);
      const variants = { legacy, fused: r.postFx };
      const gl = r.renderer.getContext() as WebGL2RenderingContext;
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error("Hardware GPU timing required");
      const data = { legacy: [] as number[], fused: [] as number[] };
      const calls = { legacy: 0, fused: 0 };
      const pending: { query: WebGLQuery; kind: keyof typeof variants }[] = [];
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const draw = (kind: keyof typeof variants) => {
        r.renderer.info.reset();
        r.renderer.shadowMap.needsUpdate = true;
        variants[kind].render();
        calls[kind] = r.renderer.info.render.calls;
      };
      const poll = () => {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU timing");
        while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
          const p = pending.shift()!;
          data[p.kind].push(gl.getQueryParameter(p.query, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(p.query);
        }
      };
      for (let i = 0; i < 30; i++)
        for (const kind of ["legacy", "fused"] as const) {
          await frame();
          draw(kind);
        }
      // ABBA reduces order bias; geometry, lighting, exposure and animation stay frozen.
      for (const kind of ["legacy", "fused", "fused", "legacy"] as const) {
        for (let i = 0; i < 90; i++) {
          await frame();
          const query = gl.createQuery()!;
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          draw(kind);
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          pending.push({ query, kind });
          poll();
        }
      }
      for (let i = 0; pending.length && i < 120; i++) {
        await frame();
        poll();
      }
      if (pending.length) throw new Error("Incomplete GPU samples");
      const stats = (values: number[]) => {
        values.sort((a, b) => a - b);
        return { samples: values.length, p50: values[Math.floor(values.length * 0.5)], p95: values[Math.floor(values.length * 0.95)] };
      };
      const output = {
        adapter: r.gpuName,
        legacy: stats(data.legacy),
        fused: stats(data.fused),
        calls,
        canvas: [r.canvas.width, r.canvas.height],
        scene: [r.postFx.composer.readBuffer.width, r.postFx.composer.readBuffer.height],
        quality: r.quality,
        post: r.postEnabled,
      };
      legacy.dispose();
      return output;
    },
    { source: `/@fs/${process.cwd()}/packages/renderer/tests/fixtures/post-reference.ts`, noon: tickAt(2, 12) },
  );
  await writeFile(info.outputPath("timing.json"), JSON.stringify(result, null, 2));
  console.log("PAIRED OUTPUT", result);
  expect(result.legacy.samples).toBe(180);
  expect(result.fused.samples).toBe(180);
  expect(result.calls.legacy - result.calls.fused).toBe(1);
  expect(result.canvas).toEqual([1920, 1080]);
  expect(result.scene).toEqual(result.canvas);
  expect(result.quality).toBe("high");
  expect(result.post).toBe(true);
  expect(errors).toEqual([]);
});
