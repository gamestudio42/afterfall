import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { tickAt } from "../../packages/shared/src/time";

const profile = process.env.BUILDING_PROFILE === "1";
for (const quality of profile ? ["high", "low"] : ["high"]) {
  test(`building sectors preserve surfaces, shadows and picking at ${quality} quality`, async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/?characters=reference&quality=${quality}&post=${quality === "low" ? "off" : "on"}`);
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    if (profile) {
      const map = JSON.parse(gunzipSync(await readFile("tests/fixtures/imported-city/london-soho.json.gz")).toString());
      await page.evaluate((map) => {
        const g = (window as any).__afterfall;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        g.newGame(map.seed, map);
      }, map);
    }
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return (
        r.unitParts.length &&
        r.infectedParts.length &&
        r.groundMats.ground.map &&
        r.buildings.materials.residential.emissiveMap &&
        r.vegetation?.group.visible
      );
    });
    const result = await page.evaluate(
      async ({ profile, quality, noon, night, diagnostic }) => {
        const g = (window as any).__afterfall,
          s = g.sim,
          r = g.renderer;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        g.ignoreMouse = true;
        g.keys.clear();
        if (!profile) {
          // Force the sector path on the smaller software-CI fixture. Production
          // retains the original submission path for fewer than 512 buildings.
          const old = r.buildings;
          r.buildings = new old.constructor(s.city.buildings, s.city.terrain, r.biomeProfile, 80);
          r.scene.remove(old.mesh);
          old.dispose();
          r.scene.add(r.buildings.mesh);
          r.applyArt(r.art);
          r.refreshBuildingColors();
        }
        const batches = [r.buildings, r.decorBuildings].filter((b) => b?.mesh.children.length);
        if (!batches.length) throw new Error("Missing spatial building batches");
        const sites = [...s.city.intersections].sort(
          (a: any, b: any) =>
            Math.hypot(a.x - s.city.width / 2, a.y - s.city.height / 2) - Math.hypot(b.x - s.city.width / 2, b.y - s.city.height / 2),
        );
        let at = sites[0];
        if (profile) {
          let spots: { x: number; y: number }[] = [];
          for (const site of sites) {
            const candidates = [];
            for (let y = -32; y <= 32; y += 1.5)
              for (let x = -32; x <= 32; x += 1.5)
                if (s.grid.walkable(site.x + x, site.y + y, site.x + x, site.y + y, "survivor", 0))
                  candidates.push({ x: site.x + x, y: site.y + y });
            if (candidates.length >= 296) {
              at = site;
              spots = candidates;
              break;
            }
          }
          if (spots.length < 296) throw new Error("Missing walkable crowd fixture");
          spots.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
          s.state.entities.clear();
          for (let i = 0; i < 296; i++) {
            const p = spots[i];
            if (i < 40) s.spawnSurvivor(p.x, p.y);
            else s.spawnInfected(["walker", "runner", "brute"][(i - 40) % 3], p.x, p.y, 0);
          }
        }
        const occupied = [...s.city.buildings].sort(
          (a: any, b: any) => Math.hypot(a.entrance.x - at.x, a.entrance.y - at.y) - Math.hypot(b.entrance.x - at.x, b.entrance.y - at.y),
        )[0];
        s.state.buildings[occupied.index].fn = "shelter";
        r.refreshBuildingColors(); // Exercise repainting after sector creation.
        r.renderer.setPixelRatio(quality === "low" ? 0.6 : 1);
        r.resize(1920, 1080);
        r.setWeather("clear", true);
        const gl = r.renderer.getContext() as WebGL2RenderingContext;
        const raycasts = new Map(batches.flatMap((b) => b.mesh.children.map((child: any) => [child, child.raycast])));
        const mode = (sector: boolean) => {
          for (const b of batches) {
            b.mesh.geometry.setDrawRange(0, sector ? 0 : Infinity);
            for (const child of b.mesh.children) {
              child.visible = sector;
              // Raycaster ignores visibility. The baseline must really pick
              // against the original mesh, not its hidden indexed children.
              child.raycast = sector ? raycasts.get(child) : () => {};
            }
          }
        };
        const capture = () => {
          r.renderFrame();
          const pixels = new Uint8Array(r.canvas.width * r.canvas.height * 4);
          gl.readPixels(0, 0, r.canvas.width, r.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return pixels;
        };
        const picks = () => [-0.4, 0, 0.4].flatMap((y) => [-0.5, 0, 0.5].map((x) => r.pickBuilding(x, y)));
        const rows = [],
          captures: Record<string, string> = {};
        for (const [name, tick, yaw, distance, offset] of [
          ["day", noon, 0.4, 92, 0],
          ["night", night, 0.4, 92, 0],
          ["edge", noon, 1.7, 180, 100],
        ] as const) {
          s.state.tick = tick;
          r.rts.jumpTo(at.x + offset, at.y);
          r.rts.distance = r.rts.goalDistance = distance;
          r.rts.pitch = r.rts.goalPitch = 0.92;
          r.rts.yaw = r.rts.goalYaw = yaw;
          r.render(0);
          const state = JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v));
          mode(false);
          const before = capture(),
            oldPicks = picks(),
            oldCalls = r.drawCalls,
            oldTriangles = r.trianglesRendered;
          if (profile) captures[`${name}-before`] = r.canvas.toDataURL("image/png");
          mode(true);
          const after = capture(),
            newPicks = picks();
          if (profile) captures[`${name}-after`] = r.canvas.toDataURL("image/png");
          let changed = 0,
            peak = 0,
            sum = 0;
          for (let i = 0; i < before.length; i += 4) {
            const d = Math.max(
              Math.abs(before[i] - after[i]),
              Math.abs(before[i + 1] - after[i + 1]),
              Math.abs(before[i + 2] - after[i + 2]),
            );
            if (d > 2) changed++;
            peak = Math.max(peak, d);
            sum += d;
          }
          let diagnosis: any = null;
          if (diagnostic && changed) {
            const difference = (a: Uint8Array, b: Uint8Array) => {
              let changed = 0;
              for (let i = 0; i < a.length; i += 4)
                if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 2) changed++;
              return changed;
            };
            for (const b of batches) for (const child of b.mesh.children) child.frustumCulled = false;
            const uncull = capture();
            for (const b of batches) for (const child of b.mesh.children) child.frustumCulled = true;
            const rebuild = () =>
              r.scene.traverse((o: any) => {
                for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.needsUpdate = true;
              });
            r.renderer.shadowMap.enabled = false;
            rebuild();
            mode(false);
            const unshadowedBefore = capture();
            mode(true);
            const unshadowedAfter = capture();
            r.renderer.shadowMap.enabled = true;
            rebuild();
            capture();
            const single: any[] = [];
            for (const b of batches) {
              for (const child of b.mesh.children) child.visible = false;
              const source = b.mesh.geometry,
                geo = new source.constructor();
              for (const [name, attribute] of Object.entries(source.attributes)) geo.setAttribute(name, attribute);
              geo.setIndex(
                new b.mesh.children[0].geometry.index.constructor(
                  Uint32Array.from({ length: source.getAttribute("position").count }, (_, i) => i),
                  1,
                ),
              );
              geo.groups = source.groups.map((g: any) => ({ ...g }));
              geo.boundingSphere = source.boundingSphere.clone();
              const mesh = new b.mesh.constructor(geo, b.mesh.material);
              mesh.castShadow = mesh.receiveShadow = true;
              b.mesh.add(mesh);
              single.push({ b, mesh });
            }
            const ordered = capture();
            for (const { b, mesh } of single) {
              b.mesh.remove(mesh);
              mesh.geometry.dispose();
              for (const child of b.mesh.children) child.visible = true;
            }
            capture();
            diagnosis = {
              unculledDifference: difference(before, uncull),
              unshadowedDifference: difference(unshadowedBefore, unshadowedAfter),
              singleIndexedDifference: difference(before, ordered),
            };
          }
          rows.push({
            diagnosis,
            name,
            changed,
            peak,
            meanByteDifference: sum / (before.length / 4),
            samePicks: JSON.stringify(oldPicks) === JSON.stringify(newPicks),
            picks: newPicks,
            oldCalls,
            calls: r.drawCalls,
            oldTriangles,
            triangles: r.trianglesRendered,
            unchanged: state === JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v)),
          });
        }
        let timing: any = null;
        if (profile && !diagnostic) {
          s.state.tick = noon;
          r.rts.jumpTo(at.x, at.y);
          r.rts.distance = r.rts.goalDistance = 92;
          r.rts.yaw = r.rts.goalYaw = 0.4;
          r.render(0);
          const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
          if (!ext || /SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error("Hardware GPU timing required");
          const gpu: Record<string, number[]> = { before: [], after: [] },
            cpu: Record<string, number[]> = { before: [], after: [] };
          const pending: { q: WebGLQuery; name: string }[] = [];
          const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const poll = () => {
            if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error("Disjoint GPU timing");
            while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
              const p = pending.shift()!;
              gpu[p.name].push(gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6);
              gl.deleteQuery(p.q);
            }
          };
          for (const name of ["before", "after", "after", "before"]) {
            mode(name === "after");
            for (let i = 0; i < 30; i++) {
              await frame();
              r.renderFrame();
            }
            for (let i = 0; i < 60; i++) {
              await frame();
              const q = gl.createQuery()!;
              gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
              const start = performance.now();
              r.renderFrame();
              cpu[name].push(performance.now() - start);
              gl.endQuery(ext.TIME_ELAPSED_EXT);
              pending.push({ q, name });
              poll();
            }
          }
          for (let i = 0; pending.length && i < 120; i++) {
            await frame();
            poll();
          }
          if (pending.length) throw new Error("Incomplete GPU samples");
          const stats = (a: number[]) => {
            a.sort((a, b) => a - b);
            return { samples: a.length, p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)] };
          };
          timing = {
            gpu: { before: stats(gpu.before), after: stats(gpu.after) },
            cpu: { before: stats(cpu.before), after: stats(cpu.after) },
          };
        }
        mode(true);
        r.renderFrame();
        return {
          adapter: r.gpuName,
          quality,
          canvas: [r.canvas.width, r.canvas.height],
          buildings: s.city.buildings.length,
          sectors: batches.reduce((n, b) => n + b.mesh.children.length, 0),
          indexBytes: batches.reduce(
            (n, b) => n + b.mesh.children.reduce((sum: number, c: any) => sum + c.geometry.index.array.byteLength, 0),
            0,
          ),
          rows,
          timing,
          captures,
        };
      },
      { profile, quality, noon: tickAt(2, 12), night: tickAt(2, 23), diagnostic: process.env.BUILDING_DIAGNOSTIC === "1" },
    );
    const { captures, ...report } = result;
    await writeFile(info.outputPath("sectors.json"), JSON.stringify(report, null, 2));
    for (const [name, png] of Object.entries(captures))
      await writeFile(info.outputPath(`${name}.png`), Buffer.from(png.split(",")[1], "base64"));
    console.log("BUILDING SECTORS", JSON.stringify(report));
    for (const row of result.rows) {
      if (profile && row.name === "edge") {
        // The imported map has isolated draw-order differences at surface
        // edges. Culling-off/shadows-off controls retain them; a single indexed
        // batch removes them. Keep this tolerance below 0.01% of the frame.
        expect(row.changed / (result.canvas[0] * result.canvas[1])).toBeLessThan(0.0001);
        expect(row.meanByteDifference).toBeLessThan(0.005);
      } else expect(row.changed).toBe(0);
      expect(row.samePicks).toBe(true);
      expect(row.unchanged).toBe(true);
      expect(row.triangles).toBeLessThanOrEqual(row.oldTriangles);
    }
    expect(result.rows.some((row) => row.triangles < row.oldTriangles)).toBe(true);
    expect(result.rows.some((row) => row.picks.some((id: number) => id >= 0))).toBe(true);
    if (result.timing) {
      expect(result.timing.gpu.before.samples).toBe(120);
      expect(result.timing.gpu.after.samples).toBe(120);
    }
    expect(errors).toEqual([]);
  });
}
