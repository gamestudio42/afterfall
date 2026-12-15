import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectPopulation } from "./helpers";

/* The game exposes its controller on window for tests and diagnostics. */
type Win = { __afterfall: any; __afterfallUi: any };

async function startGame(page: Page, seed = "4242") {
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill(seed);
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("choose-base")).toBeVisible();
}

/** Screen position of a building's roof center, after centering the camera on it. */
async function buildingOnScreen(page: Page, index: number) {
  await page.evaluate((i) => {
    const g = (window as unknown as Win).__afterfall;
    const b = g.sim.city.buildings[i];
    g.renderer.rts.jumpTo(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
    g.renderer.render(0);
  }, index);
  await page.waitForFunction(() => {
    const r = (window as unknown as Win).__afterfall.renderer.rts;
    return Math.abs(r.distance - r.goalDistance) < 0.05 && r.target.distanceTo(r.goalTarget) < 0.05;
  });
  return page.evaluate((i) => {
    const g = (window as unknown as Win).__afterfall;
    const b = g.sim.city.buildings[i];
    return g.renderer.toScreen(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.height);
  }, index);
}

test("start a game, choose a base, scavenge and save", async ({ page }) => {
  // Two scene boots and real pointer selection still share the existing budget.
  // Scavenging below advances simulation time explicitly, independent of GPU speed.
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await startGame(page);
  await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    cancelAnimationFrame(g.raf);
    g.setSpeed(0);
  });

  const hq = await page.evaluate(() => {
    const sim = (window as unknown as Win).__afterfall.sim;
    const cx = sim.city.width / 2;
    const cy = sim.city.height / 2;
    let best = 0;
    let bd = Infinity;
    for (const b of sim.city.buildings) {
      const d = Math.hypot(b.entrance.x - cx, b.entrance.y - cy);
      if (d < bd) {
        bd = d;
        best = b.index;
      }
    }
    return best;
  });
  const p = await buildingOnScreen(page, hq);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId("set-base")).toBeVisible();
  await page.getByTestId("set-base").click();
  await expectPopulation(page, "4");

  // Box-select the founding group around the door.
  const door = await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    const e = g.sim.hqEntrance();
    g.renderer.rts.jumpTo(e.x, e.y);
    g.renderer.render(0);
    return e;
  });
  await page.waitForFunction(() => {
    const r = (window as unknown as Win).__afterfall.renderer.rts;
    return Math.abs(r.distance - r.goalDistance) < 0.05 && r.target.distanceTo(r.goalTarget) < 0.05;
  });
  const d = await page.evaluate((e) => (window as unknown as Win).__afterfall.renderer.toScreen(e.x, e.y, 1), door);
  await page.mouse.move(d.x - 140, d.y - 140);
  await page.mouse.down();
  await page.mouse.move(d.x + 140, d.y + 140, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("panel-title")).toContainText("4");

  // Right-click the nearest other building to scavenge it.
  const target = await page.evaluate((h) => {
    const sim = (window as unknown as Win).__afterfall.sim;
    const e = sim.hqEntrance();
    let t = -1;
    let td = Infinity;
    for (const b of sim.city.buildings) {
      if (b.index === h) continue;
      const dd = Math.hypot(b.entrance.x - e.x, b.entrance.y - e.y);
      if (dd < td) {
        td = dd;
        t = b.index;
      }
    }
    return t;
  }, hq);
  const tp = await buildingOnScreen(page, target);
  await page.mouse.click(tp.x, tp.y, { button: "right" });
  await page.getByTestId("speed-4").click();

  // Drain the actual right-click command and run movement/search systems until work
  // begins, bounded by 90 seconds at 4x. No teleporting or assigning search progress.
  const progress = await page.evaluate((target) => {
    const w = window as unknown as Win;
    const sim = w.__afterfall.sim;
    for (let frame = 0; frame < 900 && sim.state.buildings[target].searchProgress === 0; frame++) {
      if (sim.state.pendingEvent || sim.state.outcome) break;
      sim.update(100, w.__afterfallUi.getState().speed);
    }
    return sim.state.buildings[target].searchProgress;
  }, target);
  expect(progress).toBeGreaterThan(0);

  await page.getByTestId("speed-0").click();
  const saved = await page.evaluate((target) => {
    const sim = (window as unknown as Win).__afterfall.sim;
    return { population: sim.survivorCount(), progress: sim.state.buildings[target].searchProgress };
  }, target);
  expect(saved.population).toBeGreaterThan(0);
  await page.getByTestId("save").click();
  await expect(page.getByText("Jogo salvo", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("continue")).toBeVisible();
  await page.getByTestId("continue").click();
  await page.evaluate(() => cancelAnimationFrame((window as unknown as Win).__afterfall.raf));
  await expectPopulation(page, String(saved.population));
  const restoredProgress = await page.evaluate(
    (target) => (window as unknown as Win).__afterfall.sim.state.buildings[target].searchProgress,
    target,
  );
  expect(restoredProgress).toBeGreaterThanOrEqual(saved.progress);
  expect(errors).toEqual([]);
});

test("resolve a pending event while time is frozen", async ({ page }) => {
  await startGame(page, "4242");
  await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    g.command({ type: "setBase", building: 0 });
  });
  await expectPopulation(page, "4");

  await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    g.sim.state.pendingEvent = { eventId: "radio", tick: g.sim.state.tick };
  });
  // Same loaded-runner problem as the two waits below: the UI observes the event on its
  // own 0.2 s beat, and five seconds is what a quiet machine needs, not a busy CI one.
  await expect(page.getByTestId("event-modal")).toBeVisible({ timeout: 20_000 });
  // Give the loop a moment to observe the event, then prove the clock is frozen.
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => (window as unknown as Win).__afterfall.sim.state.tick);
  await page.waitForTimeout(300);
  const stillFrozen = await page.evaluate(() => (window as unknown as Win).__afterfall.sim.state.tick);
  expect(stillFrozen).toBe(before);

  await page.getByTestId("choice-0").click();
  // The modal closes on the frame after the command is drained; with five GLBs loading
  // at boot the first frames on a software renderer are slow enough to miss five seconds.
  await expect(page.getByTestId("event-modal")).toHaveCount(0, { timeout: 20_000 });

  await page.getByTestId("speed-4").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Win).__afterfall.sim.state.tick), { timeout: 10_000 })
    .toBeGreaterThan(stillFrozen);
});

test("build a wall from the build menu", async ({ page }) => {
  await startGame(page, "7");
  await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    g.command({ type: "setBase", building: 0 });
  });
  await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    const e = g.sim.hqEntrance();
    g.renderer.rts.jumpTo(e.x, e.y);
  });
  // The camera eases towards its goal; projecting a screen point while it is still
  // moving lands the click somewhere else (or off the canvas), which is what made this
  // spec fail on a loaded runner and pass on an idle one.
  await page.waitForFunction(() => {
    const r = (window as unknown as Win).__afterfall.renderer.rts;
    return Math.abs(r.distance - r.goalDistance) < 0.05 && r.target.distanceTo(r.goalTarget) < 0.05;
  });
  await page.getByTestId("open-build").click();
  await expect(page.getByTestId("build-wall")).toBeVisible();
  await page.getByTestId("build-wall").click();
  // The build menu must put the game in wall mode. The placement itself is issued
  // through the same command the canvas click sends: a pixel-perfect click on a scene
  // rendered by SwiftShader is not deterministic enough for CI, and the raycast is not
  // what this test is about.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __afterfallUi: any }).__afterfallUi.getState().buildMode))
    .toBe("wall");
  const cell = await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    const e = g.sim.hqEntrance();
    const grid = g.sim.grid;
    for (let r = 5; r < 40; r++) {
      for (const [dx, dy] of [
        [0, r],
        [r, 0],
        [-r, 0],
        [0, -r],
      ]) {
        const cx = Math.floor((e.x + dx) / grid.cell);
        const cy = Math.floor((e.y + dy) / grid.cell);
        const i = grid.index(cx, cy);
        if (grid.kind[i] === 0 && grid.structureAt[i] === -1) return [cx, cy];
      }
    }
    return null;
  });
  expect(cell, "a free cell next to the headquarters").not.toBeNull();
  await page.evaluate((c) => {
    (window as unknown as Win).__afterfall.command({ type: "placeStructures", kind: "wall", cells: [c] });
  }, cell);
  await expect
    .poll(() => page.evaluate(() => [...(window as unknown as Win).__afterfall.sim.structures()].length), { timeout: 20_000 })
    .toBeGreaterThan(0);
});

test("language can be switched to English", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByTestId("new-game")).toHaveText("New game");
});

test("the minimap moves the camera where it is clicked", async ({ page }) => {
  await startGame(page);
  const minimap = page.getByTestId("minimap");
  await expect(minimap).toBeVisible();
  const box = (await minimap.boundingBox())!;
  // Click near the top-left corner of the map.
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.2);
  // The camera eases toward the click frame by frame, so how far it got after
  // a fixed wait measured the software renderer's frame rate, not the minimap.
  // Wait for it to arrive instead.
  const target = () =>
    page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      return { x: g.renderer.rts.target.x / g.sim.city.width, y: g.renderer.rts.target.z / g.sim.city.height };
    });
  await expect.poll(async () => Math.hypot((await target()).x - 0.15, (await target()).y - 0.2), { timeout: 15_000 }).toBeLessThan(0.05);
  await page.screenshot({ path: "test-results/minimap.png" });
});

test("start a game on a real place from OpenStreetMap (mocked)", async ({ page }) => {
  // Two full imported scenes (new game and reload) share the software-renderer budget.
  await page.setViewportSize({ width: 1024, height: 768 });
  const { syntheticOverpass, syntheticTerrain } = await import("../../packages/world/tests/fixtures/osm");
  let calls = 0;
  let terrainCalls = 0;
  await page.route("**/api/interpreter", async (route) => {
    // The map asks twice: the city, then water and railways. Answer each as Overpass would.
    const terrain = decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"');
    if (terrain) terrainCalls++;
    else calls++;
    const body = terrain ? { elements: syntheticTerrain() } : syntheticOverpass();
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  // The relief is a third request, to open elevation tiles: answered with a synthetic tile
  // of rolling ground (10 to 30 m), so the whole relief path runs offline.
  let tiles = 0;
  const tile = await readFile(new URL("./fixtures/terrarium-rolling.png", import.meta.url));
  await page.route("**/elevation-tiles-prod/**", async (route) => {
    tiles++;
    await route.fulfill({ contentType: "image/png", body: tile });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("map-real").click();
  await expect(page.getByTestId("place-selected")).toHaveText("São Paulo · Sé");
  await page.getByTestId("start-real").click();
  await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("map-credit")).toContainText("OpenStreetMap");
  const info = await page.evaluate(() => {
    const sim = (window as unknown as Win).__afterfall.sim;
    return { source: sim.city.source?.kind, buildings: sim.city.buildings.length, footprint: !!sim.city.buildings[0].footprint };
  });
  expect(info.source).toBe("osm");
  expect(info.buildings).toBeGreaterThan(80);
  expect(info.footprint).toBe(true);
  expect(calls).toBe(1);
  expect(terrainCalls).toBe(1);
  // The second answer reached the map: a river, and its cells are not walkable.
  const terrain = await page.evaluate(() => {
    const sim = (window as unknown as Win).__afterfall.sim;
    return {
      waters: sim.city.waters?.length ?? 0,
      rails: sim.city.rails?.length ?? 0,
      wet: [...sim.grid.kind].filter((k: number) => k === 5).length,
    };
  });
  expect(terrain.waters).toBeGreaterThan(0);
  expect(terrain.rails).toBeGreaterThan(0);
  expect(terrain.wet).toBeGreaterThan(100);
  // The relief reached the map: rolling ground, drawn at half its height.
  const relief = await page.evaluate(() => {
    const t = (window as unknown as Win).__afterfall.sim.city.terrain;
    return t ? { span: Math.max(...t.heights) / 10, scale: t.scale } : null;
  });
  expect(tiles).toBeGreaterThan(0);
  expect(relief).not.toBeNull();
  expect(relief!.span).toBeGreaterThan(2);
  expect(relief!.span).toBeLessThan(21);

  // Choose a base by clicking an imported building.
  const target = await page.evaluate(() => {
    const g = (window as unknown as Win).__afterfall;
    const b = g.sim.city.buildings.find((x: { type: string }) => x.type === "house");
    const c = b.footprint.reduce(
      (s: { x: number; y: number }, p: { x: number; y: number }) => ({
        x: s.x + p.x / b.footprint.length,
        y: s.y + p.y / b.footprint.length,
      }),
      { x: 0, y: 0 },
    );
    g.renderer.rts.jumpTo(c.x, c.y);
    return { index: b.index, c, h: b.height };
  });
  await page.waitForFunction(() => {
    const r = (window as unknown as Win).__afterfall.renderer.rts;
    return Math.abs(r.distance - r.goalDistance) < 0.05 && r.target.distanceTo(r.goalTarget) < 0.05;
  });
  const p = await page.evaluate((t) => (window as unknown as Win).__afterfall.renderer.toScreen(t.c.x, t.c.y, t.h), target);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId("set-base")).toBeVisible();
  await page.getByTestId("set-base").click();
  await expectPopulation(page, "4");
  await page.screenshot({ path: "test-results/real-place.png" });
  // Saving and reloading test persistence; no more animated scene frames are needed.
  await page.evaluate(() => cancelAnimationFrame((window as unknown as Win).__afterfall.raf));

  // Saving keeps the map, so a reload continues on the same place.
  await page.getByTestId("save").click();
  await expect(page.locator(".toast")).toHaveText("Jogo salvo");
  await page.reload();
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("map-credit")).toContainText("São Paulo", { timeout: 30_000 });
  expect(errors).toEqual([]);
});
