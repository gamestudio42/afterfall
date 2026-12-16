import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { RainImpacts, RAIN_IMPACT_CAPACITY } from "../src/rainImpacts";
import type { ReclamationField } from "../src/reclamation";

function setup() {
  const field: ReclamationField = {
    x0: 0,
    z0: 0,
    cell: 1,
    cols: 96,
    rows: 96,
    growth: new Float32Array(96 * 96),
    wear: new Float32Array(96 * 96),
    road: new Uint8Array(96 * 96).fill(1),
    building: new Uint8Array(96 * 96),
    water: new Uint8Array(96 * 96),
    wet: new Uint8Array(96 * 96),
  };
  const scene = new THREE.Scene();
  const impacts = new RainImpacts(scene);
  impacts.reset(field);
  const update = (time = 0, x = 48, rain = 1, distance = 24) => impacts.update(time, new THREE.Vector3(x, 0, 48), rain, 1, distance);
  return { impacts, field, scene, update };
}

function samples(impacts: RainImpacts) {
  const m = new THREE.Matrix4();
  const seeds = impacts.mesh.geometry.getAttribute("impactSeed");
  const result = new Map<string, number[]>();
  for (let i = 0; i < impacts.mesh.count; i++) {
    impacts.mesh.getMatrixAt(i, m);
    result.set(`${m.elements[12]},${m.elements[14]}`, [seeds.getX(i), seeds.getY(i)]);
  }
  return result;
}

it("bounds the batch and animates without per-frame geometry uploads", () => {
  const { impacts, update } = setup();
  update();
  expect(impacts.mesh.count).toBe(RAIN_IMPACT_CAPACITY);
  const version = impacts.mesh.instanceMatrix.version;
  const seeds = impacts.mesh.geometry.getAttribute("impactSeed") as THREE.InstancedBufferAttribute;
  const seedVersion = seeds.version;
  const before = samples(impacts);
  update(10, 49);
  expect(samples(impacts)).toEqual(before);
  expect(impacts.mesh.instanceMatrix.version).toBe(version);
  expect(seeds.version).toBe(seedVersion);
  impacts.dispose();
});

it("keeps overlapping road samples and their phases anchored while panning", () => {
  const { impacts, update } = setup();
  update();
  const before = samples(impacts);
  update(1, 51);
  const after = samples(impacts);
  const overlap = [...after.keys()].filter((p) => before.has(p));
  expect(overlap).toHaveLength(240);
  for (const p of overlap) expect(after.get(p)).toEqual(before.get(p));
  update(2, 48);
  expect(samples(impacts)).toEqual(before);
  impacts.dispose();
});

it("excludes unpaved ground, buildings, water, bridges and map boundaries", () => {
  for (const mask of ["road", "building", "water", "wet"] as const) {
    const { impacts, field, update } = setup();
    field[mask]!.fill(mask === "road" ? 0 : 1);
    update();
    expect(impacts.mesh.count).toBe(0);
    expect(impacts.mesh.visible).toBe(false);
    impacts.dispose();
  }
  const { impacts, update } = setup();
  update(0, -100);
  expect(impacts.mesh.count).toBe(0);
  impacts.dispose();
});

it("hides dry and distant impacts and clears stale samples on map changes", () => {
  const { impacts, field, update } = setup();
  update();
  expect(impacts.mesh.visible).toBe(true);
  update(1, 48, 0);
  expect(impacts.mesh.visible).toBe(false);
  update(2, 48, 1, 100);
  expect(impacts.mesh.visible).toBe(false);
  impacts.reset(null); // winter
  update();
  expect(impacts.mesh.visible).toBe(false);
  expect(impacts.mesh.count).toBe(0);
  impacts.reset(field);
  update();
  expect(impacts.mesh.count).toBe(RAIN_IMPACT_CAPACITY);
  impacts.dispose();
});

it("rejects earth trails even when the shared road mask includes them", () => {
  const { impacts, field, update } = setup();
  const trail = {
    id: "trail",
    rect: { x: 0, y: 0, w: 96, h: 96 },
    horizontal: true,
    trail: true,
    width: 96,
    path: [
      { x: 0, y: 48 },
      { x: 96, y: 48 },
    ],
  };
  impacts.reset(field, undefined, [trail]);
  update();
  expect(impacts.mesh.count).toBe(0);
  impacts.reset(field, undefined, [{ ...trail, path: undefined }]);
  update();
  expect(impacts.mesh.count).toBe(0);
  impacts.reset(field, undefined, [{ ...trail, trail: false }]);
  update();
  expect(impacts.mesh.count).toBe(RAIN_IMPACT_CAPACITY);
  impacts.dispose();
});

it("follows terrain height and normal and disposes its resources", () => {
  const { impacts, field, scene, update } = setup();
  impacts.reset(field, { cols: 2, rows: 2, cell: 96, heights: [0, 96, 0, 96], scale: 1, base: 0 });
  update();
  const m = new THREE.Matrix4();
  impacts.mesh.getMatrixAt(0, m);
  expect(m.elements[13]).toBeCloseTo(m.elements[12] * 0.1 + 0.045, 3);
  const normal = new THREE.Vector3(0, 1, 0).transformDirection(m);
  expect(normal.x).toBeLessThan(0);
  expect(normal.y).toBeGreaterThan(0.9);
  const disposed = vi.fn();
  impacts.mesh.geometry.addEventListener("dispose", disposed);
  (impacts.mesh.material as THREE.Material).addEventListener("dispose", disposed);
  impacts.dispose();
  expect(disposed).toHaveBeenCalledTimes(2);
  expect(scene.children).not.toContain(impacts.mesh);
});
