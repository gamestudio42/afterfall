import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CityMap } from "../../packages/world/src";

type Win = { __afterfall: any; __afterfallUi: any };

// Opt-in real OSM snapshots, kept outside the repository; CI never needs live map servers.
const directory = process.env.BIOME_REGION_MAPS;
test.skip(!directory, "set BIOME_REGION_MAPS to the directory containing the real city snapshots");
for (const id of ["manaus", "goiania", "london", "helsinki", "las-vegas"]) {
  test(`reviews the real ${id} biome at noon`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const map = JSON.parse(await readFile(path.join(directory!, `${id}.json`), "utf8")) as CityMap;
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.goto("/");
    await page.getByTestId("new-game").click();
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.evaluate((map) => {
      const w = window as unknown as Win;
      const g = w.__afterfall;
      cancelAnimationFrame(g.raf);
      g.newGame(map.seed, map);
      g.sim.state.tick = 5 * 60 * 10;
      const park = [...map.parks].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0];
      g.renderer.rts.jumpTo(park ? park.rect.x + park.rect.w / 2 : map.width / 2, park ? park.rect.y + park.rect.h / 2 : map.height / 2);
      g.renderer.rts.distance = g.renderer.rts.goalDistance = 150;
      g.renderer.rts.yaw = g.renderer.rts.goalYaw = 0.45;
      w.__afterfallUi.getState().set({ frame: w.__afterfallUi.getState().frame + 1 });
    }, map);
    await page.waitForFunction(() => {
      const r = (window as unknown as Win).__afterfall.renderer;
      return r.groundMats.ground.map && r.vegetation?.group.visible;
    });
    await page.evaluate(() => (window as unknown as Win).__afterfall.renderer.render(0.016));
    await page.screenshot({ path: info.outputPath(`${id}.png`) });
    expect(await page.evaluate(() => (window as unknown as Win).__afterfall.sim.city.source)).toEqual(map.source);
    expect(errors).toEqual([]);
  });
}
