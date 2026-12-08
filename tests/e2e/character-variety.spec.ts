import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { characterAppearance, HAIR_STYLES, OUTFITS } from "../../packages/renderer/src/appearance";

for (const reference of [false, true]) {
  test(`character ${reference ? "reference" : "current"} shapes and hairstyles survive batching, portraits and a saved game`, async ({
    page,
  }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /THREE|WebGL|shader/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(reference ? "/?characters=reference" : "/?characters=current");
    await page.getByTestId("new-game").click();
    await page.getByTestId("seed").fill("4242");
    await page.getByTestId("start").click();
    await expect(page.getByTestId("help")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => (window as any).__afterfall.renderer.unitParts.length);
    const detail = await page.evaluate(() => {
      const batch = (window as any).__afterfall.renderer.unitBatch;
      const count = () => batch.meshes.reduce((n: number, mesh: any) => n + mesh.geometry.index.count, 0);
      batch.begin(0);
      const near = count();
      batch.begin(70);
      const far = count();
      batch.begin(60);
      const settling = count();
      batch.begin(50);
      return { near, far, settling, restored: count() };
    });
    expect(detail.far).toBeLessThan(detail.near);
    expect(detail.settling).toBe(detail.far);
    expect(detail.restored).toBe(detail.near);
    const result = await page.evaluate(() => {
      const g = (window as any).__afterfall;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      g.command({ type: "setBase", building: 0 });
      g.sim.update(0, 0);
      const people = [...g.sim.survivors()];
      while (people.length < 9) people.push(g.sim.spawnSurvivor(100, 100));
      people.forEach((e: any, i: number) => {
        Object.assign(e.transform, {
          x: 100 + (i % 3) * 2.5,
          px: 100 + (i % 3) * 2.5,
          y: 100 + Math.floor(i / 3) * 3,
          py: 100 + Math.floor(i / 3) * 3,
          heading: Math.PI / 2,
        });
        e.survivor.manual = true;
        e.survivor.inside = -1;
      });
      const r = g.renderer;
      r.render(0);
      const parts = r.unitParts.map((m: any) => ({
        name: m.name,
        count: m.count,
        rows: Array.from(m.geometry.getAttribute("boneRow").array.slice(0, m.count)),
        shapes: Array.from(m.geometry.getAttribute("bodyShape").array.slice(0, m.count * 3)),
      }));
      return { ids: people.map((e: any) => e.id), parts, portraits: people.map((e: any) => r.survivorPortrait(e.id)) };
    });
    const looks = result.ids.map(characterAppearance);
    for (const part of result.parts) {
      part.rows.forEach((row: any, i: number) => {
        expect(part.shapes.slice(i * 3, i * 3 + 3)).toEqual([looks[row].body, looks[row].face, 0]);
        if (part.name.startsWith("hair_")) expect(part.name).toBe(looks[row].hair);
        if (part.name.startsWith("outfit_")) expect(part.name.split("_")[1]).toBe(looks[row].outfit);
      });
    }
    expect(
      result.parts
        .filter((p: any) => HAIR_STYLES.includes(p.name))
        .map((p: any) => p.count)
        .sort(),
    ).toEqual([3, 3, 3]);
    expect(result.parts.filter((p: any) => p.count > 0).length).toBeLessThanOrEqual(reference ? 20 : 10);
    if (reference) expect(new Set(looks.map((a) => a.outfit))).toEqual(new Set(OUTFITS));
    console.info(
      "CHARACTER VARIETY",
      JSON.stringify({
        people: result.ids.length,
        activeBatches: result.parts.filter((p: any) => p.count > 0).length,
        hairstyles: result.parts.filter((p: any) => HAIR_STYLES.includes(p.name)).map((p: any) => ({ name: p.name, count: p.count })),
      }),
    );
    expect(new Set(result.portraits).size).toBe(9);
    for (let i = 0; i < result.portraits.length; i++) {
      expect(result.portraits[i]).toMatch(/^data:image\/png;base64,/);
      await writeFile(info.outputPath(`portrait-${i}-${looks[i].hair}.png`), Buffer.from(result.portraits[i]!.split(",")[1], "base64"));
    }
    // An art-review camera hides overlays and roofs so they cannot obscure the silhouettes.
    await page.evaluate(() => {
      const r = (window as any).__afterfall.renderer;
      const visible = new Set(r.unitParts);
      for (const o of r.scene.children) if (!o.isLight && !visible.has(o)) o.visible = false;
      r.cityGroup.visible = true;
      r.scene.fog = null;
    });
    for (const [label, distance] of [
      ["close", 16],
      ["rts", 40],
      ["overview", 120],
    ] as const) {
      const data = await page.evaluate(
        ({ label, distance }) => {
          const r = (window as any).__afterfall.renderer;
          if (label === "close") {
            r.rts.camera.position.set(104 + distance * 0.2, distance * 0.28, 103 + distance);
            r.rts.camera.lookAt(102.5, 0.9, 103);
          } else {
            r.rts.jumpTo(102.5, 103);
            r.rts.distance = r.rts.goalDistance = distance;
            r.rts.update(0);
          }
          r.renderer.render(r.scene, r.rts.camera);
          return r.canvas.toDataURL("image/png");
        },
        { label, distance },
      );
      await writeFile(info.outputPath(`group-${label}.png`), Buffer.from(data.split(",")[1], "base64"));
    }
    await page.evaluate(async () => {
      await (window as any).__afterfall.save();
    });
    await page.reload();
    await page.getByTestId("continue").click();
    await page.waitForFunction(() => (window as any).__afterfall.renderer.unitParts.length);
    const restored = await page.evaluate((ids) => {
      const g = (window as any).__afterfall;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      return ids.map((id: number) => ({ present: g.sim.state.entities.has(id), portrait: g.renderer.survivorPortrait(id) }));
    }, result.ids);
    expect(restored.every((e: any) => e.present)).toBe(true);
    expect(restored.map((e: any) => e.portrait)).toEqual(result.portraits);
    expect(errors).toEqual([]);
  });
}
