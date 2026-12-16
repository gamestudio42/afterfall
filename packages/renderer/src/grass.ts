import { foliageWind } from "./foliageWind";
import { biomeVisuals } from "./biomes";
import * as THREE from "three";
import { heightAt, type CityMap } from "@afterfall/world";
import { deriveSeed } from "@afterfall/shared";
import { growthAt, hash2, inBuilding, inWater, onRoad, type ReclamationField } from "./reclamation";

/** One clump of tall grass and weeds. */
export interface Tuft {
  x: number;
  z: number;
  /** Height in metres. */
  height: number;
  yaw: number;
  /** 0 green, 1 straw. */
  dry: number;
  shade: number;
}

/** Instances at most: 80 k triangles, alpha-tested. */
export const GRASS_CAP = 10000;
/** Spacing of the scatter grid, in metres. */
const STEP = 1.35;
/** Height of every tuft's root: the top of a block's sidewalk (cityMeshes.ts) and a centimetre over. */
export const ROOT_Y = 0.07;
/** Doors stay clear, so an entrance reads from the RTS camera and a click finds it. */
const DOOR_CLEAR = 2.8;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Tall grass where the reclamation field says growth has taken: thick against walls
 * and park edges, a fringe in the gutter, none in the middle of the carriageway. It is
 * cosmetic: it never blocks movement or building, and stays below a survivor's waist.
 */
export function placeGrass(city: CityMap, field: ReclamationField, density = 1): Tuft[] {
  const out: Tuft[] = [];
  const profile = biomeVisuals(city);
  const seed = deriveSeed(city.seed >>> 0, "grass");
  const doors = city.buildings.map((b) => b.entrance);
  const nearDoor = (x: number, z: number) => doors.some((d) => Math.abs(d.x - x) < DOOR_CLEAR && Math.abs(d.y - z) < DOOR_CLEAR);
  const cols = Math.ceil(city.width / STEP),
    rows = Math.ceil(city.height / STEP);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + hash2(c, r, seed)) * STEP;
      const z = (r + hash2(c, r, seed + 1)) * STEP;
      const g = growthAt(field, x, z);
      const road = onRoad(field, x, z);
      // Asphalt only gives way at its edges, so tufts there need a stronger field.
      const chance = road ? smooth(0.58, 0.9, g) * 0.7 : smooth(0.5, 0.85, g) * 0.92;
      if (hash2(c, r, seed + 2) >= chance * density) continue;
      if (inWater(field, x, z)) continue;
      if (inBuilding(field, x, z) || inBuilding(field, x + 0.5, z) || inBuilding(field, x - 0.5, z)) continue;
      if (inBuilding(field, x, z + 0.5) || inBuilding(field, x, z - 0.5) || nearDoor(x, z)) continue;
      const h = hash2(c, r, seed + 3);
      out.push({
        x,
        z,
        height: (0.3 + 0.7 * h) * (0.55 + 0.5 * g) * (road ? 0.7 : 1),
        yaw: hash2(c, r, seed + 4) * Math.PI,
        dry:
          profile.grassDry +
          (1 - profile.grassDry) * 0.65 * smooth(0.3, 0.8, hash2(Math.floor(c / 6), Math.floor(r / 6), seed + 5) * 0.7 + h * 0.3),
        shade: 0.78 + hash2(c, r, seed + 6) * 0.3,
      });
    }
  // Over budget, thin evenly: stopping the scan at the cap left the far rows bare.
  if (out.length <= GRASS_CAP) return out;
  const keep = GRASS_CAP / out.length;
  const thinned = out.filter((t, i) => hash2(i, 7, seed) < keep);
  return thinned.length > GRASS_CAP ? thinned.slice(0, GRASS_CAP) : thinned;
}

/** Four padded blade silhouettes in one 128 px atlas; alphaMap reads green. */
function bladeMask(): THREE.DataTexture {
  const tile = 64,
    size = tile * 2;
  const data = new Uint8Array(size * size * 4);
  let s = 7;
  const rand = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let variant = 0; variant < 4; variant++) {
    const x0 = (variant % 2) * tile,
      y0 = Math.floor(variant / 2) * tile;
    for (let b = 0; b < 11 + variant * 2; b++) {
      // Narrow, curved blades leave air between their tips. The centred bases
      // keep a solid root without turning the card's entire foot into a stripe.
      const base = tile / 2 + (rand() - 0.5) * 36;
      const lean = (base - tile / 2) * 0.4 + (rand() - 0.5) * 28;
      const top = 0.55 + rand() * 0.4;
      const width = 1 + rand() * 0.8;
      for (let y = 1; y < tile - 2; y++) {
        const v = y / (tile - 1);
        if (v > top) break;
        const k = v / top;
        const cx = base + lean * (0.3 * k + 0.7 * k * k);
        const half = width * (1 - k) + 0.15;
        for (let x = Math.floor(cx - half - 0.5); x <= Math.ceil(cx + half + 0.5); x++) {
          if (x < 2 || x >= tile - 2) continue;
          const coverage = Math.max(0, Math.min(1, half + 0.5 - Math.abs(x - cx)));
          const i = ((y0 + y) * size + x0 + x) * 4;
          const value = Math.max(data[i], Math.round(coverage * 255));
          data[i] = data[i + 1] = data[i + 2] = data[i + 3] = value;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Four unequal cards around a shared root. Modest, irregular lean keeps them
 * readable from above without making a flat, four-pointed star on every patch.
 */
function tuftGeometry(): THREE.BufferGeometry {
  const parts: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  const cards = [
    { angle: 0.15, tilt: 0.28, height: 1, halfWidth: 0.62, tip: 0.84 },
    { angle: 1.72, tilt: 0.48, height: 0.78, halfWidth: 0.49, tip: 0.78 },
    { angle: 3.51, tilt: 0.39, height: 0.92, halfWidth: 0.57, tip: 0.88 },
    { angle: 5.4, tilt: 0.57, height: 0.67, halfWidth: 0.46, tip: 0.81 },
  ];
  cards.forEach((card, k) => {
    const a = card.angle;
    const ox = Math.cos(a),
      oz = Math.sin(a);
    // Card spans sideways (perpendicular to its lean), leans outward along (ox, oz).
    const sx = -oz * card.halfWidth,
      sz = ox * card.halfWidth;
    const tx = ox * Math.sin(card.tilt) * card.height,
      ty = Math.cos(card.tilt) * card.height,
      tz = oz * Math.sin(card.tilt) * card.height;
    const o = parts.length / 3;
    parts.push(-sx, 0, -sz, sx, 0, sz, sx * 0.75 + tx, ty, sz * 0.75 + tz, -sx * 0.75 + tx, ty, -sz * 0.75 + tz);
    const u = (k % 2) * 0.5,
      v = Math.floor(k / 2) * 0.5,
      inset = 0.5 / 128;
    uvs.push(u + inset, v + inset, u + 0.5 - inset, v + inset, u + 0.5 - inset, v + 0.5 - inset, u + inset, v + 0.5 - inset);
    colors.push(0.42, 0.42, 0.42, 0.42, 0.42, 0.42, card.tip, card.tip, card.tip, card.tip, card.tip, card.tip);
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // Normals point up: lit like the ground under them instead of flashing as the cards turn.
  const normals = new Float32Array(parts.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setIndex(index);
  return g;
}

/** The tall-grass layer: one instanced draw, swaying with the same wind as the trees. */
export class Grass {
  readonly mesh: THREE.InstancedMesh;
  private readonly wind = { time: { value: 0 }, strength: { value: 0.75 } };
  private readonly mask: THREE.DataTexture;
  /** `density` below 1 thins the layer, for software rasterisers where overdraw is the frame. */
  constructor(city: CityMap, field: ReclamationField, density = 1) {
    const tufts = placeGrass(city, field, density);
    this.mask = bladeMask();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
      alphaMap: this.mask,
      alphaTest: 0.45,
    });
    // Both sides represent the same upward-lit clump. Three normally reverses
    // back-face normals, which turns the upright cards black from some headings.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\nnormal *= faceDirection;",
      );
    };
    material.customProgramCacheKey = () => "grass-upward-light-v1";
    foliageWind(material, this.wind, "grass");
    this.mesh = new THREE.InstancedMesh(tuftGeometry(), material, Math.max(1, tufts.length));
    this.mesh.name = "reclaim-grass";
    this.mesh.count = tufts.length;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      v = new THREE.Vector3(),
      s = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      color = new THREE.Color();
    const profile = biomeVisuals(city);
    const green = new THREE.Color(profile.grassGreen),
      straw = new THREE.Color(profile.grassStraw);
    tufts.forEach((t, i) => {
      // Equal X/Z scale preserves the wind's world-axis transform. Width varies
      // independently of height without moving roots or changing the scatter.
      const width = (1 + t.height * 0.6) * (0.85 + hash2(i, 13, city.seed) * 0.3);
      // Rooted at the sidewalk's height. Rooted below it, the foot of every card is buried
      // and, the cards leaning outward, the clump shows a square of bare ground at its
      // heart, outlined by the dark feet: the "strokes" seen under a low sun. A park is
      // 1 cm higher and asphalt 4 cm lower, where the clear foot rows of the mask hide the gap.
      m.compose(v.set(t.x, ROOT_Y + heightAt(city.terrain, t.x, t.z), t.z), q.setFromAxisAngle(up, t.yaw), s.set(width, t.height, width));
      this.mesh.setMatrixAt(i, m);
      this.mesh.setColorAt(i, color.copy(green).lerp(straw, t.dry).multiplyScalar(t.shade));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(time: number, strength = 0.75): void {
    this.wind.time.value = time;
    this.wind.strength.value = strength;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mask.dispose();
    this.mesh.dispose();
  }
}
