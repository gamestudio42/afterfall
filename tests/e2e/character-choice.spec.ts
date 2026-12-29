import { expect, test } from "@playwright/test";

async function ready(page: import("@playwright/test").Page) {
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall?.renderer;
    return r?.unitParts.length && r.infectedParts.length;
  });
}

async function start(page: import("@playwright/test").Page) {
  await page.getByTestId("new-game").click();
  await page.getByTestId("seed").fill("4242");
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await ready(page);
}

test("menu remembers Characters v1 and switches an existing campaign back without reloading", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByTestId("character-style")).toHaveValue("current");
  await page.getByTestId("character-style").selectOption("reference");
  await page.reload();
  await expect(page.getByTestId("character-style")).toHaveValue("reference");
  await page.screenshot({ path: info.outputPath("menu-preview.png") });
  await start(page);
  const before = await page.evaluate(async () => {
    const g = (window as any).__afterfall;
    g.setSpeed(0);
    await g.save();
    return { tick: g.sim.state.tick, entities: JSON.stringify([...g.sim.state.entities]), style: g.renderer.characterStyle };
  });
  expect(before.style).toBe("reference");
  // Use the real menu action with the simulation paused.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByTestId("character-style").selectOption("current");
  await ready(page);
  const after = await page.evaluate(() => {
    const g = (window as any).__afterfall;
    return { tick: g.sim.state.tick, entities: JSON.stringify([...g.sim.state.entities]), style: g.renderer.characterStyle };
  });
  expect(after).toEqual({ ...before, style: "current" });
  await page.reload();
  await expect(page.getByTestId("character-style")).toHaveValue("current");
  await page.getByTestId("continue").click();
  await ready(page);
  expect(await page.evaluate(() => (window as any).__afterfall.renderer.characterStyle)).toBe("current");
  expect(errors).toEqual([]);
});

test("late preview downloads cannot replace the latest menu choice or leak meshes", async ({ page }) => {
  await page.goto("/?characters=current&quality=low#comparison");
  await start(page);
  await page.evaluate(() => {
    const r = (window as any).__afterfall.renderer;
    (window as any).__characterLoads = 0;
    for (const name of ["loadUnitModel", "loadInfectedModel"]) {
      const load = r[name].bind(r);
      r[name] = async () => {
        (window as any).__characterLoads++;
        try {
          await load();
        } finally {
          (window as any).__characterLoads--;
        }
      };
    }
    (window as any).__afterfall.setSpeed(0);
  });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let requested = 0;
  await page.route("**/art/reference/*.glb", async (route) => {
    requested++;
    await gate;
    await route.continue();
  });
  await page.getByTestId("character-style").selectOption("reference");
  await expect.poll(() => requested).toBe(2);
  await page.getByTestId("character-style").selectOption("current");
  await ready(page);
  const snapshot = () =>
    page.evaluate(() => {
      const r = (window as any).__afterfall.renderer;
      return { unit: r.unitParts[0].uuid, infected: r.infectedParts[0].uuid, children: r.scene.children.length, style: r.characterStyle };
    });
  const before = await snapshot();
  const responses = Promise.all([
    page.waitForResponse((r) => r.url().includes("art/reference/walker.glb")),
    page.waitForResponse((r) => r.url().includes("art/reference/infected.glb")),
  ]);
  release();
  await responses;
  // Wait for the async GLTF parse, including embedded image decoding, to settle.
  await page.waitForFunction(() => {
    return (window as any).__characterLoads === 0;
  });
  expect(await snapshot()).toEqual(before);
  expect(page.url()).toContain("characters=current&quality=low#comparison");
});

test("preview stays usable when preference storage and model downloads are unavailable", async ({ page }, info) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage blocked", "SecurityError");
    };
  });
  await page.route("**/art/reference/*.glb", (route) => route.fulfill({ status: 404, body: "Unavailable" }));
  await page.goto("/?characters=current");
  await page.setViewportSize({ width: 390, height: 640 });
  await page.getByTestId("character-style").selectOption("reference");
  await expect(page.getByTestId("character-style")).toHaveValue("reference");
  await page.screenshot({ path: info.outputPath("menu-mobile.png") });
  await page.getByTestId("new-game").click();
  await page.getByTestId("start").click();
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const r = (window as any).__afterfall.renderer;
    return r.characterStyle === "reference" && r.unitFallback.every((m: any) => m.visible) && r.infected.visible;
  });
  await page.evaluate(() => (window as any).__afterfall.setSpeed(0));
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByTestId("character-style").selectOption("current");
  await ready(page);
  expect(await page.evaluate(() => (window as any).__afterfall.renderer.characterStyle)).toBe("current");
});
