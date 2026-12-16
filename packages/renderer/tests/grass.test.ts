import { beforeAll, expect, it, vi } from "vitest";
import * as THREE from "three";
import { generateCity, heightAt, type CityMap } from "@afterfall/world";
import { Grass, GRASS_CAP, placeGrass, ROOT_Y } from "../src/grass";
import { buildReclamation, type ReclamationField } from "../src/reclamation";

let city: CityMap;
let field: ReclamationField;
beforeAll(() => {
  city = generateCity({ seed: 4242 });
  city.terrain = { cell: city.width, cols: 2, rows: 2, heights: [0, 10, 20, 30], scale: 0.5, base: 0 };
  field = buildReclamation(city);
});

it("uses distinct, padded blade masks with open tips and repeatable coverage", () => {
  const a = new Grass(city, field, 0.01),
    b = new Grass(city, field, 0.01);
  const mask = (a.mesh.material as THREE.MeshStandardMaterial).alphaMap as THREE.DataTexture;
  const other = (b.mesh.material as THREE.MeshStandardMaterial).alphaMap as THREE.DataTexture;
  expect(mask.image.data).toEqual(other.image.data);
  expect(mask.image.width).toBe(128);
  expect(mask.image.height).toBe(128);
  const data = mask.image.data as Uint8Array;
  const silhouettes: string[] = [];
  for (let k = 0; k < 4; k++) {
    const pixels: number[] = [];
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const v = data[((Math.floor(k / 2) * 64 + y) * 128 + (k % 2) * 64 + x) * 4 + 1];
        pixels.push(v);
        if (x < 2 || x >= 62 || y === 0 || y >= 62) expect(v).toBe(0);
      }
    const coverage = pixels.filter((v) => v >= 115).length / pixels.length;
    expect(coverage).toBeGreaterThan(0.08);
    expect(coverage).toBeLessThan(0.4);
    expect(pixels.some((v) => v > 0 && v < 255)).toBe(true);
    silhouettes.push(pixels.join(","));
  }
  expect(new Set(silhouettes).size).toBe(4);
  expect(mask.minFilter).toBe(THREE.LinearMipmapLinearFilter);
  a.dispose();
  b.dispose();
});

it("keeps rooted, asymmetric cards within the existing triangle budget", () => {
  const grass = new Grass(city, field, 0.01),
    g = grass.mesh.geometry;
  const p = g.getAttribute("position"),
    uv = g.getAttribute("uv"),
    n = g.getAttribute("normal");
  expect(g.index!.count / 3).toBe(8);
  expect(p.count).toBe(16);
  const heights: number[] = [];
  for (let k = 0; k < 4; k++) {
    const o = k * 4;
    expect(p.getY(o)).toBe(0);
    expect(p.getY(o + 1)).toBe(0);
    expect(p.getX(o) + p.getX(o + 1)).toBeCloseTo(0);
    expect(p.getZ(o) + p.getZ(o + 1)).toBeCloseTo(0);
    heights.push(p.getY(o + 2));
    for (let v = o; v < o + 4; v++) {
      expect(n.getY(v)).toBe(1);
      expect(uv.getX(v)).toBeGreaterThan((k % 2) * 0.5);
      expect(uv.getX(v)).toBeLessThan(((k % 2) + 1) * 0.5);
      expect(uv.getY(v)).toBeGreaterThan(Math.floor(k / 2) * 0.5);
      expect(uv.getY(v)).toBeLessThan((Math.floor(k / 2) + 1) * 0.5);
    }
  }
  expect(new Set(heights).size).toBe(4);
  expect(Math.max(...heights)).toBeLessThanOrEqual(1);
  grass.dispose();
});

it("preserves scatter and terrain roots with equal horizontal scale for world-space wind", () => {
  const grass = new Grass(city, field, 0.01),
    tufts = placeGrass(city, field, 0.01);
  expect(grass.mesh.count).toBe(tufts.length);
  expect(grass.mesh.count).toBeGreaterThan(0);
  expect(grass.mesh.count).toBeLessThanOrEqual(GRASS_CAP);
  const m = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3();
  for (let i = 0; i < tufts.length; i++) {
    grass.mesh.getMatrixAt(i, m);
    m.decompose(p, q, s);
    const t = tufts[i];
    expect(p.x).toBeCloseTo(t.x, 4);
    expect(p.z).toBeCloseTo(t.z, 4);
    expect(p.y).toBeCloseTo(ROOT_Y + heightAt(city.terrain, t.x, t.z), 5);
    expect(s.x).toBeCloseTo(s.z, 5);
    expect(s.y).toBeCloseTo(t.height, 5);
  }
  const matrices = grass.mesh.instanceMatrix.array.slice(),
    version = grass.mesh.instanceMatrix.version;
  const colors = grass.mesh.instanceColor!.version;
  grass.update(120, 1.7);
  expect(grass.mesh.instanceMatrix.array).toEqual(matrices);
  expect(grass.mesh.instanceMatrix.version).toBe(version);
  expect(grass.mesh.instanceColor!.version).toBe(colors);
  grass.dispose();
});

it("composes upward lighting with wind and releases every owned GPU resource", () => {
  const grass = new Grass(city, field, 0.01),
    material = grass.mesh.material as THREE.MeshStandardMaterial;
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.fragmentShader).toContain("#include <normal_fragment_begin>\nnormal *= faceDirection;");
  expect(material.side).toBe(THREE.DoubleSide);
  expect(shader.vertexShader).toContain("position.y * position.y");
  grass.update(12, 1.7);
  expect(shader.uniforms.foliageTime.value).toBe(12);
  expect(shader.uniforms.foliageStrength.value).toBe(1.7);
  const parent = new THREE.Group();
  parent.add(grass.mesh);
  const resources = [grass.mesh, grass.mesh.geometry, material, material.alphaMap!];
  const disposals = resources.map((resource) => vi.spyOn(resource, "dispose"));
  grass.dispose();
  expect(parent.children).toHaveLength(0);
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
});
