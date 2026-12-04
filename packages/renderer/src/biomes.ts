import { cityBiome, type Biome, type CityMap } from "@afterfall/world";

/** Cosmetic knobs only. Existing meshes suggest broad vegetation forms, not regional species. */
export interface BiomeVisuals {
  ground: number;
  urbanGround: number;
  park: number;
  growth: number;
  grassDry: number;
  treeScale: number;
  parkSpacing: number;
  deadEvery: number;
  spreadingEvery: number;
}

export const BIOME_VISUALS: Record<Biome, BiomeVisuals> = {
  "tropical-humid": {
    ground: 0x91b391,
    urbanGround: 0x677362,
    park: 0x90b78a,
    growth: 1.12,
    grassDry: 0,
    treeScale: 1.12,
    parkSpacing: 6,
    deadEvery: 13,
    spreadingEvery: 5,
  },
  "tropical-seasonal": {
    ground: 0xd0b78c,
    urbanGround: 0x8a7962,
    park: 0xc6b887,
    growth: 0.88,
    grassDry: 0.58,
    treeScale: 0.95,
    parkSpacing: 7.5,
    deadEvery: 9,
    spreadingEvery: 2,
  },
  temperate: {
    ground: 0xd8c3ff,
    urbanGround: 0x77736b,
    park: 0xffffff,
    growth: 1,
    grassDry: 0.2,
    treeScale: 1,
    parkSpacing: 6.5,
    deadEvery: 7,
    spreadingEvery: 3,
  },
  cold: {
    ground: 0xb0bfc0,
    urbanGround: 0x778184,
    park: 0x9aafaa,
    growth: 0.72,
    grassDry: 0.35,
    treeScale: 0.8,
    parkSpacing: 8,
    deadEvery: 4,
    spreadingEvery: 6,
  },
  arid: {
    ground: 0xa47e60,
    urbanGround: 0xa47e60,
    park: 0xc6bc90,
    growth: 0.4,
    grassDry: 1,
    treeScale: 0.75,
    parkSpacing: 10,
    deadEvery: 5,
    spreadingEvery: 2,
  },
};

export function biomeVisuals(city: CityMap): BiomeVisuals {
  return BIOME_VISUALS[cityBiome(city)];
}
