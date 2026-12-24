import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { tickAt } from "../../packages/shared/src/time";

const snapshot = process.env.ENDURANCE_MAP;
const minutes = Number(process.env.ENDURANCE_MINUTES ?? 12);
test.skip(!snapshot, "set ENDURANCE_MAP to an imported CityMap snapshot; hardware only");
test("sustained automatic quality on an imported city with a mixed crowd", async ({ page }, info) => {
  test.setTimeout((minutes * 60 + 180) * 1000);
  if (!Number.isInteger(minutes) || minutes < 1) throw new Error("ENDURANCE_MINUTES must be a positive integer");
  const data = await readFile(snapshot!);
  const map = JSON.parse((snapshot!.endsWith(".gz") ? gunzipSync(data) : data).toString("utf8"));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    if (m.text().startsWith("ENDURANCE")) console.log(m.text());
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?characters=reference&quality=auto&post=auto");
  await page.getByTestId("new-game").click();
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate((map) => {
    const g = (window as any).__afterfall;
    cancelAnimationFrame(g.raf);
    g.setSpeed(0);
    g.newGame(map.seed, map);
  }, map);
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map && r.vegetation?.group.visible;
  });
  const result = await page.evaluate(
    async ({ minutes, tick }) => {
      const w = window as any,
        g = w.__afterfall,
        s = g.sim,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.ignoreMouse = true;
      g.keys.clear();
      const sites = [...s.city.intersections].sort(
        (a: any, b: any) =>
          Math.hypot(a.x - s.city.width / 2, a.y - s.city.height / 2) - Math.hypot(b.x - s.city.width / 2, b.y - s.city.height / 2),
      );
      let at: any,
        spots: { x: number; y: number }[] = [];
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
      if (!at) throw new Error("No walkable crowd fixture on this map");
      const hq = [...s.city.buildings].sort(
        (a: any, b: any) => Math.hypot(a.entrance.x - at.x, a.entrance.y - at.y) - Math.hypot(b.entrance.x - at.x, b.entrance.y - at.y),
      )[0];
      g.command({ type: "setBase", building: hq.index });
      s.update(0, 0);
      s.state.entities.clear();
      s.state.tick = tick;
      // A render endurance fixture, not a campaign or balance playtest.
      s.state.buildings[hq.index].hp = 1e9;
      spots.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
      for (let i = 0; i < 296; i++) {
        const p = spots[i],
          e =
            i < 40
              ? s.spawnSurvivor(p.x, p.y, { weapon: "crowbar" })
              : s.spawnInfected(["walker", "runner", "brute"][(i - 40) % 3], p.x, p.y, 0);
        e.health.hp = e.health.max = 1e9;
      }
      r.rts.jumpTo(at.x, at.y);
      r.rts.distance = r.rts.goalDistance = 92;
      r.rts.pitch = r.rts.goalPitch = 0.92;
      r.rts.yaw = r.rts.goalYaw = 0.4;
      g.setSpeed(1);
      const gl = r.renderer.getContext() as WebGL2RenderingContext;
      if (/SwiftShader|llvmpipe|software/i.test(r.gpuName)) throw new Error(`Hardware required: ${r.gpuName}`);
      // Do not poll GPU queries during adaptive timing: driver synchronization can
      // create artificial stalls and change the governor's decisions.
      type Bucket = { frame: number[]; cpu: number[]; state?: any };
      const bucket = (): Bucket => ({ frame: [], cpu: [] }),
        windows: Bucket[] = [];
      let current = bucket(),
        frames = 0,
        decisions = 0;
      const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      const start = performance.now();
      let previous = performance.now(),
        next = start + 60000;
      const record = () => {
        if (!current.frame.length) return;
        if (gl.isContextLost()) throw new Error("WebGL context lost");
        current.state = {
          elapsedSeconds: (performance.now() - start) / 1000,
          tick: s.state.tick,
          canvas: [r.canvas.width, r.canvas.height],
          quality: r.quality,
          post: r.postEnabled,
          memory: { ...r.renderer.info.memory },
          survivors: [...s.survivors()].length,
          infected: [...s.infected()].length,
          camera: [r.rts.target.x, r.rts.target.z],
          outcome: s.state.outcome ?? null,
        };
        windows.push(current);
        console.log("ENDURANCE " + JSON.stringify(current.state));
        current = bucket();
      };
      while (performance.now() - start < minutes * 60000) {
        await frame();
        const now = performance.now();
        current.frame.push(now - previous);
        previous = now;
        if (s.state.pendingEvent) {
          g.command({ type: "resolveEvent", choice: 0 });
          decisions++;
        }
        if (w.__afterfallUi.getState().showDawn) w.__afterfallUi.getState().set({ showDawn: false, speed: 1 });
        const began = performance.now();
        g.frame();
        current.cpu.push(performance.now() - began);
        frames++;
        if (now >= next) {
          record();
          next += 60000;
        }
      }
      record();
      const stats = (a: number[]) => {
        a.sort((a, b) => a - b);
        return {
          samples: a.length,
          mean: a.reduce((sum, value) => sum + value, 0) / a.length,
          p50: a[Math.floor(a.length * 0.5)],
          p95: a[Math.floor(a.length * 0.95)],
        };
      };
      g.setSpeed(0);
      r.renderFrame();
      return {
        adapter: r.gpuName,
        map: s.city.source,
        buildings: s.city.buildings.length,
        frames,
        decisions,
        ticks: s.state.tick - tick,
        expectedCamera: [at.x, at.y],
        windows: windows.map((b) => ({ ...b.state, frameMs: stats(b.frame), cpuMs: stats(b.cpu) })),
        png: r.canvas.toDataURL("image/png"),
      };
    },
    { minutes, tick: tickAt(2, 19) },
  );
  const { png, ...timings } = result;
  await writeFile(info.outputPath("endurance.json"), JSON.stringify(timings, null, 2));
  await writeFile(info.outputPath("end.png"), Buffer.from(png.split(",")[1], "base64"));
  expect(result.windows.length).toBeGreaterThanOrEqual(minutes);
  expect(result.ticks).toBeGreaterThan(minutes * 100);
  const first = result.windows[0];
  for (const window of result.windows) {
    expect(window.camera).toEqual(result.expectedCamera);
    expect(window.frameMs.samples).toBeGreaterThan(8);
    expect(window.memory.textures).toBeLessThanOrEqual(first.memory.textures + 12);
    expect(window.memory.geometries).toBeLessThanOrEqual(first.memory.geometries + 100);
  }
  expect(errors).toEqual([]);
});
