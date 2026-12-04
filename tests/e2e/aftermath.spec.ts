import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

test("night combat leaves articulated bodies, freezes on pause and cleans up", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto(process.env.AFTERMATH_POST ? "/?post=on" : "/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.unitParts.length && r.infectedParts.length && r.vfx.deathReady && r.vfx.muzzleReady;
  });
  const setup = await page.evaluate(() => {
    const g = (window as any).__afterfall,
      sim = g.sim,
      r = g.renderer;
    cancelAnimationFrame(g.raf);
    g.command({ type: "setBase", building: 0 });
    sim.state.entities.clear();
    const { x, y: z } = sim.city.intersections.find((p: any) => p.x > 100 && p.y > 100);
    // Midnight, at a street crossing with real city lighting and scenery.
    const h0 = sim.clock.hourFloat;
    sim.state.tick = 1000;
    const rate = (sim.clock.hourFloat - h0) / 1000;
    sim.state.tick = Math.round((23 - h0) / rate);
    const survivor = sim.spawnSurvivor(x - 3, z);
    survivor.survivor.weapon = "rifle";
    survivor.survivor.ammo = 200;
    survivor.survivor.manual = true;
    survivor.health.hp = 10000;
    for (const [i, kind] of ["walker", "runner", "brute"].entries()) {
      const e = sim.spawnInfected(kind, x + 1 + i * 2, z + i * 2, -1);
      e.health.hp = 1;
    }
    r.rts.jumpTo(x, z);
    r.rts.distance = r.rts.goalDistance = 24;
    r.render(0);
    const contact = r.unitContact.mesh.count;
    let steps = 0;
    while (!r.aftermath.bodies.length && steps++ < 100) {
      sim.tick();
      r.render(0.1);
    }
    return { killed: sim.state.stats.infectedKilled, bodies: r.aftermath.bodies.length, contact };
  });
  expect(setup.killed).toBeGreaterThan(0);
  expect(setup.bodies).toBeGreaterThan(0);
  expect(setup.contact).toBe(4);
  for (const [name, ticks] of [
    ["impact", 1],
    ["fall", 3],
    ["grounded", 9],
  ] as const) {
    const data = await page.evaluate((n) => {
      const g = (window as any).__afterfall;
      g.sim.state.tick += n;
      g.renderer.render(n * 0.1);
      return g.renderer.canvas.toDataURL("image/png");
    }, ticks);
    await writeFile(info.outputPath(`${name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }
  const result = await page.evaluate(() => {
    const g = (window as any).__afterfall,
      r = g.renderer;
    const before = JSON.stringify(r.aftermath.bodies.map((b: any) => b.motion.weights));
    for (let i = 0; i < 5; i++) r.render(0.1);
    const after = JSON.stringify(r.aftermath.bodies.map((b: any) => b.motion.weights));
    const living = [...g.sim.infected()].length;
    const count = r.infectedParts.filter((m: any) => m.name === "skin").reduce((n: number, m: any) => n + m.count, 0);
    g.sim.state.tick += 55;
    r.render(0.1);
    const fading = r.infectedParts.some((m: any) =>
      Array.from(m.geometry.getAttribute("bodyOpacity").array.slice(0, m.count)).some((v: any) => v > 0 && v < 1),
    );
    g.sim.state.tick += 90;
    r.render(0.1);
    const cleaned = r.aftermath.bodies.length;
    const finalCount = r.infectedParts.filter((m: any) => m.name === "skin").reduce((n: number, m: any) => n + m.count, 0);
    return { before, after, living, count, cleaned, finalCount, fading };
  });
  expect(result.before).toBe(result.after);
  expect(result.count).toBeGreaterThan(result.living);
  expect(result.fading).toBe(true);
  expect(result.cleaned).toBe(0);
  expect(result.finalCount).toBe(result.living);
  // A separate presentation fixture checks survivor loss and every infected build in daylight.
  const daylight = await page.evaluate(
    (noonTick) => {
      const g = (window as any).__afterfall,
        r = g.renderer,
        sim = g.sim;
      // Advance into the following day, never rewind a presentation timeline.
      sim.state.tick = noonTick;
      sim.state.entities.clear();
      r.aftermath.clear();
      const { x, y } = sim.city.intersections.find((p: any) => p.x > 100 && p.y > 100);
      const people = [
        sim.spawnSurvivor(x - 3, y),
        ...["walker", "runner", "brute"].map((kind, i) => sim.spawnInfected(kind, x - 1 + i * 2, y + 2, -1)),
      ];
      r.rts.distance = r.rts.goalDistance = 18;
      r.render(0);
      const standingImage = r.canvas.toDataURL("image/png");
      for (const e of people) {
        e.health.hp = 0;
        sim.removeEntity(e.id);
      }
      r.render(0);
      sim.state.tick += 12;
      r.render(1.2);
      const bodies = r.aftermath.bodies.length;
      const survivors = r.unitParts.find((m: any) => m.name === "skin").count;
      const eyes = r.infectedParts.filter((m: any) => m.name === "eyes").reduce((n: number, m: any) => n + m.count, 0);
      const image = r.canvas.toDataURL("image/png");
      r.setSimulation(sim);
      return { bodies, survivors, eyes, cleared: r.aftermath.bodies.length, image, standingImage, phase: sim.clock.phase };
    },
    tickAt(2, 12),
  );
  expect(daylight.phase).toBe("day");
  expect(daylight.bodies).toBe(4);
  expect(daylight.survivors).toBe(1);
  expect(daylight.eyes).toBe(0);
  expect(daylight.cleared).toBe(0);
  await writeFile(info.outputPath("fallen-builds.png"), Buffer.from(daylight.image.split(",")[1], "base64"));
  await writeFile(info.outputPath("standing-builds.png"), Buffer.from(daylight.standingImage.split(",")[1], "base64"));
  expect(errors).toEqual([]);
});
