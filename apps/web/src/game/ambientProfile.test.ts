import { expect, it } from "vitest";
import { BIOMES } from "@afterfall/world";
import { AMBIENT_PROFILES } from "./ambientProfile";

it("covers every biome with bounded wildlife levels and a quiet winter", () => {
  expect(Object.keys(AMBIENT_PROFILES).sort()).toEqual([...BIOMES].sort());
  for (const profile of Object.values(AMBIENT_PROFILES))
    for (const level of Object.values(profile)) {
      expect(level).toBeGreaterThanOrEqual(0);
      expect(level).toBeLessThanOrEqual(1.2);
    }
  expect(AMBIENT_PROFILES.snow.insects).toBe(0);
  expect(AMBIENT_PROFILES.snow.amphibians).toBe(0);
  expect(AMBIENT_PROFILES.arid.amphibians).toBeLessThan(AMBIENT_PROFILES.cold.amphibians);
  expect(AMBIENT_PROFILES.cold.amphibians).toBeLessThan(AMBIENT_PROFILES.temperate.amphibians);
  expect(AMBIENT_PROFILES["tropical-humid"].insects).toBeGreaterThan(AMBIENT_PROFILES.arid.insects);
});
