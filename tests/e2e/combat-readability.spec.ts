import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";

// A frozen volley isolates local effect exposure from animation and simulation.
test("night volleys retain feedback without washing out the firing line", async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 960, height: 640 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?quality=high&post=on");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.vfx.muzzleReady && r.groundMats.ground.map;
  });
  const measured = await page.evaluate(() => {
    const g = (window as any).__afterfall,
      r = g.renderer,
      s = g.sim,
      v = r.vfx;
    cancelAnimationFrame(g.raf);
    g.setSpeed(0);
    const p = s.city.parks[0].rect,
      x = p.x + p.w / 2,
      y = p.y + p.h / 2;
    s.state.tick = 9000;
    r.rts.jumpTo(x, y);
    r.rts.distance = r.rts.goalDistance = 52;
    r.setWeather("clear", true);
    r.render(0);
    for (let i = 0; i < 20; i++) {
      const sx = x - 5 + (i % 4) * 1.4,
        sy = y - 6 + Math.floor(i / 4) * 2.4;
      s.emitFx("shot", sx, sy, sx + 8, sy);
      s.emitFx("hit", sx + 8, sy);
      s.emitFx("noise", sx, sy, sx, sy, 45);
    }
    r.render(0.03);
    const snapshot = () =>
      JSON.stringify({ state: s.state, grid: Array.from(s.grid.kind) }, (_, value) => (value instanceof Map ? [...value] : value));
    const before = snapshot();
    const measure = () => {
      r.renderFrame();
      const gl = r.renderer.getContext(),
        w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0,
        bright = 0,
        n = 0;
      for (let yy = Math.floor(h * 0.2); yy < h * 0.8; yy++)
        for (let xx = Math.floor(w * 0.2); xx < w * 0.8; xx++) {
          const i = (yy * w + xx) * 4,
            l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          sum += l;
          if (l > 0.9) bright++;
          n++;
        }
      return { mean: sum / n, nearWhite: bright / n, calls: r.drawCalls, particles: v.active, png: r.canvas.toDataURL("image/png") };
    };
    const current = measure();
    // Restore the former full gain locally, leaving the global night grade fixed.
    v.setDaylight?.(1);
    v.update(0, r.rts.camera);
    const legacy = measure();
    v.setDaylight?.(0);
    v.update(0, r.rts.camera);
    const visible = [v.mesh, v.noise.group, ...v.pool].filter((m) => m.visible);
    for (const m of visible) m.visible = false;
    const unlit = measure();
    for (const m of visible) m.visible = true;
    return { current, legacy, unlit, unchanged: before === snapshot(), rings: v.noise.rings.map((ring: any) => ring.radius) };
  });
  for (const [name, frame] of [
    ["current", measured.current],
    ["legacy", measured.legacy],
  ] as const)
    await writeFile(info.outputPath(`${name}.png`), Buffer.from(frame.png.split(",")[1], "base64"));
  console.log(
    "VOLLEY",
    JSON.stringify(
      Object.fromEntries(
        Object.entries(measured).map(([k, v]) => [k, typeof v === "object" && v && "png" in v ? { ...v, png: undefined } : v]),
      ),
    ),
  );
  expect(measured.current.nearWhite).toBeLessThan(measured.legacy.nearWhite * 0.5);
  expect(measured.current.mean).toBeLessThan(measured.legacy.mean - 0.02);
  expect(measured.current.mean).toBeGreaterThan(measured.unlit.mean + 0.001);
  expect(measured.current.calls).toBe(measured.legacy.calls);
  expect(measured.current.particles).toBe(measured.legacy.particles);
  expect(measured.rings.length).toBeGreaterThan(0);
  expect(measured.rings.every((radius: number) => radius === 45)).toBe(true);
  expect(measured.unchanged).toBe(true);
  expect(errors).toEqual([]);
});
