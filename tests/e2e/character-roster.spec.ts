import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { characterAppearance, HAIR_STYLES, OUTFITS } from "../../packages/renderer/src/appearance";
import { tickAt } from "../../packages/shared/src/time";

test("grounded roster renders all outfits and threat silhouettes in the city", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/?characters=reference");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.unitParts.length && r.infectedParts.length && r.groundMats.ground.map;
  });
  const identities = OUTFITS.map((outfit, i) => {
    const id = Array.from({ length: 500 }, (_, n) => n + 1).find((id) => {
      const a = characterAppearance(id);
      return a.outfit === outfit && a.hair === HAIR_STYLES[i];
    });
    if (!id) throw new Error("Missing roster appearance fixture");
    return id;
  });
  const stats = await page.evaluate(
    ({ identities, noon }) => {
      const g = (window as any).__afterfall,
        s = g.sim,
        r = g.renderer;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      s.state.entities.clear();
      s.state.tick = noon;
      const at = s.city.intersections.find(
        (p: any) => p.x > 120 && p.y > 120 && s.grid.walkable(p.x - 10, p.y, p.x + 10, p.y, "survivor", 0),
      );
      if (!at) throw new Error("No clear roster review street");
      const people = identities.map((id, i) => {
        s.state.nextId = id;
        const e = s.spawnSurvivor(at.x - 7.5 + i * 2.8, at.y);
        e.transform.heading = Math.PI / 2;
        e.survivor.manual = true;
        return e;
      });
      s.state.nextId = 600;
      for (const [i, kind] of ["walker", "runner", "brute"].entries()) {
        const e = s.spawnInfected(kind, at.x + 1.0 + i * 2.8, at.y, -1);
        e.transform.heading = Math.PI / 2;
      }
      r.rts.jumpTo(at.x, at.y);
      r.rts.distance = r.rts.goalDistance = 23;
      r.rts.pitch = r.rts.goalPitch = 0.3;
      r.rts.yaw = r.rts.goalYaw = 0;
      r.renderer.setPixelRatio(1);
      r.render(0);
      (window as any).__roster = at;
      const maximum = r.renderer.getContext().getParameter(r.renderer.getContext().MAX_VERTEX_ATTRIBS);
      const attributes = r.unitParts.map((m: any) => Object.keys(m.geometry.attributes).length + 4 + (m.instanceColor ? 1 : 0));
      return {
        maximum,
        attributes,
        outfits: r.unitParts.filter((m: any) => m.name.startsWith("outfit_")).map((m: any) => ({ name: m.name, count: m.count })),
        kinds: r.infectedParts
          .filter((m: any) => m.name === "skin")
          .flatMap((m: any) => Array.from({ length: m.count }, (_, i) => m.geometry.getAttribute("bodyShape").getZ(i))),
        portraits: people.map((e: any) => r.survivorPortrait(e.id)),
      };
    },
    { identities, noon: tickAt(1, 12) },
  );
  expect(stats.attributes.every((n: number) => n <= stats.maximum)).toBe(true);
  expect(stats.outfits.length).toBeGreaterThanOrEqual(6);
  expect(stats.outfits.every((p: any) => p.count === 1)).toBe(true);
  expect(stats.kinds.sort()).toEqual([-1, 0, 1]);
  for (const [i, portrait] of stats.portraits.entries()) {
    expect(portrait).toMatch(/^data:image\/png;base64,/);
    await writeFile(info.outputPath(`portrait-${OUTFITS[i]}.png`), Buffer.from(portrait.split(",")[1], "base64"));
  }
  for (const [light, tick] of [
    ["day", tickAt(1, 12)],
    ["night", tickAt(1, 23)],
  ] as const) {
    const png = await page.evaluate((tick) => {
      const g = (window as any).__afterfall;
      g.sim.state.tick = tick;
      g.renderer.render(0);
      return g.renderer.canvas.toDataURL("image/png");
    }, tick);
    await writeFile(info.outputPath(`roster-city-${light}.png`), Buffer.from(png.split(",")[1], "base64"));
  }
  await page.evaluate(() => {
    const r = (window as any).__afterfall.renderer;
    (window as any).__rosterVisibility = r.scene.children.map((o: any) => [o, o.visible]);
    (window as any).__rosterScene = {
      background: r.scene.background.clone(),
      fog: r.scene.fog,
      environment: r.scene.environment,
      shadows: r.renderer.shadowMap.enabled,
    };
  });
  for (const back of [false, true]) {
    const png = await page.evaluate((back) => {
      const r = (window as any).__afterfall.renderer,
        at = (window as any).__roster;
      const visible = new Set([...r.unitParts, ...r.infectedParts]);
      for (const o of r.scene.children) if (!o.isLight && !visible.has(o)) o.visible = false;
      r.scene.background.setHex(0x242a31);
      r.scene.environment = r.scene.fog = null;
      r.sun.position.set(at.x + 3, 6, at.y + (back ? -8 : 8));
      r.sun.target.position.set(at.x, 1, at.y);
      r.sun.target.updateMatrixWorld();
      r.sun.color.setHex(0xffead5);
      r.sun.intensity = 3;
      r.hemi.color.setHex(0xc1d2e5);
      r.hemi.groundColor.setHex(0x43413b);
      r.hemi.intensity = 1.4;
      r.renderer.shadowMap.enabled = false;
      r.rts.camera.position.set(at.x, 3.2, at.y + (back ? -16 : 16));
      r.rts.camera.lookAt(at.x, 1.2, at.y);
      r.renderer.render(r.scene, r.rts.camera);
      return r.canvas.toDataURL("image/png");
    }, back);
    await writeFile(info.outputPath(`roster-studio-${back ? "back" : "front"}.png`), Buffer.from(png.split(",")[1], "base64"));
  }
  for (const group of ["survivors", "infected"] as const) {
    const png = await page.evaluate((group) => {
      const r = (window as any).__afterfall.renderer,
        at = (window as any).__roster;
      for (const part of r.unitParts) part.visible = group === "survivors";
      for (const part of r.infectedParts) part.visible = group === "infected";
      const x = at.x + (group === "survivors" ? -4.7 : 3.8);
      r.sun.position.set(x + 3, 5, at.y + 8);
      r.sun.target.position.set(x, 1, at.y);
      r.sun.target.updateMatrixWorld();
      r.rts.camera.position.set(x + 0.5, 2.6, at.y + 8.5);
      r.rts.camera.lookAt(x, 1.2, at.y);
      r.renderer.render(r.scene, r.rts.camera);
      return r.canvas.toDataURL("image/png");
    }, group);
    await writeFile(info.outputPath(`roster-${group}.png`), Buffer.from(png.split(",")[1], "base64"));
  }
  // Presentation fixture: every visible wardrobe must also settle when its owner dies.
  await page.evaluate(
    (noon) => {
      const g = (window as any).__afterfall,
        r = g.renderer;
      for (const [object, visible] of (window as any).__rosterVisibility) object.visible = visible;
      const scene = (window as any).__rosterScene;
      r.scene.background = scene.background;
      r.scene.fog = scene.fog;
      r.scene.environment = scene.environment;
      r.renderer.shadowMap.enabled = scene.shadows;
      g.sim.state.tick = noon;
      r.rts.distance = r.rts.goalDistance = 26;
      r.rts.pitch = r.rts.goalPitch = 0.95;
      r.render(0);
      for (const e of [...g.sim.state.entities.values()] as any[]) {
        e.health.hp = 0;
        g.sim.removeEntity(e.id);
      }
      r.render(0);
    },
    tickAt(2, 12),
  );
  for (const [stage, ticks] of [
    ["fall", 5],
    ["grounded", 10],
  ] as const) {
    const result = await page.evaluate((ticks) => {
      const g = (window as any).__afterfall;
      g.sim.state.tick += ticks;
      g.renderer.render(ticks * 0.1);
      return { bodies: g.renderer.aftermath.bodies.length, png: g.renderer.canvas.toDataURL("image/png") };
    }, ticks);
    expect(result.bodies).toBe(6);
    await writeFile(info.outputPath(`roster-${stage}.png`), Buffer.from(result.png.split(",")[1], "base64"));
  }
  expect(errors).toEqual([]);
});
