import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { SnowTracks, SNOW_TRACK_CAPACITY, SURVIVOR_TRACK_CAPACITY, SNOW_TRACK_LIFE } from "../src/snowTracks";
import type { ReclamationField } from "../src/reclamation";

function setup() {
  const field: ReclamationField = {
    x0: 0,
    z0: 0,
    cell: 1,
    cols: 64,
    rows: 64,
    growth: new Float32Array(4096),
    wear: new Float32Array(4096),
    road: new Uint8Array(4096),
    water: new Uint8Array(4096),
    building: new Uint8Array(4096),
  };
  const scene = new THREE.Scene();
  const tracks = new SnowTracks(scene);
  tracks.reset(field);
  const frame = (time: number, x: number, phase: number, infected = false, distance = 30) => {
    tracks.begin(time, distance, 10, 10);
    tracks.track(infected ? 2 : 1, x, 10, 0, phase, 1, infected);
    tracks.end();
  };
  return { field, scene, tracks, frame };
}

it("emits only moving half-steps, never idle, paused or teleported trails", () => {
  const { tracks, frame } = setup();
  frame(0, 10, 0.1);
  frame(0.1, 10.2, 0.3);
  expect(tracks.mesh.count).toBe(0);
  frame(0.2, 10.4, 0.6);
  expect(tracks.mesh.count).toBe(1);
  frame(0.3, 10.4, 0.1); // pose change without movement
  frame(0.3, 10.5, 0.6); // paused
  frame(0.4, 20, 0.1); // teleport
  expect(tracks.mesh.count).toBe(1);
  frame(0.5, 20.2, 0.6);
  expect(tracks.mesh.count).toBe(2);
  tracks.dispose();
});

it("keeps a fixed pool and reserves survivor marks from infected churn", () => {
  const { tracks, frame } = setup();
  for (let i = 0; i < 300; i++) frame(i * 0.01, 10 + (i % 2) * 0.2, i % 2 ? 0.6 : 0.1);
  expect(tracks.mesh.count).toBe(SURVIVOR_TRACK_CAPACITY);
  const births = tracks.mesh.geometry.getAttribute("trackBirth");
  const saved = Array.from(births.array).slice(0, SURVIVOR_TRACK_CAPACITY);
  for (let i = 0; i < 600; i++) frame(3 + i * 0.01, 10 + (i % 2) * 0.2, i % 2 ? 0.6 : 0.1, true);
  expect(tracks.mesh.count).toBe(SNOW_TRACK_CAPACITY);
  expect(tracks.mesh.instanceMatrix.count).toBe(SNOW_TRACK_CAPACITY);
  expect(Array.from(births.array).slice(0, SURVIVOR_TRACK_CAPACITY)).toEqual(saved);
  tracks.dispose();
});

it("rejects roads, water, buildings and positions outside the field", () => {
  for (const mask of ["road", "water", "building"] as const) {
    const { tracks, field, frame } = setup();
    field[mask].fill(1);
    frame(0, 10, 0.1);
    frame(0.1, 10.2, 0.6);
    expect(tracks.mesh.count).toBe(0);
    tracks.dispose();
  }
  const { tracks, frame } = setup();
  frame(0, -2, 0.1);
  frame(0.1, -1.8, 0.6);
  expect(tracks.mesh.count).toBe(0);
  tracks.dispose();
});

it("expires marks and clears history on map changes, rewind and distant views", () => {
  const { tracks, field, frame } = setup();
  frame(0, 10, 0.1);
  frame(0.1, 10.2, 0.6);
  expect(tracks.mesh.visible).toBe(true);
  frame(SNOW_TRACK_LIFE + 1, 10.2, 0.6);
  expect(tracks.mesh.visible).toBe(false);
  frame(0, 10.2, 0.6);
  expect(tracks.mesh.count).toBe(0);
  frame(0.1, 10.4, 0.1);
  expect(tracks.mesh.count).toBe(1);
  tracks.reset(null);
  frame(1, 10.5, 0.6);
  frame(1.1, 10.7, 0.1);
  expect(tracks.mesh.count).toBe(0);
  tracks.reset(field);
  frame(2, 10, 0.1, false, 180);
  frame(2.1, 10.2, 0.6, false, 180);
  expect(tracks.mesh.visible).toBe(false);
  frame(2.2, 10.4, 0.1);
  expect(tracks.mesh.count).toBe(0); // no catch-up trail when zooming back
  tracks.dispose();
});

it("aligns marks to sloped terrain and releases GPU resources", () => {
  const { tracks, field, scene, frame } = setup();
  const terrain = { cols: 2, rows: 2, cell: 64, heights: [0, 64, 0, 64], scale: 1, base: 0 };
  tracks.reset(field, terrain);
  frame(0, 10, 0.1);
  frame(0.1, 10.2, 0.6);
  const matrix = new THREE.Matrix4();
  tracks.mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[13]).toBeCloseTo(matrix.elements[12] * 0.1 + 0.095, 3);
  const normal = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
  expect(normal.x).toBeLessThan(0);
  expect(normal.y).toBeGreaterThan(0.9);
  const disposed = vi.fn();
  tracks.mesh.geometry.addEventListener("dispose", disposed);
  (tracks.mesh.material as THREE.Material).addEventListener("dispose", disposed);
  tracks.dispose();
  expect(disposed).toHaveBeenCalledTimes(2);
  expect(scene.children).not.toContain(tracks.mesh);
});
