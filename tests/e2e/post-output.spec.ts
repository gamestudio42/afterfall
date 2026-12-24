import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

test("fused output preserves day, night and weather grading", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 640, height: 480 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/?characters=reference&quality=high&post=off");
  const reloads: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) reloads.push(frame.url());
  });
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => (window as any).__afterfall.renderer.unitParts.length);
  const results = await page.evaluate(
    async ({ source, day, night }) => {
      const g = (window as any).__afterfall,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      r.renderer.setPixelRatio(1);
      r.resize(640, 480);
      r.setPost("on");
      const optimized = r.postFx;
      const { PostFx: Reference } = await import(source);
      const reference = new Reference(r.renderer, r.scene, r.rts.camera, true, 4);
      reference.setSize(640, 480, 1);
      const result = [];
      const capture = (fx: any) => {
        r.renderer.info.reset();
        r.renderer.shadowMap.needsUpdate = true;
        fx.render();
        const pixels = new Uint8Array(640 * 480 * 4);
        const gl = r.renderer.getContext();
        gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return { pixels, png: r.canvas.toDataURL("image/png"), calls: r.renderer.info.render.calls };
      };
      for (const [name, tick, dim] of [
        ["day", day, 0],
        ["night", night, 0],
        ["overcast", day, 1],
      ] as const) {
        g.sim.state.tick = tick;
        r.render(0);
        const daylight = name === "night" ? 0 : 1;
        reference.setMood(daylight, dim);
        optimized.setMood(daylight, dim);
        // Both pipelines draw the same frozen scene, camera, lights and animation pose.
        const old = capture(reference),
          current = capture(optimized);
        let sum = 0,
          max = 0,
          changed = 0;
        for (let i = 0; i < old.pixels.length; i++) {
          if (i % 4 === 3) continue;
          const difference = Math.abs(old.pixels[i] - current.pixels[i]);
          sum += difference;
          max = Math.max(max, difference);
          if (difference > 2) changed++;
        }
        result.push({
          name,
          mean: sum / (640 * 480 * 3),
          max,
          overTwo: changed / (640 * 480 * 3),
          savedCalls: old.calls - current.calls,
          old: old.png,
          current: current.png,
        });
      }
      reference.dispose();
      r.setPost("off");
      r.render(0);
      r.setPost("on");
      r.render(0);
      return result;
    },
    { source: `/@fs/${process.cwd()}/packages/renderer/tests/fixtures/post-reference.ts`, day: tickAt(2, 12), night: tickAt(2, 23) },
  );
  for (const r of results) {
    await writeFile(info.outputPath(`${r.name}-before.png`), Buffer.from(r.old.split(",")[1], "base64"));
    await writeFile(info.outputPath(`${r.name}-after.png`), Buffer.from(r.current.split(",")[1], "base64"));
    const { old: _old, current: _current, ...metrics } = r;
    console.log("OUTPUT", metrics);
    expect(r.savedCalls).toBe(1);
    // Removing a half-float intermediate permits rounding differences, not a new grade.
    expect(r.mean).toBeLessThan(0.5);
    expect(r.overTwo).toBeLessThan(0.005);
  }
  await writeFile(
    info.outputPath("visual.json"),
    JSON.stringify(
      results.map(({ old: _old, current: _current, ...metrics }) => metrics),
      null,
      2,
    ),
  );
  expect(errors).toEqual([]);
  // Loading the independent comparator must not trigger Vite dependency
  // re-optimization and reload this game or another concurrent test session.
  expect(reloads).toEqual([]);
});
