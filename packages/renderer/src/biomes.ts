import { cityBiome, type Biome, type CityMap } from "@afterfall/world";

/** Cosmetic knobs only. Existing meshes suggest broad vegetation forms, not regional species. */
export interface BiomeVisuals {
  /** Dry sediment coverage and persistent dampness of reclaimed margins. */
  sediment: number;
  dampness: number;
  ground: number;
  urbanGround: number;
  park: number;
  soil: number;
  moss: number;
  straw: number;
  grassGreen: number;
  grassStraw: number;
  foliageTint: number;
  growth: number;
  grassDry: number;
  treeScale: number;
  parkSpacing: number;
  deadEvery: number;
  spreadingEvery: number;
}

export const BIOME_VISUALS: Record<Biome, BiomeVisuals> = {
  "tropical-humid": {
    sediment: 0.08,
    dampness: 0.85,
    ground: 0x91b391,
    urbanGround: 0x677362,
    park: 0x90b78a,
    soil: 0x453c31,
    moss: 0x365431,
    straw: 0x6b7943,
    grassGreen: 0x3d6b35,
    grassStraw: 0x77904d,
    foliageTint: 0xc4ffd0,
    growth: 1.12,
    grassDry: 0,
    treeScale: 1.12,
    parkSpacing: 6,
    deadEvery: 13,
    spreadingEvery: 5,
  },
  "tropical-seasonal": {
    sediment: 0.55,
    dampness: 0.25,
    ground: 0xd0b78c,
    urbanGround: 0x8a7962,
    park: 0xc6b887,
    soil: 0x79533c,
    moss: 0x626030,
    straw: 0x95804d,
    grassGreen: 0x6b7139,
    grassStraw: 0xac9455,
    foliageTint: 0xffe0a8,
    growth: 0.88,
    grassDry: 0.58,
    treeScale: 0.95,
    parkSpacing: 7.5,
    deadEvery: 9,
    spreadingEvery: 2,
  },
  temperate: {
    sediment: 0.2,
    dampness: 0.45,
    ground: 0xd8c3ff,
    urbanGround: 0x77736b,
    park: 0xffffff,
    soil: 0x52462f,
    moss: 0x45502a,
    straw: 0x736a42,
    grassGreen: 0x56652b,
    grassStraw: 0x8a7c48,
    foliageTint: 0xffffff,
    growth: 1,
    grassDry: 0.2,
    treeScale: 1,
    parkSpacing: 6.5,
    deadEvery: 7,
    spreadingEvery: 3,
  },
  cold: {
    sediment: 0.15,
    dampness: 0.35,
    ground: 0xb0bfc0,
    urbanGround: 0x778184,
    park: 0x9aafaa,
    soil: 0x53565a,
    moss: 0x4d5c50,
    straw: 0x7f8270,
    grassGreen: 0x4f685c,
    grassStraw: 0x929485,
    foliageTint: 0xb6cbd4,
    growth: 0.72,
    grassDry: 0.35,
    treeScale: 0.8,
    parkSpacing: 8,
    deadEvery: 4,
    spreadingEvery: 6,
  },
  snow: {
    sediment: 0.2,
    dampness: 0.2,
    ground: 0xb9c4cb,
    urbanGround: 0x88949c,
    park: 0xb2c1c7,
    soil: 0x55565a,
    moss: 0x66736b,
    straw: 0x999a90,
    grassGreen: 0x80938b,
    grassStraw: 0xb2b2a4,
    foliageTint: 0xb0c6cd,
    growth: 0.48,
    grassDry: 0.65,
    treeScale: 0.8,
    parkSpacing: 8,
    deadEvery: 3,
    spreadingEvery: 6,
  },
  arid: {
    sediment: 0.9,
    dampness: 0,
    ground: 0xa47e60,
    urbanGround: 0xa47e60,
    park: 0xc6bc90,
    soil: 0xad9273,
    moss: 0x7b6d50,
    straw: 0x9d885c,
    grassGreen: 0x7e8150,
    grassStraw: 0xb7a06d,
    foliageTint: 0xe4d3ac,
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
