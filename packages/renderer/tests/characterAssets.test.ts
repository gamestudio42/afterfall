import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CHARACTER_POSES, RUN_KEYS, WALK_KEYS } from "../src/characters";
import { appearancePartVisible, characterMaterialFamily, HAIR_STYLES, OUTFITS } from "../src/appearance";
import { fallLift } from "../src/aftermath";
import { BONE_FLOATS, CharacterRig, type RigData } from "../src/rig";

interface Part {
  name: string;
  position: THREE.BufferAttribute;
  bind: THREE.BufferAttribute;
  body: THREE.BufferAttribute;
  face: THREE.BufferAttribute;
  kind?: THREE.BufferAttribute;
  normal?: THREE.BufferAttribute;
  uv?: THREE.BufferAttribute;
  color: THREE.BufferAttribute;
  index: THREE.BufferAttribute;
}

async function load(asset: string): Promise<{ rig: CharacterRig; parts: Part[]; boneNames: string[] }> {
  const path = `../../../apps/web/public/art/${asset}.glb`;
  const bytes = await readFile(new URL(path, import.meta.url));
  // These tests inspect geometry and the rig in Node. Actual PNG decoding and
  // texture upload are exercised by character-reference.spec.ts in Chromium.
  const loader = new GLTFLoader().register(() => ({
    name: "GeometryOnlyTextures",
    loadTexture: async () => new THREE.Texture(),
  }));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  let data: RigData | null = null;
  const parts: Part[] = [];
  gltf.scene.traverse((object) => {
    if (typeof object.userData.afterfall_rig === "string") data = JSON.parse(object.userData.afterfall_rig);
    if (!(object instanceof THREE.Mesh)) return;
    expect(Object.keys(object.morphTargetDictionary ?? {})).toEqual(
      asset === "reference/infected" ? ["bind", "body", "face", "kind"] : ["bind", "body", "face"],
    );
    const geo = object.geometry as THREE.BufferGeometry;
    parts.push({
      name: (object.material as THREE.Material).name,
      position: geo.getAttribute("position") as THREE.BufferAttribute,
      bind: geo.morphAttributes.position[0] as THREE.BufferAttribute,
      body: geo.morphAttributes.position[1] as THREE.BufferAttribute,
      face: geo.morphAttributes.position[2] as THREE.BufferAttribute,
      kind: geo.morphAttributes.position[3] as THREE.BufferAttribute | undefined,
      normal: geo.getAttribute("normal") as THREE.BufferAttribute | undefined,
      uv: geo.getAttribute("uv") as THREE.BufferAttribute | undefined,
      color: geo.getAttribute("color") as THREE.BufferAttribute,
      index: geo.getIndex()!,
    });
  });
  expect(data).not.toBeNull();
  return { rig: new CharacterRig(data!, CHARACTER_POSES), parts, boneNames: (data! as RigData).bones };
}

/** The mesh as the shader poses it: each vertex by its two bones and the first one's weight. */
function pose(rig: CharacterRig, part: Part, weights: number[], body = 0, face = 0, kind = 0): Float32Array {
  const bones = new Float32Array(rig.bones * BONE_FLOATS);
  rig.skin(weights, bones, 0);
  const out = new Float32Array(part.position.count * 3);
  for (let i = 0; i < part.position.count; i++) {
    const x = part.position.getX(i) + part.body.getX(i) * body + part.face.getX(i) * face + (part.kind?.getX(i) ?? 0) * kind;
    const y = part.position.getY(i) + part.body.getY(i) * body + part.face.getY(i) * face + (part.kind?.getY(i) ?? 0) * kind;
    const z = part.position.getZ(i) + part.body.getZ(i) * body + part.face.getZ(i) * face + (part.kind?.getZ(i) ?? 0) * kind;
    const w = part.bind.getZ(i);
    for (const [bone, share] of [
      [Math.round(part.bind.getX(i)), w],
      [Math.round(part.bind.getY(i)), 1 - w],
    ]) {
      const m = bone * BONE_FLOATS;
      for (let row = 0; row < 3; row++)
        out[i * 3 + row] +=
          share * (bones[m + row * 4] * x + bones[m + row * 4 + 1] * y + bones[m + row * 4 + 2] * z + bones[m + row * 4 + 3]);
    }
  }
  return out;
}

function key(index: number, mix = 0, next = index): number[] {
  const weights = Array<number>(CHARACTER_POSES.length).fill(0);
  weights[index] += 1 - mix;
  weights[next] += mix;
  return weights;
}

describe("shipped and reference character rigs", () => {
  for (const asset of ["survivors/walker", "infected/infected", "reference/walker", "reference/infected"]) {
    it(`${asset} keeps every body and face profile clear of the floor throughout a fall`, async () => {
      const { rig, parts } = await load(asset);
      const from = CHARACTER_POSES.indexOf("buckle"),
        to = CHARACTER_POSES.indexOf("fallen");
      for (const body of [-1, 0, 1])
        for (const face of [-1, 0, 1]) {
          for (let frame = 0; frame <= 20; frame++) {
            let low = Infinity;
            for (const part of parts) {
              const p = pose(rig, part, key(from, frame / 20, to), body, face);
              for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
            }
            expect(low + fallLift(frame / 20), `${asset}, body ${body}, face ${face}, frame ${frame}`).toBeGreaterThan(-0.03);
            if (frame === 20) expect(low).toBeLessThan(0.05);
          }
        }
    });

    it(`${asset} changes torso and jaw geometry while leaving weapon grips unchanged`, async () => {
      const { parts } = await load(asset);
      if (asset.startsWith("reference/")) {
        for (const part of parts) {
          expect(part.normal?.count).toBe(part.position.count);
          const normal = part.normal!;
          for (let i = 0; i < normal.count; i++) {
            expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4);
          }
        }
      }
      const cloth = parts.find((p) => characterMaterialFamily(p.name) === "cloth")!;
      const skin = parts.find((p) => p.name === "skin")!;
      expect(Math.max(...Array.from(cloth.body.array).map(Math.abs))).toBeGreaterThan(0.03);
      expect(Math.max(...Array.from(skin.face.array).map(Math.abs))).toBeGreaterThan(0.01);
      for (const part of parts.filter((p) => ["crowbar", "pistol", "rifle"].includes(p.name))) {
        expect(Array.from(part.body.array).every((v) => v === 0)).toBe(true);
        expect(Array.from(part.face.array).every((v) => v === 0)).toBe(true);
      }
      if (asset === "survivors/walker" || asset === "reference/walker") {
        expect(
          parts
            .filter((p) => p.name.startsWith("hair_"))
            .map((p) => p.name)
            .sort(),
        ).toEqual(["hair_crop", "hair_swept", "hair_tied"]);
      }
    });

    it(`${asset} keeps its limbs half way between locomotion keys`, async () => {
      const { rig, parts } = await load(asset);
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const area = (p: Float32Array, index: THREE.BufferAttribute, t: number) => {
        a.fromArray(p, index.getX(t) * 3);
        b.fromArray(p, index.getX(t + 1) * 3);
        c.fromArray(p, index.getX(t + 2) * 3);
        return b.sub(a).cross(c.sub(a)).length();
      };
      let triangles = 0;
      let worst = 1;
      let worstTriangle = "";
      let worstTotal = 1;
      for (const [offset, count] of [
        [0, WALK_KEYS],
        [WALK_KEYS, RUN_KEYS],
      ]) {
        for (let k = 0; k < count; k++) {
          const from = offset + k;
          const to = offset + ((k + 1) % count);
          let before = 0;
          let between = 0;
          for (const part of parts) {
            const p0 = pose(rig, part, key(from));
            const p1 = pose(rig, part, key(to));
            const half = pose(rig, part, key(from, 0.5, to));
            for (let t = 0; t < part.index.count; t += 3) {
              const reference = (area(p0, part.index, t) + area(p1, part.index, t)) / 2;
              const mid = area(half, part.index, t);
              before += reference;
              between += mid;
              if (reference < 1e-8) continue;
              if (mid / reference < worst) {
                worst = mid / reference;
                const vertices = [0, 1, 2].map((j) => part.index.getX(t + j));
                worstTriangle = JSON.stringify({
                  part: part.name,
                  from,
                  to,
                  vertices: vertices.map((v) => [part.position.getX(v), part.position.getY(v), part.position.getZ(v)]),
                  binds: vertices.map((v) => [part.bind.getX(v), part.bind.getY(v), part.bind.getZ(v)]),
                });
              }
              triangles++;
            }
          }
          worstTotal = Math.min(worstTotal, between / before);
        }
      }
      expect(triangles).toBeGreaterThan(10000);
      // Blending vertex positions, the body lost area half way between keys, worst at a
      // triangle near 0.12. Rotating bones keeps the skin: a body loses no area overall,
      // and the worst triangle is one at a joint that folds between the two keys anyway.
      expect(worstTotal).toBeGreaterThan(0.99);
      expect(worst, worstTriangle).toBeGreaterThan(0.3);
    });

    it(`${asset} falls without tunnelling through the floor`, async () => {
      const { rig, parts } = await load(asset);
      const from = CHARACTER_POSES.indexOf("buckle"),
        to = CHARACTER_POSES.indexOf("fallen");
      for (let frame = 0; frame <= 20; frame++) {
        let low = Infinity,
          high = -Infinity;
        for (const part of parts) {
          const p = pose(rig, part, key(from, frame / 20, to));
          for (let i = 1; i < p.length; i += 3) {
            low = Math.min(low, p[i]);
            high = Math.max(high, p[i]);
          }
        }
        expect(low + fallLift(frame / 20), `fall frame ${frame}`).toBeGreaterThan(-0.03);
        if (frame === 20) {
          expect(low).toBeLessThan(0.05);
          expect(high).toBeLessThan(0.85);
        }
      }
    });

    it(`${asset} stands on the ground in every key`, async () => {
      const { rig, parts } = await load(asset);
      for (let k = 0; k < WALK_KEYS + RUN_KEYS; k++) {
        let low = Infinity;
        for (const part of parts) {
          const p = pose(rig, part, key(k));
          for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
        }
        // The planted sole is at the ground; in a run's flight both feet may be up.
        expect(low).toBeGreaterThan(-0.03);
        expect(low).toBeLessThan(k < WALK_KEYS ? 0.03 : 0.2);
      }
    });
  }
});

describe("textured reference assets", () => {
  it("grounds each visible outfit and hairstyle independently of hidden equipment", async () => {
    const { rig, parts } = await load("reference/walker");
    for (const outfit of OUTFITS)
      for (const hair of HAIR_STYLES)
        for (const body of [-1, 0, 1]) {
          const visible = parts.filter(
            (p) => appearancePartVisible(p.name, { body, face: 0, outfit, hair }) && !["pistol", "rifle"].includes(p.name),
          );
          const samples = [
            ...Array.from({ length: WALK_KEYS + RUN_KEYS }, (_, i) => ({ weights: key(i), lift: 0, grounded: i < WALK_KEYS })),
            ...Array.from({ length: 21 }, (_, i) => ({
              weights: key(CHARACTER_POSES.indexOf("buckle"), i / 20, CHARACTER_POSES.indexOf("fallen")),
              lift: fallLift(i / 20),
              grounded: i === 20,
            })),
          ];
          for (const [index, sample] of samples.entries()) {
            let low = Infinity;
            for (const part of visible) {
              const p = pose(rig, part, sample.weights, body);
              for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
            }
            expect(low + sample.lift, `${outfit}, ${hair}, ${body}, pose ${index}`).toBeGreaterThan(-0.03);
            if (sample.grounded) expect(low, `${outfit}, ${hair}, ${body}, pose ${index}`).toBeLessThan(0.05);
          }
        }
  });

  it("keeps the runner's sleeve roots attached when its chest narrows", async () => {
    const { parts, boneNames } = await load("reference/infected");
    const cloth = parts.find((p) => p.name === "cloth")!;
    const chest = boneNames.indexOf("chest");
    const root = new THREE.Vector3(),
      nearest = new THREE.Vector3(),
      tri = new THREE.Triangle();
    for (const kind of [-1, 0, 1])
      for (const body of [-1, 0, 1]) {
        const point = (i: number, target: THREE.Vector3) =>
          target
            .fromBufferAttribute(cloth.position, i)
            .addScaledVector(new THREE.Vector3().fromBufferAttribute(cloth.body, i), body)
            .addScaledVector(new THREE.Vector3().fromBufferAttribute(cloth.kind!, i), kind);
        for (const side of ["L", "R"]) {
          const upper = boneNames.indexOf(`upper${side}`);
          const roots = Array.from({ length: cloth.position.count }, (_, i) => i).filter(
            (i) => Math.round(cloth.bind.getX(i)) === chest && Math.round(cloth.bind.getY(i)) === upper,
          );
          expect(roots.length).toBeGreaterThan(0);
          let gap = Infinity;
          for (let t = 0; t < cloth.index.count; t += 3) {
            const indices = [0, 1, 2].map((j) => cloth.index.getX(t + j));
            if (!indices.every((i) => Math.round(cloth.bind.getX(i)) === chest && Math.round(cloth.bind.getY(i)) === chest)) continue;
            point(indices[0], tri.a);
            point(indices[1], tri.b);
            point(indices[2], tri.c);
            for (const i of roots) {
              point(i, root);
              tri.closestPointToPoint(root, nearest);
              gap = Math.min(gap, root.distanceTo(nearest));
            }
          }
          expect(gap, `kind ${kind}, body ${body}, shoulder ${side}`).toBeLessThan(0.02);
        }
      }
  });

  it("keeps runner and brute anatomy grounded through gait keys and falls", async () => {
    const { rig, parts } = await load("reference/infected");
    const cloth = parts.find((p) => p.name === "cloth")!;
    const skin = parts.find((p) => p.name === "skin")!;
    expect(Math.max(...Array.from(cloth.kind!.array).map(Math.abs))).toBeGreaterThan(0.06);
    expect(Math.max(...Array.from(skin.kind!.array).map(Math.abs))).toBeGreaterThan(0.02);
    for (const kind of [-1, 1]) {
      for (const body of [-1, 0, 1]) {
        const samples = [
          ...Array.from({ length: WALK_KEYS + RUN_KEYS }, (_, i) => ({ weights: key(i), lift: 0 })),
          ...Array.from({ length: 21 }, (_, i) => ({
            weights: key(CHARACTER_POSES.indexOf("buckle"), i / 20, CHARACTER_POSES.indexOf("fallen")),
            lift: fallLift(i / 20),
          })),
        ];
        for (const [frame, sample] of samples.entries()) {
          let low = Infinity;
          for (const part of parts) {
            const p = pose(rig, part, sample.weights, body, 0, kind);
            for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
          }
          expect(low + sample.lift, `kind ${kind}, body ${body}, frame ${frame}`).toBeGreaterThan(-0.03);
          if (frame < WALK_KEYS || frame === samples.length - 1) expect(low).toBeLessThan(0.05);
        }
      }
    }
  });

  for (const name of ["walker", "infected"]) {
    it(`${name} shares bounded PNG maps and preserves authored vertex colours`, async () => {
      const bytes = await readFile(new URL(`../../../apps/web/public/art/reference/${name}.glb`, import.meta.url));
      expect(bytes.byteLength).toBeLessThanOrEqual(512 * 1024);
      const jsonLength = bytes.readUInt32LE(12);
      const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
      expect(json.images).toHaveLength(3);
      for (const image of json.images) {
        expect(["skin.png", "fabric.png", "fabric-normal.png"]).toContain(image.uri);
        expect(image.bufferView).toBeUndefined();
        expect(image.mimeType).toBe("image/png");
        const png = await readFile(new URL(`../../../apps/web/public/art/reference/${image.uri}`, import.meta.url));
        expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        expect(png.readUInt32BE(16)).toBeLessThanOrEqual(512);
        expect(png.readUInt32BE(20)).toBeLessThanOrEqual(512);
      }
      const { parts } = await load(`reference/${name}`);
      for (const part of parts) {
        expect(part.uv?.count).toBe(part.position.count);
        expect(Array.from(part.uv!.array).every(Number.isFinite)).toBe(true);
      }
      // A legacy Blender MixRGB node exported white COLOR_0 for textured parts,
      // turning boots and shirts white despite correct colours in the source.
      for (const material of ["lining", "detail", "pants", "hair"]) {
        const part = parts.find((p) => p.name === material)!;
        expect(part.color.count).toBe(part.position.count);
        const values = Array.from({ length: part.color.count }, (_, i) => part.color.getX(i));
        expect(Math.min(...values), material).toBeLessThan(0.8);
      }
    });
  }
});
