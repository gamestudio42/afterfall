import { expect, test } from "@playwright/test";
import { generateVariedCity } from "../../packages/world/src/generated";

type Win = { __afterfall: any };

test("doors, canopies and steps follow the walls of a bent generated city", async ({ page }, info) => {
  const map = generateVariedCity(4242, { shape: "bent", size: "small" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByTestId("new-game").click();
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  const result = await page.evaluate((map) => {
    const g = (window as unknown as Win).__afterfall;
    cancelAnimationFrame(g.raf);
    g.newGame(map.seed, map);
    const r = g.renderer;
    let worst = 0;
    let selected = r.doors.spots.find((s: any) => s);
    let oblique = 0;
    let count = 0;
    for (let i = 0; i < map.buildings.length; i++) {
      const spot = r.doors.spots[i];
      if (!spot) continue;
      const b = map.buildings[i];
      const poly = b.footprint!;
      const edge = poly
        .map((a, j) => {
          const c = poly[(j + 1) % poly.length];
          const dx = c.x - a.x,
            dy = c.y - a.y;
          const t = Math.max(0, Math.min(1, ((spot.x - a.x) * dx + (spot.y - a.y) * dy) / (dx * dx + dy * dy)));
          return { dx, dy, distance: Math.hypot(spot.x - a.x - t * dx, spot.y - a.y - t * dy) };
        })
        .sort((a, b) => a.distance - b.distance)[0];
      for (const mesh of r.doors.group.children) {
        const m = mesh.instanceMatrix.array;
        // Local X is the horizontal door/canopy/step axis, parallel to the wall.
        worst = Math.max(worst, Math.abs(m[count * 16] * edge.dy - m[count * 16 + 2] * edge.dx) / Math.hypot(edge.dx, edge.dy));
      }
      const angle = Math.abs(spot.nx * b.facing.y - spot.ny * b.facing.x);
      if (angle > oblique) {
        oblique = angle;
        selected = spot;
      }
      count++;
    }
    g.sim.state.tick = 5 * 60 * 10;
    r.rts.jumpTo(selected.x, selected.y);
    r.rts.distance = r.rts.goalDistance = 45;
    r.rts.yaw = r.rts.goalYaw = Math.atan2(selected.nx, selected.ny);
    return { worst, oblique, count };
  }, map);
  expect(result.count).toBeGreaterThan(10);
  expect(result.oblique).toBeGreaterThan(0.02);
  expect(result.worst).toBeLessThan(0.00001);
  await page.waitForFunction(() => (window as unknown as Win).__afterfall.renderer.groundMats.ground.map);
  await page.evaluate(() => (window as unknown as Win).__afterfall.renderer.render(0.016));
  await page.screenshot({ path: info.outputPath("aligned-doors.png") });
  expect(errors).toEqual([]);
});
