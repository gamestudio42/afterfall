import type * as THREE from "three";

export const HAIR_STYLES = ["hair_crop", "hair_swept", "hair_tied"] as const;
export const OUTFITS = ["field", "scout", "utility"] as const;
export interface CharacterAppearance {
  /** Authored volume and facial offsets; skeleton lengths stay unchanged. */
  body: number;
  face: number;
  hair: (typeof HAIR_STYLES)[number];
  outfit: (typeof OUTFITS)[number];
}

function variant(id: number, salt: number): number {
  let h = Math.imul(id ^ salt, 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (((h ^ (h >>> 16)) >>> 0) % 3) - 1;
}

/** Saved entity IDs keep a person's appearance through selection, loading and death. */
export function characterAppearance(id: number): CharacterAppearance {
  return { body: variant(id, 17), face: variant(id, 53), hair: HAIR_STYLES[id % HAIR_STYLES.length], outfit: OUTFITS[variant(id, 97) + 1] };
}

export function appearancePartVisible(name: string, appearance: CharacterAppearance): boolean {
  if (name.startsWith("hair_")) return name === appearance.hair;
  return !name.startsWith("outfit_") || name.startsWith(`outfit_${appearance.outfit}_`);
}

export function characterMaterialFamily(name: string): string {
  return name.startsWith("hair_") ? "hair" : name.startsWith("outfit_") ? name.split("_")[2] : name;
}

/** Authored anatomy varies by threat; joint locations and gameplay sizes stay fixed. */
export function infectedShape(kind: string | undefined): number {
  return kind === "brute" ? 1 : kind === "runner" ? -1 : 0;
}

/** The portrait uses the same authored offsets that the world shader applies before skinning. */
export function appearanceGeometry(source: THREE.BufferGeometry, appearance: CharacterAppearance): THREE.BufferGeometry {
  const geometry = source.clone();
  const position = geometry.getAttribute("position");
  const body = geometry.getAttribute("bodyOffset");
  const face = geometry.getAttribute("faceOffset");
  if (body && face) {
    for (let i = 0; i < position.count; i++) {
      position.setXYZ(
        i,
        position.getX(i) + body.getX(i) * appearance.body + face.getX(i) * appearance.face,
        position.getY(i) + body.getY(i) * appearance.body + face.getY(i) * appearance.face,
        position.getZ(i) + body.getZ(i) * appearance.body + face.getZ(i) * appearance.face,
      );
    }
    position.needsUpdate = true;
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
