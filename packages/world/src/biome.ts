import { deriveSeed } from "@afterfall/shared";
import type { CityMap } from "./city";
import { climateAt } from "./climate";

/** Presentation categories, not simulation climate or a scientific biome map. */
export const BIOMES = ["tropical-humid", "tropical-seasonal", "temperate", "cold", "arid", "snow"] as const;
export type Biome = (typeof BIOMES)[number];
export type BiomeChoice = Biome | "auto";

export function isBiome(value: unknown): value is Biome {
  return typeof value === "string" && (BIOMES as readonly string[]).includes(value);
}

/** Coarse offline fallback. Local elevation, rain shadows and seasons are not inferred. */
export function biomeAt(lat: number, lon: number): Biome {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return "temperate";
  if (climateAt(lat, lon) === "arid") return "arid";
  const latitude = Math.abs(lat);
  // A stylized winter default at polar latitudes, not live snow or seasonal data.
  if (latitude >= 66) return "snow";
  if (latitude >= 55) return "cold";
  if (latitude <= 10) return "tropical-humid";
  if (latitude <= 26) return "tropical-seasonal";
  return "temperate";
}

/** Separate hash: selecting a look must never consume the city's gameplay RNG. */
export function generatedBiome(seed: number): Biome {
  // Preserve the established five-way selection. Only a subset of new cold
  // cities gains the winter presentation; saved explicit biomes stay unchanged.
  const base = BIOMES[deriveSeed(seed >>> 0, "visual-biome:v1") % 5];
  return base === "cold" && deriveSeed(seed >>> 0, "visual-snow:v1") % 2 === 0 ? "snow" : base;
}

/** Old generated saves retain their temperate look; old real maps can use their coordinates. */
export function cityBiome(city: CityMap): Biome {
  if (isBiome(city.biome)) return city.biome;
  if (city.climate === "arid") return "arid";
  if (city.source) return biomeAt(city.source.lat, city.source.lon);
  return "temperate";
}
