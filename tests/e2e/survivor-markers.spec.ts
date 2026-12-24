import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

for (const biome of ["temperate", "snow"]) {
  test(`survivor markers retain state cues without dominating the ${biome} crowd`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 960, height: 640 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/?quality=high&post=on");
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("biome").selectOption(biome);
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return r.unitParts.length && r.groundMats.ground.map;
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
        const at = s.city.parks[0].rect,
          x = at.x + at.w / 2,
          y = at.y + at.h / 2;
        s.state.entities.clear();
        for (let i = 0; i < 40; i++) {
          const e = s.spawnSurvivor(x - 5 + (i % 5) * 2.5, y - 8 + Math.floor(i / 5) * 2.5);
          e.survivor.manual = true;
        }
        const people = [...s.survivors()];
        people[1].survivor.infected = true;
        people[2].survivor.infected = true;
        people[3].survivor.mounted = 999;
        people[39].survivor.inside = 0;
        r.selection = { units: [people[0].id, people[2].id], building: -1, structure: -1 };
        r.rts.jumpTo(x, y);
        r.rts.pitch = r.rts.goalPitch = 0.92;
        r.rts.yaw = r.rts.goalYaw = 0.4;
        r.renderer.setPixelRatio(1);
        r.setWeather(biome === "snow" ? "snow" : "clear", true);
        const snapshot = () => JSON.stringify(s.state, (_, v) => (v instanceof Map ? [...v] : v));
        const frames: { name: string; png: string }[] = [];
        const rows = [];
        const fill = r.survivorMarkers,
          back = r.survivorMarkerBacks;
        const capture = () => {
          r.renderFrame();
          const gl = r.renderer.getContext(),
            pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return pixels;
        };
        const difference = (a: Uint8Array, b: Uint8Array) => {
          let sum = 0;
          for (let i = 0; i < a.length; i += 4)
            sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          return sum;
        };
        for (const post of ["on", "off"]) {
          r.setPost(post);
          for (const [hour, tick] of [
            ["day", day],
            ["night", night],
          ] as const) {
            s.state.tick = tick;
            for (const distance of [45, 100, 240]) {
              r.rts.distance = r.rts.goalDistance = distance;
              r.render(0);
              const state = snapshot();
              const matrices = [...fill.instanceMatrix.array];
              const colors = [...fill.instanceColor.array];
              const scales = people.slice(0, 4).map((e: any, i: number) => {
                const m = back.instanceMatrix.array.slice(i * 16, (i + 1) * 16);
                const world = r.rts.target.clone().set(m[12], m[13], m[14]);
                // Undo perspective distance to compare the screen-space hierarchy.
                return Math.hypot(m[0], m[1], m[2]) / r.rts.camera.position.distanceTo(world);
              });
              const gain = fill.material.color.r;
              const current = capture();
              const calls = r.drawCalls;
              const name = `${post}-${hour}-${distance}`;
              frames.push({ name, png: r.canvas.toDataURL("image/png") });
              fill.visible = back.visible = false;
              const hidden = capture();
              fill.visible = back.visible = true;
              fill.material.color.setScalar(1);
              const fullGain = capture();
              // Reproduce the former uniform 8 px diamonds at the same frozen frame.
              for (let i = 0; i < fill.count; i++) {
                const m = back.instanceMatrix.array.slice(i * 16, (i + 1) * 16);
                const world = r.rts.target.clone().set(m[12], m[13], m[14]);
                const oldScale = Math.min(
                  4,
                  Math.max(
                    0.25,
                    (16 * r.rts.camera.position.distanceTo(world) * Math.tan((r.rts.camera.fov * Math.PI) / 360)) / r.canvas.clientHeight,
                  ),
                );
                const ratio = oldScale / Math.hypot(m[0], m[1], m[2]);
                for (const mesh of [fill, back]) {
                  for (let c = 0; c < 12; c++) if (c % 4 !== 3) mesh.instanceMatrix.array[i * 16 + c] *= ratio;
                  mesh.instanceMatrix.needsUpdate = true;
                }
              }
              fill.material.color.setScalar(1);
              const legacy = capture();
              if (post === "on" && hour === "night" && distance === 100)
                frames.push({ name: "before", png: r.canvas.toDataURL("image/png") });
              rows.push({
                name,
                impact: difference(current, hidden),
                formerImpact: difference(legacy, hidden),
                fullGainImpact: difference(fullGain, hidden),
                sameDraws: calls === r.drawCalls,
                count: fill.count,
                scales,
                gain,
                infectionColourRetained: colors.slice(3, 6).every((v, i) => v === colors[6 + i]),
                infectionIsAmber: colors[3] > colors[4] && colors[4] > colors[5],
                selectedIsNeutral: colors[0] === colors[1] && colors[1] === colors[2],
                mountedHeight: matrices[3 * 16 + 13] - r.ground(people[3].transform.x, people[3].transform.y),
                throughRoofs: !fill.material.depthTest && !back.material.depthTest,
                unchanged: state === snapshot(),
              });
            }
          }
        }
        return { rows, frames, adapter: r.gpuName };
      },
      { day: tickAt(2, 12), night: tickAt(2, 23), biome },
    );
    for (const f of result.frames) await writeFile(info.outputPath(`${f.name}.png`), Buffer.from(f.png.split(",")[1], "base64"));
    await writeFile(info.outputPath("markers.json"), JSON.stringify(result.rows, null, 2));
    console.log("SURVIVOR MARKERS", biome, result.adapter);
    for (const row of result.rows) {
      expect(row.count, row.name).toBe(39);
      expect(row.impact, row.name).toBeGreaterThan(0);
      // At wide zoom the old diamonds overlap, so reducing individual area no
      // longer reduces the combined footprint by the same fraction.
      expect(row.impact / row.formerImpact, row.name).toBeLessThan(row.name.endsWith("240") ? 1 : 0.65);
      // Post-on also removes the bloom halo; without post, only the fill dims
      // and the unchanged dark outlines account for more of the difference.
      if (row.name.includes("night")) expect(row.impact / row.fullGainImpact, row.name).toBeLessThan(row.name.startsWith("on") ? 0.5 : 0.8);
      expect(row.scales[0], row.name).toBeGreaterThan(row.scales[1]);
      expect(row.scales[1], row.name).toBeGreaterThan(row.scales[3]);
      expect(row.scales[2], row.name).toBeCloseTo(row.scales[0], 5);
      expect(
        row.infectionColourRetained && row.infectionIsAmber && row.selectedIsNeutral && row.throughRoofs && row.unchanged && row.sameDraws,
        row.name,
      ).toBe(true);
      expect(row.mountedHeight, row.name).toBeCloseTo(6.2);
    }
    expect(errors).toEqual([]);
  });
}
