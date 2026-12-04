import { describe, expect, it } from "vitest";
import { BIOMES, biomeAt, cityBiome, cityFromOverpass, generateCity, generatedBiome, generateVariedCity } from "../src";
import { FIXTURE_CENTER, syntheticOverpass } from "./fixtures/osm";

describe("visual biome selection", () => {
  it("uses coarse latitude bands and the existing desert fallback", () => {
    expect(biomeAt(-3.1, -60)).toBe("tropical-humid");
    expect(biomeAt(-23.55, -46.63)).toBe("tropical-seasonal");
    expect(biomeAt(48.85, 2.35)).toBe("temperate");
    expect(biomeAt(60.17, 24.94)).toBe("cold");
    expect(biomeAt(30.32, 35.45)).toBe("arid");
    expect(biomeAt(NaN, 0)).toBe("temperate");
  });

  it("imports metadata, resolves old caches and lets an explicit choice override legacy climate", () => {
    const imported = cityFromOverpass(syntheticOverpass(), { ...FIXTURE_CENTER, size: 480, label: "Fixture" });
    expect(imported.biome).toBe("tropical-seasonal");
    expect(cityBiome({ ...imported, biome: undefined })).toBe(imported.biome);
    expect(cityBiome({ ...imported, climate: "arid", biome: "cold" })).toBe("cold");
    expect(cityBiome({ ...imported, source: undefined, biome: undefined, climate: "arid" })).toBe("arid");
    expect(cityBiome(generateCity({ seed: 42 }))).toBe("temperate");
  });

  it("chooses reproducibly without changing any generated geometry or gameplay data", () => {
    const original = generateVariedCity(4242, { size: "small" });
    expect(original.biome).toBe(generatedBiome(4242));
    const { biome: _biome, ...layout } = original;
    for (const biome of BIOMES) {
      const candidate = generateVariedCity(4242, { size: "small", biome });
      expect(candidate.biome).toBe(biome);
      expect({ ...candidate, biome: undefined }).toEqual({ ...layout, biome: undefined });
    }
    expect(new Set(Array.from({ length: 100 }, (_, seed) => generatedBiome(seed))).size).toBe(BIOMES.length);
  });
});
