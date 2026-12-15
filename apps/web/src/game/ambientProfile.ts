import type { AmbientInput } from "@afterfall/audio";
import type { Biome } from "@afterfall/world";

/** Art presets, not local species or live seasonal activity. */
export const AMBIENT_PROFILES: Record<Biome, Required<Pick<AmbientInput, "wildlife" | "insects" | "amphibians">>> = {
  "tropical-humid": { wildlife: 1.2, insects: 1.1, amphibians: 1.2 },
  "tropical-seasonal": { wildlife: 1, insects: 0.75, amphibians: 0.65 },
  temperate: { wildlife: 1, insects: 1, amphibians: 1 },
  cold: { wildlife: 0.25, insects: 0.12, amphibians: 0.08 },
  snow: { wildlife: 0.2, insects: 0, amphibians: 0 },
  arid: { wildlife: 0.35, insects: 0.25, amphibians: 0.05 },
};
