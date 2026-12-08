import { expect, it } from "vitest";
import { BIOMES, cityFromOverpass, generateCity, generateVariedCity } from "@afterfall/world";
import { createSimulation, deserialize, serialize, stateHash } from "../src";
import { FIXTURE_CENTER, syntheticOverpass } from "../../world/tests/fixtures/osm";
import { pickBase } from "./autoplay";

it("keeps simulation identical across visual biomes and preserves classic overrides through saves", () => {
  const city = generateCity({ seed: 4242 });
  const baseline = createSimulation({ seed: city.seed });
  baseline.enqueue({ type: "setBase", building: pickBase(baseline) });
  baseline.runTicks(1500);
  const hashes: string[] = [stateHash(baseline)];
  const legacy = deserialize(serialize(baseline, "legacy"));
  expect(legacy.city.biome).toBeUndefined();
  expect(stateHash(legacy)).toBe(stateHash(baseline));
  for (const biome of BIOMES) {
    const sim = createSimulation({ seed: city.seed, map: { ...city, biome } });
    sim.enqueue({ type: "setBase", building: pickBase(sim) });
    sim.runTicks(1500);
    hashes.push(stateHash(sim));
    const restored = deserialize(serialize(sim, "biome"));
    expect(restored.city.biome).toBe(biome);
    expect(stateHash(restored)).toBe(stateHash(sim));
    sim.runTicks(200);
    restored.runTicks(200);
    expect(stateHash(restored)).toBe(stateHash(sim));
  }
  expect(new Set(hashes).size).toBe(1);
});

it("persists visual overrides in real and varied maps", () => {
  const maps = [
    cityFromOverpass(syntheticOverpass(), { ...FIXTURE_CENTER, size: 480, label: "Fixture" }),
    generateVariedCity(4242, { size: "small" }),
  ];
  for (const map of maps) {
    for (const biome of ["cold", "snow"] as const) {
      const sim = createSimulation({ seed: map.seed, map: { ...map, biome } });
      const restored = deserialize(JSON.stringify(serialize(sim, "biome")));
      expect(restored.city).toEqual(sim.city);
      expect(stateHash(restored)).toBe(stateHash(sim));
    }
  }
});
