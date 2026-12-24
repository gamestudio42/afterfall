import { snowSurface } from "./snow";
import { biomeVisuals } from "./biomes";
import { cityBiome } from "@afterfall/world";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { heightAt, type CityMap } from "@afterfall/world";
import { pointInPolygon } from "@afterfall/shared";
import { drape, groundGrid, tileMesh } from "./terrainMesh";
import { OUTSKIRTS_FAR, outskirtStreets, type OutskirtStreet } from "./sky";
import { buildRailCrossings } from "./railCrossings";
import { buildMonuments } from "./monuments";
import { buildReclamation, reclaimSurface, reclaimUniforms, reclamationTexture, type ReclamationField } from "./reclamation";
import { bridgeGeometry, quayGeometry, shoreTexture, waterLevel, waterMaterial, WATER_DEPTH, type WaterWeather } from "./water";

/** Side of the square tiles a city's ground is cut into for culling, in metres. */
const GROUND_TILE = 160;
/** Maps up to this side square keep their ground whole: the camera sees most of it anyway. */
const TILE_FROM = 600;

function plane(x: number, z: number, w: number, d: number, y: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x + w / 2, y, z + d / 2);
  return g;
}

/**
 * The map with the city drawn round it folded in: its streets, parks, bridges and (for the
 * reclamation field, which reads their footprints) its buildings. Only for drawing: the
 * buildings' indices past the map's are not the simulation's.
 */
export function withDecor(city: CityMap): CityMap {
  const d = city.decor;
  if (!d) return city;
  return {
    ...city,
    roads: [...city.roads, ...d.roads],
    parks: [...city.parks, ...d.parks],
    bridges: [...(city.bridges ?? []), ...d.bridges],
    buildings: [...city.buildings, ...d.buildings],
  };
}

/**
 * A street's centre line carried out of the map to the end of the outskirts, from a metre
 * inside the edge so it joins the street on the map, in 10 m steps the relief can drape.
 */
function outwardPath(s: OutskirtStreet): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let t = -1; t <= OUTSKIRTS_FAR + 40; t += 10) out.push({ x: s.x + s.dx * t, y: s.z + s.dz * t });
  return out;
}

/** A flat strip along a center line, with round joints, for imported roads. */
function ribbon(path: { x: number; y: number }[], width: number, y: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.05) continue;
    const g = new THREE.PlaneGeometry(len, width);
    g.rotateX(-Math.PI / 2);
    g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
    g.translate((a.x + b.x) / 2, y, (a.y + b.y) / 2);
    out.push(g);
  }
  for (const p of path) {
    const c = new THREE.CircleGeometry(width / 2, 12);
    c.rotateX(-Math.PI / 2);
    c.translate(p.x, y, p.y);
    out.push(c);
  }
  return out;
}

/**
 * The sidewalk of an imported road, as two strips beside it instead of one wide strip
 * under it. A strip under the road shares its plane within a few millimetres, and at a
 * distance the depth buffer cannot separate them: the light ribbon striped through the
 * asphalt and shimmered as the camera moved (playtest video). Removing the overlap makes
 * the question moot, whatever the camera distance.
 */
export function sidewalk(path: { x: number; y: number }[], roadWidth: number, width: number, y: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.05) continue;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    for (const side of [-1, 1]) {
      const off = side * (roadWidth / 2 + width / 2);
      const g = new THREE.PlaneGeometry(len + width, width);
      g.rotateX(-Math.PI / 2);
      g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
      g.translate((a.x + b.x) / 2 + nx * off, y, (a.y + b.y) / 2 + ny * off);
      out.push(g);
    }
  }
  return out;
}

/** Water: an outline with its islands cut out, drawn flat. */
function waterArea(poly: { x: number; y: number }[], holes: { x: number; y: number }[][], y: number): THREE.BufferGeometry {
  const flip = (p: { x: number; y: number }) => new THREE.Vector2(p.x, -p.y);
  const shape = new THREE.Shape(poly.map(flip));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(flip)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** A railway: gravel bed, sleepers across it and two steel rails, as three merged meshes. */
function railway(path: { x: number; y: number }[]): {
  bed: THREE.BufferGeometry[];
  sleepers: THREE.BufferGeometry[];
  steel: THREE.BufferGeometry[];
} {
  const bed: THREE.BufferGeometry[] = [];
  const sleepers: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const strip = (len: number, w: number, y: number, ang: number, cx: number, cz: number) => {
    const g = new THREE.PlaneGeometry(len, w);
    g.rotateX(-Math.PI / 2);
    g.rotateY(-ang);
    g.translate(cx, y, cz);
    return g;
  };
  let carried = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.05) continue;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const ux = (b.x - a.x) / len;
    const uz = (b.y - a.y) / len;
    bed.push(strip(len, 3.6, 0.012, ang, (a.x + b.x) / 2, (a.y + b.y) / 2));
    for (const side of [-0.72, 0.72]) {
      steel.push(strip(len, 0.12, 0.05, ang, (a.x + b.x) / 2 - uz * side, (a.y + b.y) / 2 + ux * side));
    }
    // Sleepers every 0.8 m, carried across the joints so a bend keeps its rhythm.
    for (let d = (0.8 - carried) % 0.8; d < len; d += 0.8) {
      sleepers.push(strip(0.24, 2.5, 0.03, ang, a.x + ux * d, a.y + uz * d));
    }
    carried = (carried + len) % 0.8;
  }
  return { bed, sleepers, steel };
}

/** A flat filled outline (parks of imported maps). */
function flatPolygon(poly: { x: number; y: number }[], y: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, -p.y)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/**
 * Colour each ground material takes once its map arrives. Three multiplies the
 * colour by the map, so keeping the flat colour darkened everything twice: the
 * asphalt landed at sRGB 10 instead of 52 and the roads read as black holes.
 * Each tint is the flat colour divided by the map's mean (in linear light), so
 * a textured surface stays close to its fallback. The grass source retains blue
 * rather than baking yellow into the city; the regional palette supplies dry
 * soil and straw. Paving stays mineral grey under the existing warm daylight.
 */
/**
 * The base of an imported map: worn ground, clearly darker than the sidewalk that runs
 * along each street. It started at the sidewalk's own lightness, which made every open
 * lot read as pavement — buildings looked like they had been built on the road.
 */
export const URBAN_GROUND_TINT = 0x777977;
/** A desert's base: the concrete map tinted to sandstone and dust (Petra, Giza). */
export const ARID_GROUND_TINT = 0xa47e60;

export const TEXTURED_TINT: Record<keyof GroundMaterials, number> = {
  roads: 0xa2a5aa,
  ground: 0xcfc9ef,
  // Blocks wear the sidewalk slabs (mean sRGB 170, 169, 165).
  blocks: 0xd0d3d3,
  // Curbs wear the concrete map and stay a step lighter than the sidewalk.
  curbs: 0xf4feff,
  parks: 0xffffff,
};

/** The sidewalk map is one 3.2 m module of 0.8 m slabs. */
export const SIDEWALK_TILE = 3.2;
/** How far a sidewalk reaches past the road edge on imported maps. */
export const SIDEWALK_WIDTH = 2.6;

/** A second, larger sample breaks up obvious repetition across broad surfaces. */
function layeredSurface(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      #ifdef USE_MAP
        vec2 broadUv = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.173 + vec2(0.37, 0.61);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(map, broadUv).rgb, 0.38);
      #endif`,
    );
  };
  material.customProgramCacheKey = () => "layered-ground-v1";
}
/** Curb: a low lip at the block edge, low enough that feet do not sink in it. */
const CURB_W = 0.3;
const CURB_H = 0.12;

/** Materials the ground is built from, so the art pass can give each a map. */
export interface GroundMaterials {
  ground: THREE.MeshStandardMaterial;
  blocks: THREE.MeshStandardMaterial | null;
  curbs: THREE.MeshStandardMaterial | null;
  roads: THREE.MeshStandardMaterial | null;
  parks: THREE.MeshStandardMaterial | null;
}

/**
 * A curb around a block: a strip on top and the face down to the road, on all
 * four sides. Top at CURB_H, so the block's sidewalk (at 0.06) sits a little
 * below it, which is what makes the edge read from the RTS camera.
 */
export function curbRing(x: number, z: number, w: number, d: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const top = (x0: number, z0: number, ww: number, dd: number) => out.push(plane(x0, z0, ww, dd, CURB_H));
  top(x, z, w, CURB_W);
  top(x, z + d - CURB_W, w, CURB_W);
  top(x, z + CURB_W, CURB_W, d - CURB_W * 2);
  top(x + w - CURB_W, z + CURB_W, CURB_W, d - CURB_W * 2);
  // Outer faces, facing the road.
  const face = (cx: number, cz: number, len: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(len, CURB_H);
    g.rotateY(rotY);
    g.translate(cx, CURB_H / 2, cz);
    out.push(g);
  };
  face(x + w / 2, z, w, Math.PI);
  face(x + w / 2, z + d, w, 0);
  face(x, z + d / 2, d, -Math.PI / 2);
  face(x + w, z + d / 2, d, Math.PI / 2);
  return out;
}

/**
 * Replaces planar UVs with world-space ones, so one tileable texture repeats
 * every `tile` metres across a merged mesh of many differently sized quads.
 */
function worldUv(geo: THREE.BufferGeometry, tile: number): void {
  const pos = geo.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / tile;
    uv[i * 2 + 1] = pos.getZ(i) / tile;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/**
 * Static ground, roads, sidewalks, lane markings and parks.
 *
 * A generated city is blocks with a sidewalk each and grass between them; an imported
 * one has streets and buildings and nothing else, so its base has to be paved — painting
 * it grass turned a dense neighbourhood into a lawn with buildings standing on it.
 */
export function buildCityGround(
  map: CityMap,
  waterWeather?: WaterWeather,
): {
  group: THREE.Group;
  materials: GroundMaterials;
  /** True for an imported map: streets and footprints, no blocks. */
  imported: boolean;
  /** How overgrown each spot is; the vegetation scatter reads the same field. */
  reclamation: ReclamationField;
  reclamationTexture: THREE.DataTexture;
} {
  // The streets, sidewalks, parks and bridges of the city drawn round a generated map
  // (decor) are laid with the map's own, in the same meshes and materials.
  const city = withDecor(map);
  const group = new THREE.Group();
  group.name = "ground";
  const field = buildReclamation(city);
  const fieldTex = reclamationTexture(field);
  const profile = biomeVisuals(city);
  const arid = cityBiome(city) === "arid";
  const reclaim = reclaimUniforms(field, fieldTex, profile);

  const imported = city.blocksX === 0 || city.blockSize <= 0;
  const margin = 400;
  const groundMat = new THREE.MeshStandardMaterial({
    color: arid ? profile.ground : imported ? 0x6f706d : new THREE.Color(0x404e40).multiply(new THREE.Color(profile.park)),
    roughness: 1,
  });
  layeredSurface(groundMat);
  reclaimSurface(groundMat, "ground", reclaim);
  if (cityBiome(city) === "snow") snowSurface(groundMat, "ground");
  const materials: GroundMaterials = { ground: groundMat, blocks: null, curbs: null, roads: null, parks: null };
  // On a hillside the base is a grid that follows the relief; on a flat map, one quad.
  const groundGeo = groundGrid(-margin, -margin, city.width + margin * 2, city.height + margin * 2, -0.05, city.terrain);
  worldUv(groundGeo, 12);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = "base-ground";
  group.add(ground);

  // Blocks are slightly raised sidewalks.
  const pitch = city.blockSize + city.roadWidth;
  const blocks: THREE.BufferGeometry[] = [];
  for (let j = 0; j < city.blocksY; j++)
    for (let i = 0; i < city.blocksX; i++)
      blocks.push(plane(city.roadWidth + i * pitch, city.roadWidth + j * pitch, city.blockSize, city.blockSize, 0.06));
  // Imported maps have no blocks: their sidewalks run along the roads instead,
  // a ribbon wider than the road laid just under it.
  // Imported maps: the sidewalk is a ribbon wider than the road, laid just under it.
  // The gap is deliberately generous — at five millimetres the two surfaces fought in the
  // depth buffer at distance and the ribbon striped through the asphalt (playtest video).
  for (const r of city.roads) if (r.path && !r.trail) blocks.push(...sidewalk(r.path, r.width ?? 8, SIDEWALK_WIDTH, 0.02));
  // The streets that leave the map carry on out into the outskirts in the map's own
  // asphalt and sidewalk: drawn apart, in a flat grey of their own, they read as a second,
  // fake city (a playtest report: at the very least the street should be the same style).
  const streetsOut = outskirtStreets(city);
  const outward = streetsOut.map((s) => outwardPath(s));
  outward.forEach((path, i) => blocks.push(...sidewalk(path, streetsOut[i].width, SIDEWALK_WIDTH, 0.02)));
  if (blocks.length) {
    const blockGeo = mergeGeometries(blocks.map((g) => (g.index ? g.toNonIndexed() : g)));
    worldUv(blockGeo, SIDEWALK_TILE);
    materials.blocks = new THREE.MeshStandardMaterial({ color: 0x8a8b88, roughness: 0.95 });
    reclaimSurface(materials.blocks, "sidewalk", reclaim);
    if (cityBiome(city) === "snow") snowSurface(materials.blocks, "sidewalk");
    const blockMesh = new THREE.Mesh(blockGeo, materials.blocks);
    blockMesh.receiveShadow = true;
    group.add(blockMesh);
  }

  // Curbs around the blocks of a generated city.
  const curbs: THREE.BufferGeometry[] = [];
  for (let j = 0; j < city.blocksY; j++)
    for (let i = 0; i < city.blocksX; i++)
      curbs.push(...curbRing(city.roadWidth + i * pitch, city.roadWidth + j * pitch, city.blockSize, city.blockSize));
  if (curbs.length) {
    const curbGeo = mergeGeometries(curbs);
    worldUv(curbGeo, 3);
    materials.curbs = new THREE.MeshStandardMaterial({ color: 0xb0b2aa, roughness: 0.9 });
    reclaimSurface(materials.curbs, "curb", reclaim);
    if (cityBiome(city) === "snow") snowSurface(materials.curbs, "sidewalk");
    const curbMesh = new THREE.Mesh(curbGeo, materials.curbs);
    curbMesh.receiveShadow = true;
    group.add(curbMesh);
  }

  const roads = city.roads
    .filter((r) => !r.trail)
    .flatMap((r) => (r.path ? ribbon(r.path, r.width ?? 8, 0.03) : [plane(r.rect.x, r.rect.y, r.rect.w, r.rect.h, 0.03)]));
  streetsOut.forEach((s, i) => roads.push(...ribbon(outward[i], s.width, 0.03)));
  // A site's footpaths, walked as streets where it has none: packed earth and worn stone,
  // with no kerb, no sidewalk and no asphalt.
  const trails = city.roads.filter((r) => r.trail && r.path).flatMap((r) => ribbon(r.path!, r.width ?? 3, 0.045));
  if (trails.length) {
    const trailGeo = mergeGeometries(trails.map((g) => (g.index ? g.toNonIndexed() : g)));
    worldUv(trailGeo, 4);
    const earth = new THREE.MeshStandardMaterial({
      color: 0x8a7556,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    reclaimSurface(earth, "ground", reclaim);
    const trailMesh = new THREE.Mesh(trailGeo, earth);
    trailMesh.receiveShadow = true;
    trailMesh.name = "trails";
    group.add(trailMesh);
  }
  // A map with no roads at all (a fixture, or a save from one) used to crash here:
  // `mergeGeometries([])` reads `geometries[0].index` without checking.
  if (roads.length) {
    const roadGeo = mergeGeometries(roads);
    worldUv(roadGeo, 6);
    materials.roads = new THREE.MeshStandardMaterial({
      color: 0x34363a,
      roughness: 0.9,
      // The asphalt sits a centimetre or two above whatever is under it (a sidewalk
      // ribbon, a park edge); a depth bias makes it win even at the far end of the map.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadMesh = new THREE.Mesh(roadGeo, materials.roads);
    layeredSurface(materials.roads);
    reclaimSurface(materials.roads, "road", reclaim);
    if (cityBiome(city) === "snow") snowSurface(materials.roads, "road");
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // Dashed center lines, skipping intersections.
  const dashes: THREE.BufferGeometry[] = [];
  for (const r of city.roads) {
    if (r.path) continue;
    const len = r.horizontal ? r.rect.w : r.rect.h;
    for (let s = 0; s < len; s += 6) {
      const along = s;
      const inIntersection = along % pitch < city.roadWidth + 6 || along % pitch > pitch - 8;
      if (inIntersection) continue;
      if (r.horizontal) dashes.push(plane(r.rect.x + along, r.rect.y + r.rect.h / 2 - 0.1, 3, 0.2, 0.05));
      else dashes.push(plane(r.rect.x + r.rect.w / 2 - 0.1, r.rect.y + along, 0.2, 3, 0.05));
    }
  }
  // Short zebra crossings anchor the street scale, leaving the junction itself open.
  if (!imported) {
    const half = city.roadWidth / 2;
    for (const p of city.intersections) {
      for (const side of [-1, 1]) {
        const along = side * (half + 3);
        for (let across = -half + 1.2; across < half - 1.2; across += 1.35) {
          if (p.x + along > 2 && p.x + along < city.width - 2) dashes.push(plane(p.x + along - 1.25, p.y + across, 2.5, 0.65, 0.05));
          if (p.y + along > 2 && p.y + along < city.height - 2) dashes.push(plane(p.x + across, p.y + along - 1.25, 0.65, 2.5, 0.05));
        }
      }
    }
  }
  if (dashes.length) {
    const paint = new THREE.MeshStandardMaterial({
      color: 0x9c9581,
      roughness: 1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    // Irregular chips in paint, computed in world space so neighbouring stripes differ.
    paint.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 paintPosition;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\npaintPosition = position;");
      shader.fragmentShader =
        `varying vec3 paintPosition;
        float paintNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)),
            dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)),
            dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)),
            dot(i + vec2(1.0), vec2(127.1, 311.7)))) * 43758.5453);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        }\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
        float wear = mix(paintNoise(paintPosition.xz * 5.0), paintNoise(paintPosition.xz * 18.0), 0.22);
        diffuseColor.a *= (1.0 - smoothstep(0.56, 0.72, wear)) * 0.72;
        #include <alphatest_fragment>`,
      );
    };
    paint.customProgramCacheKey = () => "worn-road-paint-v1";
    const mesh = new THREE.Mesh(mergeGeometries(dashes), paint);
    mesh.receiveShadow = true;
    mesh.name = "street-markings";
    group.add(mesh);
  }

  // Parks with trees.
  const parks = city.parks.map((p) => (p.polygon ? flatPolygon(p.polygon, 0.04) : plane(p.rect.x, p.rect.y, p.rect.w, p.rect.h, 0.08)));
  if (parks.length) {
    const parkGeo = mergeGeometries(parks);
    worldUv(parkGeo, 8);
    materials.parks = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x4d6b35).multiply(new THREE.Color(profile.park)),
      roughness: 1,
    });
    layeredSurface(materials.parks);
    reclaimSurface(materials.parks, "park", reclaim);
    if (cityBiome(city) === "snow") snowSurface(materials.parks, "ground");
    const parkMesh = new THREE.Mesh(parkGeo, materials.parks);
    parkMesh.receiveShadow = true;
    group.add(parkMesh);
  }
  // Water, below the street surfaces so a bridge reads as a deck over it.
  // Each body of water lies level, at the lowest ground on its shore (0 on a flat map).
  const levels = (city.waters ?? []).map((w) => waterLevel(w, city.terrain));
  const waters = (city.waters ?? []).flatMap((w, k) => [
    ...(w.polygon ? [waterArea(w.polygon, w.holes ?? [], levels[k] - 0.02)] : []),
    ...(w.path ? ribbon(w.path, w.width ?? 12, levels[k] - 0.02) : []),
  ]);
  if (city.terrain && waters.length) carveWater(groundGeo, city, field, levels);
  if (waters.length) {
    const mesh = new THREE.Mesh(
      mergeGeometries(waters.map((g) => (g.index ? g.toNonIndexed() : g))),
      waterMaterial(field, shoreTexture(field, city), profile.water, waterWeather),
    );
    mesh.receiveShadow = true;
    mesh.name = "water";
    group.add(mesh);
    // Dressed stone: the quays along the banks and the bridge decks, one material.
    const stone = new THREE.MeshStandardMaterial({ color: profile.water.stone, roughness: 0.92 });
    if (cityBiome(city) === "snow") snowSurface(stone, "roof");
    const quay = quayGeometry(city, field);
    if (quay) {
      const q = new THREE.Mesh(quay, stone);
      q.receiveShadow = true;
      q.name = "quays";
      group.add(q);
    }
    const bridges = bridgeGeometry(city, field);
    if (bridges) {
      // The deck is paved like the sidewalks it continues, and wears their slabs.
      const deck = new THREE.Mesh(bridges.deck, materials.blocks ?? stone);
      deck.receiveShadow = true;
      deck.name = "bridge-decks";
      group.add(deck);
      if (bridges.parapet) {
        const parapet = new THREE.Mesh(bridges.parapet, stone);
        parapet.castShadow = parapet.receiveShadow = true;
        parapet.name = "bridge-parapets";
        group.add(parapet);
      }
    }
  }
  const lines = (city.rails ?? []).map((r) => railway(r.path));
  if (lines.length) {
    const add = (name: string, parts: THREE.BufferGeometry[], color: number, roughness: number) => {
      if (!parts.length) return;
      const mesh = new THREE.Mesh(
        mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))),
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          // Roads use -1 to prevent coplanar ground flicker. Rails must remain
          // above that asphalt bias where a street crosses the track.
          polygonOffset: name === "rail-steel",
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      mesh.receiveShadow = true;
      mesh.name = name;
      group.add(mesh);
    };
    add(
      "rail-bed",
      lines.flatMap((l) => l.bed),
      0x5a564d,
      1,
    );
    add(
      "rail-sleepers",
      lines.flatMap((l) => l.sleepers),
      0x3a3029,
      0.95,
    );
    add(
      "rail-steel",
      lines.flatMap((l) => l.steel),
      0x6c6e72,
      0.55,
    );
  }
  const trees = city.parks.flatMap((p) => p.trees);
  if (trees.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const crownGeo = new THREE.ConeGeometry(1.7, 4, 7);
    crownGeo.translate(0, 3.8, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4632 }), trees.length);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x3b5a2a, flatShading: true }), trees.length);
    const m = new THREE.Matrix4();
    trees.forEach((t, i) => {
      const s = 0.8 + ((i * 37) % 10) / 20;
      m.makeScale(s, s, s).setPosition(t.x, heightAt(city.terrain, t.x, t.y), t.y);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
    });
    trunks.castShadow = crowns.castShadow = true;
    const fallback = new THREE.Group();
    fallback.name = "park-tree-fallback";
    fallback.add(trunks, crowns);
    group.add(fallback);
  }
  const walls = cityWallGeometry(city);
  if (walls) {
    const mesh = new THREE.Mesh(walls, new THREE.MeshStandardMaterial({ color: 0x8c857a, roughness: 0.95 }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = "city-walls";
    group.add(mesh);
  }
  const crossings = buildRailCrossings(city);
  if (crossings.children.length) group.add(crossings);
  const monuments = buildMonuments(city);
  if (monuments) group.add(monuments);
  // Everything above lies flat at its own few centimetres; on a hillside it is laid over the
  // relief in one pass, the base ground (already a grid) and the instanced trees excepted.
  if (city.terrain)
    for (const child of group.children) {
      if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
      // Already at their heights: the base grid, the level water and the quays down to it.
      if (["base-ground", "water", "quays", "city-walls", "monuments"].includes(child.name)) continue;
      child.geometry = drape(child.geometry, city.terrain);
    }
  // Each of these meshes spans the whole map: on a map wider than the camera sees at
  // once, tiled, the frustum leaves out what is off screen. The water keeps its one piece
  // (its banks are carved against each other). Up to 600 m the ground stays whole.
  if (city.width * city.height <= TILE_FROM * TILE_FROM)
    return { group, materials, imported, reclamation: field, reclamationTexture: fieldTex };
  const kept: THREE.Object3D[] = [];
  for (const child of group.children) {
    const big =
      child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh) && !["water", "quays", "monuments"].includes(child.name);
    const parts = big ? tileMesh(child as THREE.Mesh, GROUND_TILE) : [child];
    if (parts.length > 1) (child as THREE.Mesh).geometry.dispose();
    kept.push(...parts);
  }
  group.clear();
  group.add(...kept);
  return { group, materials, imported, reclamation: field, reclamationTexture: fieldTex };
}

/**
 * Cuts the base ground down under water, to `WATER_DEPTH` below the body's own level, so a
 * river on a hillside lies in a bed instead of being covered by the ground it runs through.
 * The cut follows the field's water mask; a grid vertex on the shore line slopes the bank.
 */
function carveWater(geo: THREE.BufferGeometry, city: CityMap, field: ReclamationField, levels: number[]): void {
  const level = new Float32Array(field.cols * field.rows).fill(Infinity);
  const wet = field.wet ?? field.water;
  (city.waters ?? []).forEach((w, k) => {
    const inside = (x: number, z: number) =>
      w.polygon
        ? pointInPolygon(x, z, w.polygon) && !(w.holes ?? []).some((h) => pointInPolygon(x, z, h))
        : (w.path ?? []).some((p, i, a) => i > 0 && distToSegment(x, z, a[i - 1], p) <= (w.width ?? 12) / 2 + 1);
    for (let r = 0; r < field.rows; r++)
      for (let c = 0; c < field.cols; c++) {
        const i = r * field.cols + c;
        if (!wet[i]) continue;
        const x = field.x0 + (c + 0.5) * field.cell;
        const z = field.z0 + (r + 0.5) * field.cell;
        if (inside(x, z)) level[i] = Math.min(level[i], levels[k]);
      }
  });
  const p = geo.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const c = Math.floor((p.getX(v) - field.x0) / field.cell);
    const r = Math.floor((p.getZ(v) - field.z0) / field.cell);
    if (c < 0 || r < 0 || c >= field.cols || r >= field.rows) continue;
    const l = level[r * field.cols + c];
    if (l < Infinity) p.setY(v, Math.min(p.getY(v), l - WATER_DEPTH));
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
}

function distToSegment(x: number, z: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dz = b.y - a.y;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / l2));
  return Math.hypot(x - a.x - dx * t, z - a.y - dz * t);
}

/**
 * Defensive walls (`WallDef`): a band of masonry along the line, its walk on top, and a row
 * of merlons along each edge. Every metre of it stands on the ground under it, so the Great
 * Wall rides its ridge; it is built at those heights and not draped again.
 */
export function cityWallGeometry(city: CityMap): THREE.BufferGeometry | null {
  if (!city.walls?.length) return null;
  const pos: number[] = [];
  const nrm: number[] = [];
  const t = city.terrain;
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const order = f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const p of order) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0], n[1], n[2]);
    }
  };
  const MERLON = 1.2;
  const GAP = 1.2;
  const RISE = 1.1;
  for (const w of city.walls) {
    const half = w.width / 2;
    let run = 0;
    for (let i = 1; i < w.path.length; i++) {
      const a = w.path[i - 1];
      const b = w.path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.05) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.y - a.y) / len;
      const nx = -dz;
      const nz = dx;
      const steps = Math.max(1, Math.ceil(len / 2));
      for (let s = 0; s < steps; s++) {
        const t0 = (s / steps) * len;
        const t1 = ((s + 1) / steps) * len;
        const x0 = a.x + dx * t0;
        const z0 = a.y + dz * t0;
        const x1 = a.x + dx * t1;
        const z1 = a.y + dz * t1;
        const g0 = heightAt(t, x0, z0);
        const g1 = heightAt(t, x1, z1);
        const top0 = g0 + w.height;
        const top1 = g1 + w.height;
        for (const side of [1, -1]) {
          const ox = nx * half * side;
          const oz = nz * half * side;
          // The face, from below the ground to the walk.
          quad(
            [x0 + ox, g0 - 0.6, z0 + oz],
            [x1 + ox, g1 - 0.6, z1 + oz],
            [x1 + ox, top1, z1 + oz],
            [x0 + ox, top0, z0 + oz],
            [nx * side, 0, nz * side],
          );
        }
        // The walk.
        quad(
          [x0 + nx * half, top0, z0 + nz * half],
          [x1 + nx * half, top1, z1 + nz * half],
          [x1 - nx * half, top1, z1 - nz * half],
          [x0 - nx * half, top0, z0 - nz * half],
          [0, 1, 0],
        );
      }
      // Merlons along both edges, at one pitch along the whole wall.
      for (let d = MERLON + GAP - (run % (MERLON + GAP)); d + MERLON <= len; d += MERLON + GAP) {
        const xa = a.x + dx * d;
        const za = a.y + dz * d;
        const xb = a.x + dx * (d + MERLON);
        const zb = a.y + dz * (d + MERLON);
        const ga = heightAt(t, xa, za) + w.height;
        const gb = heightAt(t, xb, zb) + w.height;
        for (const side of [1, -1]) {
          const o = half * side;
          const ii = (half - 0.5) * side;
          const P = (x: number, z: number, off: number, y: number) => [x + nx * off, y, z + nz * off];
          quad(P(xa, za, o, ga), P(xb, zb, o, gb), P(xb, zb, o, gb + RISE), P(xa, za, o, ga + RISE), [nx * side, 0, nz * side]);
          quad(P(xa, za, ii, ga), P(xb, zb, ii, gb), P(xb, zb, ii, gb + RISE), P(xa, za, ii, ga + RISE), [-nx * side, 0, -nz * side]);
          quad(P(xa, za, o, ga + RISE), P(xb, zb, o, gb + RISE), P(xb, zb, ii, gb + RISE), P(xa, za, ii, ga + RISE), [0, 1, 0]);
          quad(P(xa, za, ii, ga), P(xa, za, o, ga), P(xa, za, o, ga + RISE), P(xa, za, ii, ga + RISE), [-dx, 0, -dz]);
          quad(P(xb, zb, ii, gb), P(xb, zb, o, gb), P(xb, zb, o, gb + RISE), P(xb, zb, ii, gb + RISE), [dx, 0, dz]);
        }
      }
      run += len;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  worldUv(g, 3);
  return g;
}
