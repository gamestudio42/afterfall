import { expect, it } from "vitest";
import { BIOMES, generateCity } from "@afterfall/world";
import { biomeVisuals } from "../src/biomes";
import { buildReclamation, inBuilding, inWater } from "../src/reclamation";
import { GRASS_CAP, placeGrass } from "../src/grass";
import { placeVegetation, VEGETATION_CAP } from "../src/vegetation";

it("makes each biome distinct and deterministic without obstructing water, buildings or doors", () => {
  const city = generateCity({ seed: 4242 });
  const densities: number[] = [];
  for (const biome of BIOMES) {
    const map = { ...city, biome };
    const field = buildReclamation(map);
    const grass = placeGrass(map, field);
    const plants = placeVegetation(map, field);
    expect(plants).toEqual(placeVegetation(map, field));
    expect(grass).toEqual(placeGrass(map, field));
    expect(grass.length).toBeLessThanOrEqual(GRASS_CAP);
    expect(plants.length).toBeLessThanOrEqual(VEGETATION_CAP);
    expect(plants.length).toBeGreaterThan(0);
    expect(grass.every((t) => t.dry >= biomeVisuals(map).grassDry && t.dry <= 1)).toBe(true);
    expect(grass.every((t) => !inBuilding(field, t.x, t.z) && !inWater(field, t.x, t.z))).toBe(true);
    expect(
      grass.every((t) => city.buildings.every((b) => Math.abs(b.entrance.x - t.x) >= 2.8 || Math.abs(b.entrance.y - t.z) >= 2.8)),
    ).toBe(true);
    densities.push(field.growth.reduce((n, v) => n + v, 0));
  }
  expect(new Set(densities).size).toBe(BIOMES.length);
});
