import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { tickAt } from "../../packages/shared/src/time";

test.skip(process.env.FACADE_INSPECTION !== "1", "set FACADE_INSPECTION=1 for close/tactical facade captures");
test("inspect all facade families at the closest allowed zoom and tactical distance", async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/?quality=high&post=on");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return (
      ["residential", "office", "industrial", "storefront"].every(
        (name) => r.buildings.materials[name].map && r.buildings.materials[name].emissiveMap,
      ) && r.vegetation?.group.visible
    );
  });
  const baselineDir = process.env.FACADE_BASELINE_DIR;
  if (baselineDir) {
    const sources: Record<string, string> = {};
    for (const style of ["residential", "office", "industrial", "storefront"])
      for (const suffix of ["", "_lit"]) {
        const name = `facade_${style}${suffix}`;
        sources[name] = `data:image/jpeg;base64,${(await readFile(path.join(baselineDir, `${name}.jpg`))).toString("base64")}`;
      }
    await page.evaluate(async (sources) => {
      const r = (window as any).__afterfall.renderer;
      const moduleUrl = performance.getEntriesByType("resource").find((e) => /\/three\.js\?/.test(e.name))?.name;
      if (!moduleUrl) throw new Error("Missing Three.js resource");
      const T = await import(moduleUrl);
      r.facadeBaseline = { ...r.art };
      for (const [name, data] of Object.entries(sources)) {
        const texture = await new T.TextureLoader().loadAsync(data);
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.colorSpace = T.SRGBColorSpace;
        texture.anisotropy = 4;
        r.facadeBaseline[name] = texture;
      }
    }, sources);
  }
  const rows = [];
  for (const hour of [12, 23]) {
    for (const [style, type] of [
      ["residential", "apartment"],
      ["office", "office"],
      ["industrial", "warehouse"],
      ["storefront", "shop"],
    ]) {
      for (const distance of [22, 100]) {
        const result = await page.evaluate(
          ({ style, type, distance, tick }) => {
            const g = (window as any).__afterfall,
              r = g.renderer;
            cancelAnimationFrame(g.raf);
            g.setSpeed(0);
            g.ignoreMouse = true;
            g.keys.clear();
            // One-storey shops use their upper facade material throughout. Pick a
            // two-storey shop so the storefront band is actually in the frame;
            // industrial glazing occupies alternating rows of the shifted module.
            const minHeight = style === "storefront" ? 6.4 : 0;
            const trees = r.vegetation.species.flatMap((s: any) => s.list).filter((p: any) => p.species !== "bush");
            const clearView = (b: any) => {
              if (style !== "industrial") return true;
              const yaw = Math.atan2(b.facing.x, b.facing.y) + 0.25;
              return trees.every((p: any) => {
                const dx = p.x - b.entrance.x,
                  dz = p.z - b.entrance.y;
                const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
                const across = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
                return along < -3 || along > 26 || across > 5 + p.scale * 2;
              });
            };
            const b = g.sim.city.buildings
              .filter((b: any) => b.type === type && b.height >= minHeight && (style !== "industrial" || b.index % 2 === 1) && clearView(b))
              .sort((a: any, b: any) => a.height - b.height)[0];
            if (!b) throw new Error(`Missing ${type} fixture`);
            g.sim.state.buildings[b.index].fn = "shelter";
            r.refreshBuildingColors();
            g.sim.state.tick = tick;
            r.renderer.setPixelRatio(1);
            r.resize(1920, 1080);
            r.rts.jumpTo(b.entrance.x, b.entrance.y);
            r.rts.distance = r.rts.goalDistance = distance;
            r.rts.yaw = r.rts.goalYaw = Math.atan2(b.facing.x, b.facing.y) + 0.25;
            r.rts.pitch = r.rts.goalPitch = 0.4;
            r.setWeather("clear", true);
            r.render(0);
            r.renderFrame();
            const mat = r.buildings.materials[style];
            return {
              png: r.canvas.toDataURL("image/png"),
              adapter: r.gpuName,
              building: { index: b.index, height: b.height, type: b.type },
              calls: r.drawCalls,
              triangles: r.trianglesRendered,
              texture: [mat.map.image.width, mat.map.image.height],
              mask: [mat.emissiveMap.image.width, mat.emissiveMap.image.height],
              canvas: [r.canvas.width, r.canvas.height],
              distance: r.rts.distance,
            };
          },
          { style, type, distance, tick: tickAt(2, hour) },
        );
        const { png, ...row } = result;
        if (baselineDir) {
          const comparison = await page.evaluate(() => {
            const r = (window as any).__afterfall.renderer;
            const capture = () => {
              r.renderFrame();
              const gl = r.renderer.getContext(),
                pixels = new Uint8Array(r.canvas.width * r.canvas.height * 4);
              gl.readPixels(0, 0, r.canvas.width, r.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
              return pixels;
            };
            const current = capture(),
              calls = r.drawCalls,
              triangles = r.trianglesRendered;
            r.applyArt(r.facadeBaseline);
            const old = capture(),
              before = r.canvas.toDataURL("image/png");
            let error = 0;
            for (let i = 0; i < old.length; i += 4) error += Math.max(...[0, 1, 2].map((c) => Math.abs(old[i + c] - current[i + c])));
            const sameBudget = calls === r.drawCalls && triangles === r.trianglesRendered;
            r.applyArt(r.art);
            r.renderFrame();
            return { before, sameBudget, meanByteDifference: error / (old.length / 4) };
          });
          await writeFile(
            info.outputPath(`${style}-${hour}-${distance}-before.png`),
            Buffer.from(comparison.before.split(",")[1], "base64"),
          );
          expect(comparison.sameBudget).toBe(true);
          expect(comparison.meanByteDifference).toBeLessThan(10);
          rows.push({
            style,
            hour,
            distance,
            comparison: { sameBudget: comparison.sameBudget, meanByteDifference: comparison.meanByteDifference },
          });
        }
        await writeFile(info.outputPath(`${style}-${hour}-${distance}.png`), Buffer.from(png.split(",")[1], "base64"));
        rows.push({ style, hour, ...row });
        expect(result.canvas).toEqual([1920, 1080]);
        expect(result.distance).toBe(distance);
        expect(result.texture).toEqual([1024, style === "storefront" ? 256 : 1024]);
        expect(result.mask).toEqual(result.texture);
      }
    }
  }
  if (process.env.FACADE_PROFILE === "1") {
    if (!baselineDir) throw new Error("FACADE_BASELINE_DIR is required for paired timings");
    const timing = await page.evaluate(async () => {
      const r = (window as any).__afterfall.renderer,
        gl = r.renderer.getContext() as WebGL2RenderingContext,
        ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error("Hardware GPU timing required");
      const samples: Record<string, number[]> = { before: [], after: [] },
        pending: { q: WebGLQuery; mode: string }[] = [];
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const poll = () => {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU timing");
        while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
          const p = pending.shift()!;
          samples[p.mode].push(gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(p.q);
        }
      };
      for (const mode of ["before", "after", "after", "before"]) {
        r.applyArt(mode === "before" ? r.facadeBaseline : r.art);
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
      }
      for (let i = 0; pending.length && i < 120; i++) {
        await frame();
        poll();
      }
      if (pending.length) throw new Error("Incomplete GPU samples");
      r.applyArt(r.art);
      const stats = (a: number[]) => {
        a.sort((a, b) => a - b);
        return { samples: a.length, p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)] };
      };
      return { adapter: r.gpuName, before: stats(samples.before), after: stats(samples.after), canvas: [r.canvas.width, r.canvas.height] };
    });
    expect(timing.before.samples).toBe(120);
    expect(timing.after.samples).toBe(120);
    await writeFile(info.outputPath("timing.json"), JSON.stringify(timing, null, 2));
    console.log("FACADE COST", JSON.stringify(timing));
  }
  await writeFile(info.outputPath("inspection.json"), JSON.stringify(rows, null, 2));
  expect(errors).toEqual([]);
});
