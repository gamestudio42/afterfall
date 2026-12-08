import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { tickAt } from "../../packages/shared/src/time";

for (const reference of [false, true]) {
  test(`character direction ${reference ? "reference" : "current"} renders a pair in day and night light`, async ({ page }, info) => {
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
    await page.waitForFunction(() => {
      const r = (window as any).__afterfall.renderer;
      return r.unitParts.length && r.infectedParts.length;
    });
    const setup = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        r = g.renderer,
        s = g.sim;
      cancelAnimationFrame(g.raf);
      g.setSpeed(0);
      s.state.entities.clear();
      const human = s.spawnSurvivor(100, 100);
      human.survivor.manual = true;
      const infected = s.spawnInfected("walker", 102, 100, -1);
      for (const e of [human, infected]) e.transform.heading = Math.PI / 2;
      r.rts.jumpTo(101, 100);
      r.render(0);
      return {
        smooth: r.unitParts.find((m: any) => m.name === "skin").material.flatShading === false,
        normals: !!r.unitParts.find((m: any) => m.name === "skin").geometry.getAttribute("normal"),
        textures: [r.unitParts, r.infectedParts].map((parts: any[]) => {
          const skin = parts.find((m: any) => m.name === "skin");
          const cloth = parts.find((m: any) => m.name === "cloth" || m.name === "outfit_field_cloth");
          return {
            skin: skin.material.map?.image.width ?? 0,
            cloth: cloth.material.map?.image.width ?? 0,
            normal: cloth.material.normalMap?.image.width ?? 0,
            uv: !!cloth.geometry.getAttribute("uv"),
          };
        }),
        portrait: r.survivorPortrait(human.id),
      };
    });
    expect(setup.smooth).toBe(reference);
    expect(setup.normals).toBe(reference);
    expect(setup.textures).toEqual(
      Array(2).fill(reference ? { skin: 512, cloth: 128, normal: 128, uv: true } : { skin: 0, cloth: 0, normal: 0, uv: false }),
    );
    expect(setup.portrait).toMatch(/^data:image\/png;base64,/);
    await writeFile(info.outputPath("portrait.png"), Buffer.from(setup.portrait.split(",")[1], "base64"));
    for (const [light, tick] of [
      ["day", tickAt(1, 12)],
      ["night", tickAt(1, 23)],
    ] as const) {
      for (const view of ["close", "tactical"] as const) {
        const data = await page.evaluate(
          ({ tick, view }) => {
            const g = (window as any).__afterfall,
              r = g.renderer;
            g.sim.state.tick = tick;
            r.render(0);
            // Keep the game's lights and ground; hide buildings and overlays for a matched art study.
            const visible = new Set([...r.unitParts, ...r.infectedParts]);
            for (const o of r.scene.children) if (!o.isLight && !visible.has(o)) o.visible = false;
            r.cityGroup.visible = true;
            r.scene.fog.near = 10000;
            r.scene.fog.far = 20000;
            if (view === "close") {
              r.rts.camera.position.set(102.7, 2.2, 105.6);
              r.rts.camera.lookAt(101, 0.95, 100);
            } else {
              r.rts.distance = r.rts.goalDistance = 40;
              r.rts.update(0);
            }
            r.renderer.render(r.scene, r.rts.camera);
            return r.canvas.toDataURL("image/png");
          },
          { tick, view },
        );
        await writeFile(info.outputPath(`${light}-${view}.png`), Buffer.from(data.split(",")[1], "base64"));
      }
    }
    // A labelled authoring view exposes clothing and packs under a neutral key.
    // Day/night captures above retain the actual game's lighting.
    for (const back of [false, true]) {
      const studio = await page.evaluate((back) => {
        const r = (window as any).__afterfall.renderer;
        r.cityGroup.visible = false;
        r.scene.background.setHex(0x242a31);
        r.scene.environment = null;
        r.sun.position.set(103, 5, back ? 96 : 105);
        r.sun.target.position.set(101, 1, 100);
        r.sun.target.updateMatrixWorld();
        r.sun.color.setHex(0xffead5);
        r.sun.intensity = 3;
        r.hemi.color.setHex(0xc1d2e5);
        r.hemi.groundColor.setHex(0x43413b);
        r.hemi.intensity = 1.4;
        r.renderer.shadowMap.enabled = false;
        r.rts.camera.position.set(back ? 99.7 : 102.3, 1.9, back ? 95.9 : 104.1);
        r.rts.camera.lookAt(101, 0.95, 100);
        r.renderer.render(r.scene, r.rts.camera);
        return r.canvas.toDataURL("image/png");
      }, back);
      await writeFile(info.outputPath(`studio-${back ? "back" : "front"}.png`), Buffer.from(studio.split(",")[1], "base64"));
    }
    // Exercise smooth normals while skinning moves the pair, then verify pause is stable.
    const motion = await page.evaluate(() => {
      const g = (window as any).__afterfall,
        r = g.renderer;
      const initial = Array.from(r.unitBatch.bones.image.data);
      for (let i = 0; i < 10; i++) {
        g.sim.state.tick++;
        for (const e of g.sim.state.entities.values()) {
          e.transform.x += 0.12;
          e.transform.px = e.transform.x;
        }
        r.render(0.1);
      }
      const moving = Array.from(r.unitBatch.bones.image.data);
      r.render(0.1);
      return {
        changed: JSON.stringify(initial) !== JSON.stringify(moving),
        paused: JSON.stringify(moving) === JSON.stringify(Array.from(r.unitBatch.bones.image.data)),
      };
    });
    expect(motion).toEqual({ changed: true, paused: true });
    expect(errors).toEqual([]);
  });
}
