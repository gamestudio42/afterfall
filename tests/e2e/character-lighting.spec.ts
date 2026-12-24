import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

for (const cast of ["current", "reference"]) {
  for (const biome of ["temperate", "snow"]) {
    test(`${cast} characters retain nighttime detail in ${biome} without relighting the city`, async ({ page }, info) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 960, height: 640 });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
      });
      await page.goto(`/?characters=${cast}&quality=high&post=on`);
      await page.getByTestId("new-game").click();
      await page.getByTestId("seed").fill("4242");
      await page.getByTestId("biome").selectOption(biome);
      await page.getByTestId("start").click();
      await expect(page.getByTestId("help")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => {
        const r = (window as any).__afterfall.renderer;
        return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map;
      });
      const result = await page.evaluate(
        ({ day, night, biome }) => {
          const g = (window as any).__afterfall,
            s = g.sim,
            r = g.renderer;
          cancelAnimationFrame(g.raf);
          g.setSpeed(0);
          g.ignoreMouse = true;
          g.keys.clear();
          const park = s.city.parks[0].rect,
            x = park.x + park.w / 2,
            y = park.y + park.h / 2;
          s.state.entities.clear();
          for (let i = 0; i < 12; i++) {
            s.spawnSurvivor(x - 6 + (i % 3) * 2, y - 6 + Math.floor(i / 3) * 3);
            s.spawnInfected(["walker", "runner", "brute"][i % 3], x + 2 + (i % 3) * 2, y - 6 + Math.floor(i / 3) * 3, 0);
          }
          r.rts.jumpTo(x, y);
          r.rts.distance = r.rts.goalDistance = 45;
          r.rts.pitch = r.rts.goalPitch = 0.92;
          r.rts.yaw = r.rts.goalYaw = 0.4;
          r.renderer.setPixelRatio(1);
          r.setWeather(biome === "snow" ? "snow" : "clear", true);
          const parts = [...r.unitParts, ...r.infectedParts];
          const snapshots: { name: string; png: string }[] = [];
          const capture = () => {
            r.renderFrame();
            const gl = r.renderer.getContext(),
              pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
            gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            return pixels;
          };
          const compare = (a: Uint8Array, b: Uint8Array) => {
            let changed = 0,
              gain = 0,
              peak = 0;
            for (let i = 0; i < a.length; i += 4) {
              if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) < 3) continue;
              const luminance = (p: Uint8Array) => (p[i] * 0.2126 + p[i + 1] * 0.7152 + p[i + 2] * 0.0722) / 255;
              gain += luminance(a) - luminance(b);
              peak = Math.max(peak, luminance(a));
              changed++;
            }
            return { changed, gain: gain / Math.max(1, changed), peak };
          };
          const rows = [];
          for (const [name, tick] of [
            ["day", day],
            ["night", night],
          ] as const) {
            s.state.tick = tick;
            r.render(0);
            const before = JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v));
            const current = capture(),
              calls = r.drawCalls,
              triangles = r.trianglesRendered;
            snapshots.push({ name: `${name}-after`, png: r.canvas.toDataURL("image/png") });
            r.unitBatch.setDaylight?.(1);
            r.infectedBatch.setDaylight?.(1);
            const original = capture();
            snapshots.push({ name: `${name}-before`, png: r.canvas.toDataURL("image/png") });
            const visible = parts.filter((p: any) => p.visible);
            for (const p of visible) p.visible = false;
            const environment = capture();
            r.unitBatch.setDaylight?.(name === "day" ? 1 : 0);
            r.infectedBatch.setDaylight?.(name === "day" ? 1 : 0);
            const isolated = capture();
            for (const p of visible) p.visible = true;
            capture();
            rows.push({
              name,
              ...compare(current, original),
              environmentChanged: compare(environment, isolated).changed,
              sameBudget: calls === r.drawCalls && triangles === r.trianglesRendered,
              shadows: parts.every((p: any) => p.castShadow && p.receiveShadow),
              unchanged: before === JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v)),
            });
          }
          return { rows, snapshots, adapter: r.gpuName };
        },
        { day: tickAt(2, 12), night: tickAt(2, 23), biome },
      );
      for (const shot of result.snapshots)
        await writeFile(info.outputPath(`${shot.name}.png`), Buffer.from(shot.png.split(",")[1], "base64"));
      await writeFile(info.outputPath("lighting.json"), JSON.stringify({ adapter: result.adapter, rows: result.rows }, null, 2));
      console.log("CHARACTER LIGHTING", cast, biome, JSON.stringify(result.rows));
      for (const row of result.rows) {
        expect(row.environmentChanged).toBe(0);
        expect(row.sameBudget && row.shadows && row.unchanged).toBe(true);
        if (row.name === "day") expect(row.changed).toBe(0);
        else {
          expect(row.changed).toBeGreaterThan(200);
          expect(row.gain).toBeGreaterThan(0.01);
          expect(row.gain).toBeLessThan(0.2);
          expect(row.peak).toBeLessThan(0.9);
        }
      }
      expect(errors).toEqual([]);
    });
  }
}
