import { cityBiome, type Biome, type CityMap } from "@afterfall/world";

/** Art-directed water colours in linear RGB, not a water-quality simulation. */
export interface WaterPalette {
  shallow: [number, number, number];
  deep: [number, number, number];
  edge: [number, number, number];
  /** Bank masonry in sRGB hexadecimal. */
  stone: number;
}

/** Cosmetic knobs only. Existing meshes suggest broad vegetation forms, not regional species. */
export interface BiomeVisuals {
  water: WaterPalette;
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
    water: { shallow: [0.1, 0.135, 0.075], deep: [0.035, 0.085, 0.075], edge: [0.22, 0.255, 0.18], stone: 0x686e62 },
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
    water: { shallow: [0.18, 0.16, 0.09], deep: [0.085, 0.095, 0.065], edge: [0.3, 0.28, 0.21], stone: 0x80745f },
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
    water: { shallow: [0.12, 0.15, 0.12], deep: [0.045, 0.1, 0.11], edge: [0.26, 0.28, 0.25], stone: 0x7d7a72 },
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
    water: { shallow: [0.145, 0.185, 0.2], deep: [0.065, 0.12, 0.16], edge: [0.3, 0.34, 0.36], stone: 0x737f85 },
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
    water: { shallow: [0.15, 0.18, 0.21], deep: [0.055, 0.1, 0.145], edge: [0.34, 0.38, 0.4], stone: 0x77838b },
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
    water: { shallow: [0.23, 0.18, 0.11], deep: [0.105, 0.13, 0.13], edge: [0.34, 0.3, 0.22], stone: 0x9b8769 },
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
