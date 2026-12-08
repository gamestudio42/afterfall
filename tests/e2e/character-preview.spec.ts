import { expect, test } from "@playwright/test";
import { writeFile, mkdir } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

const record = process.env.CHARACTER_MOTION === "1";

for (const reference of [false, true]) {
  test(`playable character ${reference ? "reference" : "current"} walks, runs and fights in a furnished street`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 960, height: 640 });
    const errors: string[] = [];
    const assets: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (/\/art\/(reference|survivors|infected)\/.*\.glb/.test(r.url())) {
        if (r.status() !== 200) errors.push(`${r.status()} ${r.url()}`);
        assets.push(new URL(r.url()).pathname);
      }
    });
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(reference ? "/?characters=reference" : "/?characters=current");
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map;
    });
    const setup = await page.evaluate(
      (noon) => {
        const g = (window as any).__afterfall,
          s = g.sim,
          r = g.renderer;
        cancelAnimationFrame(g.raf);
        g.setSpeed(0);
        const at = s.city.intersections.find(
          (p: any) => p.x > 120 && p.y > 120 && s.grid.walkable(p.x - 12, p.y, p.x + 16, p.y, "survivor", 0),
        );
        if (!at) throw new Error("No clear street for the character review");
        const hq = [...s.city.buildings].sort(
          (a: any, b: any) => Math.hypot(a.entrance.x - at.x, a.entrance.y - at.y) - Math.hypot(b.entrance.x - at.x, b.entrance.y - at.y),
        )[0];
        g.command({ type: "setBase", building: hq.index });
        s.update(0, 0);
        s.state.entities.clear();
        s.state.tick = noon;
        const human = s.spawnSurvivor(at.x - 8, at.y, { weapon: "crowbar" });
        human.survivor.stance = "passive";
        s.setDestination(human, at.x + 14, at.y, "survivor");
        // The fixture places one idle worker on a real path. All movement and combat
        // below go through the game's systems; buildings and vegetation stay visible.
        (window as any).__pair = { human: human.id, at, origin: { x: human.transform.x, y: human.transform.y } };
        r.rts.jumpTo(human.transform.x + 0.7, human.transform.y);
        r.rts.distance = r.rts.goalDistance = 11;
        r.rts.pitch = r.rts.goalPitch = 0.36;
        r.rts.yaw = r.rts.goalYaw = 1.24;
        r.renderer.setPixelRatio(1);
        g.setSpeed(1);
        r.render(0);
        return { minZoom: r.rts.minDistance, buildings: r.buildings.mesh.visible, vegetation: r.cityGroup.visible };
      },
      tickAt(1, 12),
    );
    expect(setup).toEqual({ minZoom: reference ? 8 : 22, buildings: true, vegetation: true });
    expect(assets.sort()).toEqual(
      reference
        ? ["/art/reference/infected.glb", "/art/reference/walker.glb"]
        : ["/art/infected/infected.glb", "/art/survivors/walker.glb"],
    );

    const frameDir = info.outputPath("frames");
    if (record) await mkdir(frameDir, { recursive: true });
    let frame = 0;
    const advance = async (name: string, count: number) => {
      let last = "";
      for (let i = 0; i < count; i++) {
        const image = await page.evaluate(
          (capture) => {
            const g = (window as any).__afterfall,
              pair = (window as any).__pair;
            const human = g.sim.state.entities.get(pair.human);
            if (human) g.renderer.rts.jumpTo(human.transform.x + 0.7, human.transform.y);
            g.step(0.1);
            return capture ? g.renderer.canvas.toDataURL("image/png") : "";
          },
          record || i === count - 1,
        );
        if (image) last = image;
        if (record) await writeFile(`${frameDir}/${String(frame++).padStart(4, "0")}.png`, Buffer.from(image.split(",")[1], "base64"));
      }
      await writeFile(info.outputPath(`${name}.png`), Buffer.from(last.split(",")[1], "base64"));
    };
    await advance("walk", record ? 42 : 16);
    const walk = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        p = (window as any).__pair,
        h = g.sim.state.entities.get(p.human);
      return {
        distance: Math.hypot(h.transform.x - p.origin.x, h.transform.y - p.origin.y),
        gait: g.renderer.motions
          .get(h.id)
          .weights.slice(0, 16)
          .reduce((a: number, b: number) => a + b, 0),
      };
    });
    expect(walk.distance).toBeGreaterThan(1);
    expect(walk.gait).toBeGreaterThan(0.9);
    await page.evaluate(() => {
      const g = (window as any).__afterfall,
        p = (window as any).__pair;
      g.command({ type: "move", units: [p.human], x: p.at.x - 12, y: p.at.y });
    });
    await advance("run", record ? 32 : 14);
    const run = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        p = (window as any).__pair;
      return g.renderer.motions
        .get(p.human)
        .weights.slice(16, 40)
        .reduce((a: number, b: number) => a + b, 0);
    });
    expect(run).toBeGreaterThan(0.8);
    await page.evaluate(() => {
      const g = (window as any).__afterfall,
        p = (window as any).__pair,
        h = g.sim.state.entities.get(p.human);
      g.command({ type: "stop", units: [h.id] });
      g.sim.update(0, 0);
      const z = g.sim.spawnInfected("walker", h.transform.x + 2.5, h.transform.y, -1);
      p.infected = z.id;
      p.initialHp = z.health.hp;
      g.command({ type: "attack", units: [h.id], target: z.id });
    });
    await advance("combat", record ? 60 : 40);
    const combat = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        p = (window as any).__pair,
        z = g.sim.state.entities.get(p.infected);
      return {
        hit: !z || z.health.hp < p.initialHp,
        humanAlive: g.sim.state.entities.has(p.human),
        scenery: g.renderer.buildings.mesh.visible && g.renderer.cityGroup.visible,
      };
    });
    expect(combat).toEqual({ hit: true, humanAlive: true, scenery: true });

    // Pause is exercised through the same keyboard command a player uses.
    await page.keyboard.press("Space");
    const pause = await page.evaluate(() => {
      const g = (window as any).__afterfall;
      const before = Array.from(g.renderer.unitBatch.bones.image.data);
      const tick = g.sim.state.tick;
      g.step(0.1, 3);
      return {
        tick,
        after: g.sim.state.tick,
        bones: JSON.stringify(before) === JSON.stringify(Array.from(g.renderer.unitBatch.bones.image.data)),
      };
    });
    expect(pause.after).toBe(pause.tick);
    expect(pause.bones).toBe(true);
    for (const [light, tick] of [
      ["day", tickAt(2, 12)],
      ["night", tickAt(2, 23)],
    ] as const) {
      for (const distance of [11, 40]) {
        const png = await page.evaluate(
          ({ tick, distance }) => {
            const g = (window as any).__afterfall,
              p = (window as any).__pair,
              h = g.sim.state.entities.get(p.human),
              r = g.renderer;
            // Static composition after the combat check, using the actual city and lights.
            const z = g.sim.state.entities.get(p.infected) ?? g.sim.spawnInfected("walker", h.transform.x + 2, h.transform.y, -1);
            p.infected = z.id;
            z.transform.x = z.transform.px = h.transform.x + 2;
            z.transform.y = z.transform.py = h.transform.y;
            g.sim.state.tick = tick;
            r.rts.jumpTo(h.transform.x + 1, h.transform.y);
            r.rts.distance = r.rts.goalDistance = distance;
            r.rts.pitch = r.rts.goalPitch = distance === 40 ? 0.92 : 0.36;
            r.render(0);
            return r.canvas.toDataURL("image/png");
          },
          { tick, distance },
        );
        await writeFile(
          info.outputPath(`${light}-${distance === 40 ? "tactical" : "street"}.png`),
          Buffer.from(png.split(",")[1], "base64"),
        );
      }
    }
    await page.screenshot({ path: info.outputPath("playable-ui.png") });
    const saved = await page.evaluate(async () => {
      const g = (window as any).__afterfall,
        r = g.renderer,
        p = (window as any).__pair;
      const cost = (parts: any[]) => ({
        batches: parts.filter((m) => m.count > 0).length,
        triangles: parts.reduce((sum, m) => sum + (m.geometry.index.count / 3) * m.count, 0),
      });
      const result = {
        id: p.human,
        portrait: r.survivorPortrait(p.human),
        cost: { survivor: cost(r.unitParts), infected: cost(r.infectedParts) },
      };
      await g.save();
      return result;
    });
    await writeFile(info.outputPath("character-cost.json"), JSON.stringify(saved.cost, null, 2));
    await page.reload();
    await page.getByTestId("continue").click();
    await page.waitForFunction(() => (window as any).__afterfall.renderer.unitParts.length);
    const restored = await page.evaluate((id) => {
      const g = (window as any).__afterfall;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      return { present: g.sim.state.entities.has(id), portrait: g.renderer.survivorPortrait(id) };
    }, saved.id);
    expect(restored).toEqual({ present: true, portrait: saved.portrait });
    expect(errors).toEqual([]);
  });
}
