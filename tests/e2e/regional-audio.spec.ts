import { BEDS } from "../../packages/audio/src";
import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import type { Biome } from "../../packages/world/src";

type Win = { __afterfall: any; __afterfallAudio: () => { loaded: number; failed: number; state: string; muted: boolean; volume: number } };
for (const kind of ["generated", "real"] as const) {
  test(`${kind} regional ambience reaches WebAudio and clears when entering winter`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (kind === "real") {
      const { syntheticOverpass, syntheticTerrain } = await import("../../packages/world/tests/fixtures/osm");
      await page.route("**/api/interpreter", (route) =>
        route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(
            decodeURIComponent(route.request().postData() ?? "").includes('"natural"="water"')
              ? { elements: syntheticTerrain() }
              : syntheticOverpass(),
          ),
        }),
      );
      await page.route("**/elevation-tiles-prod/**", (route) => route.abort());
    }
    await page.goto("/");
    await page.getByTestId("new-game").click();
    if (kind === "real") {
      await page.getByTestId("map-real").click();
      await page.getByTestId("start-real").click();
    } else {
      await page.getByTestId("seed").fill("3");
      await page.getByTestId("style-varied").click();
      await page.getByTestId("size-small").click();
      await page.getByTestId("start").click();
    }
    await expect(page.getByTestId("help")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const w = window as unknown as Win;
      return w.__afterfallAudio?.().state === "running" && w.__afterfall.audio.buffers.has("synth:bed:frogs");
    });
    await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      cancelAnimationFrame(g.raf);
    });
    const samples: Record<string, Record<string, number>> = {};
    for (const biome of ["tropical-humid", "arid", "snow", "temperate"] as Biome[]) {
      const result = await page.evaluate((biome) => {
        const g = (window as unknown as Win).__afterfall;
        const layout = JSON.stringify(g.sim.city.buildings);
        g.newGame(g.sim.city.seed, g.sim.city, "varied", "small", biome);
        const reset = g.waterNear === 0 && g.surroundCheckedAt === -Infinity;
        g.sim.state.tick = 15 * 600;
        g.renderer.setWeather("clear", true);
        g.renderer.render(0);
        // Hold the same shoreline and hush state to isolate regional mixing.
        g.waterNear = 0.6;
        g.surroundCheckedAt = performance.now();
        g.ambient.hush = 0;
        g.ambient.untilHush = 999;
        const state = JSON.stringify(g.sim.state);
        const grid = JSON.stringify(Array.from(g.sim.grid.kind));
        g.updateSoundscape(g.sim, g.audioListener(), 0);
        return {
          levels: Object.fromEntries([...g.audio.soundscape].map(([name, bed]: any) => [name, bed.level])),
          reset,
          unchanged:
            state === JSON.stringify(g.sim.state) &&
            grid === JSON.stringify(Array.from(g.sim.grid.kind)) &&
            layout === JSON.stringify(g.sim.city.buildings),
          failed: (window as unknown as Win).__afterfallAudio().failed,
        };
      }, biome);
      expect(result.reset).toBe(true);
      expect(result.unchanged).toBe(true);
      expect(result.failed).toBe(0);
      samples[biome] = result.levels;
    }
    expect(samples["tropical-humid"].crickets).toBeGreaterThan(samples.arid.crickets);
    expect(samples["tropical-humid"].frogs).toBeGreaterThan(samples.arid.frogs);
    expect(samples.snow.crickets).toBe(0);
    expect(samples.snow.frogs).toBe(0);
    expect(samples.temperate.crickets).toBeGreaterThan(0);
    expect(samples.temperate.frogs).toBeGreaterThan(0);
    expect(samples.snow.wind).toBe(samples.temperate.wind);
    const day = await page.evaluate(() => {
      const g = (window as unknown as Win).__afterfall;
      g.sim.state.tick = 5 * 600;
      g.updateSoundscape(g.sim, g.audioListener(), 0);
      g.audio.playAt("moan", 10, 0);
      return {
        crickets: g.audio.soundscape.get("crickets").level,
        frogs: g.audio.soundscape.get("frogs").level,
        moans: g.audio.stats.played.moan,
      };
    });
    expect(day.crickets).toBe(0);
    expect(day.frogs).toBe(0);
    expect(day.moans).toBeGreaterThan(0);
    // Render the shipped buffers through the actual director, including its fade.
    // WAV artifacts let reviewers audition the two isolated ambience mixes.
    if (kind === "generated")
      for (const biome of ["tropical-humid", "snow"]) {
        const pcm = await page.evaluate(
          async (gains) => {
            const g = (window as unknown as Win).__afterfall;
            const ctx = new OfflineAudioContext(1, 44100 * 4, 44100);
            const mix = new g.audio.constructor(ctx);
            mix.setBuffers(Object.fromEntries(g.audio.buffers));
            mix.setSoundscape(gains);
            const buffer = await ctx.startRendering();
            return Array.from(buffer.getChannelData(0));
          },
          Object.fromEntries((["crickets", "frogs", "wind"] as const).map((name) => [name, samples[biome][name] / BEDS[name].gain])),
        );
        const peak = pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        const rms = Math.sqrt(pcm.reduce((n, v) => n + v * v, 0) / pcm.length);
        expect(peak).toBeLessThan(1);
        expect(rms).toBeGreaterThan(0.0001);
        const wav = Buffer.alloc(44 + pcm.length * 2);
        wav.write("RIFF", 0);
        wav.writeUInt32LE(wav.length - 8, 4);
        wav.write("WAVEfmt ", 8);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(44100, 24);
        wav.writeUInt32LE(88200, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write("data", 36);
        wav.writeUInt32LE(pcm.length * 2, 40);
        pcm.forEach((v, i) => wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
        await writeFile(info.outputPath(`${biome}-night.wav`), wav);
        console.log("REGIONAL AUDIO", { biome, peak, rms });
      }
    await page.getByTestId("mute").click();
    expect(await page.evaluate(() => (window as unknown as Win).__afterfallAudio().muted)).toBe(true);
    await page.getByTestId("volume").fill("30");
    expect(await page.evaluate(() => (window as unknown as Win).__afterfallAudio().volume)).toBeCloseTo(0.3);
    expect(errors).toEqual([]);
  });
}
