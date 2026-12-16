import { expect, it } from "vitest";
import * as THREE from "three";
import { canopyLighting, canopyNormals } from "../src/canopyLighting";
import { foliageWind } from "../src/foliageWind";
import { snowSurface } from "../src/snow";

const bounds = new THREE.Box3(new THREE.Vector3(-2, 2, -3), new THREE.Vector3(2, 6, 3));
function geometry(points: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return g;
}

it("lights opposite sides outward and keeps upward normals finite even at the centre", () => {
  const g = geometry([-2, 4, 0, 2, 4, 0, 0, 4, -3, 0, 4, 3, 0, 4, 0, 1, 2, 0, 1, 6, 0]);
  canopyNormals(g, bounds);
  const n = g.getAttribute("normal"),
    v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    expect(v.length()).toBeCloseTo(1, 6);
    expect(v.y).toBeGreaterThan(0);
  }
  expect(n.getX(0)).toBeLessThan(0);
  expect(n.getX(1)).toBeGreaterThan(0);
  expect(n.getZ(2)).toBeLessThan(0);
  expect(n.getZ(3)).toBeGreaterThan(0);
  expect(n.getY(4)).toBe(1);
  expect(n.getY(6)).toBeGreaterThan(n.getY(5));
  g.dispose();
});

it("preserves silhouette, UVs and pigments and shares the same lighting across detail levels", () => {
  const full = new THREE.PlaneGeometry(4, 4).translate(0, 4, 0);
  const positions = full.getAttribute("position").array.slice();
  const uv = full.getAttribute("uv"),
    index = full.index;
  const colors = new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.6), 3);
  full.setAttribute("color", colors);
  const coarse = geometry(Array.from(positions.slice(0, 6)));
  canopyNormals(full, bounds);
  canopyNormals(coarse, bounds);
  expect(full.getAttribute("position").array).toEqual(positions);
  expect(full.getAttribute("uv")).toBe(uv);
  expect(full.getAttribute("color")).toBe(colors);
  expect(full.index).toBe(index);
  expect(coarse.getAttribute("normal").array).toEqual(full.getAttribute("normal").array.slice(0, 6));
  full.dispose();
  coarse.dispose();
});

it("handles a flat or empty crown without invalid normals", () => {
  const point = new THREE.Vector3(0, 4, 0);
  const flat = new THREE.Box3(point, point);
  for (const values of [[], [0, 4, 0, 1, 4, 0]]) {
    const g = geometry(values);
    canopyNormals(g, flat);
    expect(Array.from(g.getAttribute("normal").array).every(Number.isFinite)).toBe(true);
    expect(g.getAttribute("normal").count).toBe(values.length / 3);
    g.dispose();
  }
});

it("composes two-sided canopy lighting with wind and snow without touching the depth pass", () => {
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const depth = new THREE.MeshDepthMaterial();
  const wind = { time: { value: 3 }, strength: { value: 1.7 } };
  canopyLighting(mat);
  foliageWind(mat, wind, "tree");
  foliageWind(depth, wind, "tree");
  snowSurface(mat, "foliage");
  const shaders = [mat, depth].map((material, i) => {
    const lib = i === 0 ? THREE.ShaderLib.standard : THREE.ShaderLib.depth;
    const shader = { ...lib, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.foliageTime).toBe(wind.time);
    return shader;
  });
  expect(shaders[0].fragmentShader).toContain("#include <normal_fragment_begin>\nnormal *= faceDirection;");
  expect(shaders[1].fragmentShader).not.toContain("normal *= faceDirection;");
  expect(shaders[0].vertexShader).toContain("vSnowUp = inverseTransformDirection(transformedNormal, viewMatrix).y;");
  expect(shaders[0].fragmentShader).toContain("smoothstep(0.28, 0.72, vSnowUp)");
  expect(mat.customProgramCacheKey()).toContain("canopy-lighting-v1|foliage-wind-tree-v2|snow-foliage-v1");
  expect(mat.emissive.getHex()).toBe(0);
  mat.dispose();
  depth.dispose();
});
