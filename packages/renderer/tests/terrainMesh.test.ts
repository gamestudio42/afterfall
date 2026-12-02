import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { heightAt, type BuildingDef, type CityMap, type TerrainDef } from "@afterfall/world";
import { cityWallGeometry } from "../src/cityMeshes";
import { buildMonuments } from "../src/monuments";
import { drape, groundGrid, groundNormal, rayGround, terrainTop, tileMesh } from "../src/terrainMesh";
import { orient } from "../src/props";
import { BuildingBatch, buildingSeat } from "../src/buildingBatch";

/** A 40 m slope over a 100 m map: the ground rises 0.4 m per metre of x. */
function slope(): TerrainDef {
  const cell = 4;
  const cols = 26;
  const heights: number[] = [];
  for (let r = 0; r < cols; r++) for (let c = 0; c < cols; c++) heights.push(c * cell * 0.4 * 10);
  return { cell, cols, rows: cols, heights, scale: 1, base: 0 };
}

describe("draping flat ground over the relief", () => {
  it("leaves a flat map alone", () => {
    const g = new THREE.PlaneGeometry(50, 50);
    expect(drape(g, undefined)).toBe(g);
  });

  it("splits a big plane until it can follow the slope, and lays every vertex on it", () => {
    const t = slope();
    const g = new THREE.PlaneGeometry(40, 40);
    g.rotateX(-Math.PI / 2);
    g.translate(30, 0.04, 30);
    const d = drape(g, t);
    const p = d.getAttribute("position");
    expect(p.count).toBeGreaterThan(100);
    for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBeCloseTo(0.04 + heightAt(t, p.getX(i), p.getZ(i)), 4);
    // The normals lean back from the slope.
    expect(d.getAttribute("normal").getX(0)).toBeLessThan(-0.2);
  });

  it("keeps the attributes it does not know, interpolated", () => {
    const g = new THREE.PlaneGeometry(40, 40);
    g.rotateX(-Math.PI / 2);
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(4 * 4).fill(0.5), 4));
    const d = drape(g, slope());
    expect(d.getAttribute("color").itemSize).toBe(4);
    expect(d.getAttribute("color").getW(7)).toBeCloseTo(0.5, 6);
  });
});

describe("the base ground", () => {
  it("is one quad on a flat map and a grid on a hillside", () => {
    expect(groundGrid(0, 0, 100, 100, -0.05, undefined).getAttribute("position").count).toBe(4);
    const t = slope();
    const g = groundGrid(0, 0, 100, 100, -0.05, t);
    const p = g.getAttribute("position");
    expect(p.count).toBe(26 * 26);
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    expect(top).toBeCloseTo(-0.05 + terrainTop(t), 3);
  });
});

describe("picking the ground", () => {
  it("finds the plane on a flat map", () => {
    const hit = rayGround(new THREE.Vector3(10, 50, 10), new THREE.Vector3(0, -1, 0), undefined, 0)!;
    expect(hit.x).toBeCloseTo(10, 6);
    expect(hit.y).toBeCloseTo(0, 6);
  });

  it("finds the hillside where the ray meets it, not the plane below", () => {
    const t = slope();
    // Looking down at 45 degrees, from x = 0 towards +x, over ground that rises 0.4 per metre.
    const dir = new THREE.Vector3(1, -1, 0).normalize();
    const hit = rayGround(new THREE.Vector3(0, 60, 50), dir, t, terrainTop(t))!;
    expect(hit).not.toBeNull();
    // The ray is at 60 - x; the ground at 0.4 x: they meet at x = 60 / 1.4.
    expect(hit.x).toBeCloseTo(60 / 1.4, 1);
    expect(hit.y).toBeCloseTo(heightAt(t, hit.x, hit.z), 1);
  });
});

describe("a building on a slope", () => {
  it("stands on the lowest ground under its outline", () => {
    const b: BuildingDef = {
      id: "b",
      index: 0,
      type: "house",
      zone: "residential",
      rect: { x: 40, y: 40, w: 10, h: 10 },
      area: 100,
      floors: 2,
      height: 7,
      entrance: { x: 45, y: 39 },
      facing: { x: 0, y: -1 },
    };
    const t = slope();
    const batch = new BuildingBatch([b], t);
    const p = batch.mesh.geometry.getAttribute("position");
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < p.count; i++) {
      min = Math.min(min, p.getY(i));
      max = Math.max(max, p.getY(i));
    }
    // The low side is at x = 40, 16 m up the slope.
    expect(min).toBeCloseTo(16, 3);
    expect(max).toBeCloseTo(16 + 7 + 0.55, 1);
    // The facade shader measures grime from that base.
    expect(batch.mesh.geometry.getAttribute("groundY").getX(0)).toBeCloseTo(16, 3);
  });
});

describe("a building on a steep slope", () => {
  it("stands on its foot and grows taller downhill until its roof clears the hill", () => {
    // 1 m of rise per metre of x: across a 10 m house the ground climbs 10 m, past its 7 m roof.
    const cell = 4;
    const cols = 26;
    const heights: number[] = [];
    for (let r = 0; r < cols; r++) for (let c = 0; c < cols; c++) heights.push(c * cell * 10);
    const t: TerrainDef = { cell, cols, rows: cols, heights, scale: 1, base: 0 };
    const b: BuildingDef = {
      id: "b",
      index: 0,
      type: "house",
      zone: "residential",
      rect: { x: 40, y: 40, w: 10, h: 10 },
      area: 100,
      floors: 2,
      height: 7,
      entrance: { x: 45, y: 39 },
      facing: { x: 0, y: -1 },
    };
    const seat = buildingSeat(b, t);
    // On the lowest ground, never raised above it: no plinth, no door in the air.
    expect(seat.base).toBeCloseTo(40, 3);
    expect(seat.foot).toBeCloseTo(40, 3);
    // Taller by whole storeys, until the roof clears the highest ground (50) by 2.5 m.
    expect(seat.base + seat.height).toBeGreaterThanOrEqual(52.5);
    expect(seat.base + seat.height).toBeLessThan(52.5 + 3.2);
    expect((seat.height - 7) / 3.2).toBeCloseTo(Math.round((seat.height - 7) / 3.2), 6);
    const p = new BuildingBatch([b], t).mesh.geometry.getAttribute("position");
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < p.count; i++) {
      min = Math.min(min, p.getY(i));
      max = Math.max(max, p.getY(i));
    }
    expect(min).toBeCloseTo(40, 3);
    expect(max).toBeGreaterThan(52.5);
  });

  it("keeps its own height on a gentle slope and on a flat map", () => {
    const b = { rect: { x: 0, y: 0, w: 10, h: 10 }, height: 7 } as BuildingDef;
    expect(buildingSeat(b, undefined)).toEqual({ base: 0, foot: 0, height: 7 });
    expect(buildingSeat(b, slope()).height).toBe(7);
  });
});

describe("a city wall", () => {
  const city = {
    walls: [
      {
        id: "w",
        path: [
          { x: 10, y: 50 },
          { x: 90, y: 50 },
        ],
        height: 6,
        width: 5,
      },
    ],
  } as unknown as CityMap;

  it("stands its height with merlons above the walk, from below the ground", () => {
    const g = cityWallGeometry(city)!;
    const p = g.getAttribute("position");
    let low = Infinity;
    let high = -Infinity;
    let merlonTops = 0;
    for (let i = 0; i < p.count; i++) {
      low = Math.min(low, p.getY(i));
      high = Math.max(high, p.getY(i));
      if (p.getY(i) > 6.5) merlonTops++;
    }
    expect(low).toBeCloseTo(-0.6, 3);
    expect(high).toBeCloseTo(6 + 1.1, 3);
    // About one merlon every 2.4 m on each side over 80 m.
    expect(merlonTops).toBeGreaterThan(30 * 2 * 6);
  });

  it("rides the ground on a hillside", () => {
    const g = cityWallGeometry({ ...city, terrain: slope() } as CityMap)!;
    const p = g.getAttribute("position");
    let eastTop = -Infinity;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 85) eastTop = Math.max(eastTop, p.getY(i));
    // At x = 90 the ground is 36 m up: the wall stands on it.
    expect(eastTop).toBeGreaterThan(36 + 6);
  });

  it("is nothing on a map without walls", () => {
    expect(cityWallGeometry({} as CityMap)).toBeNull();
  });
});

describe("monuments", () => {
  it("stand a figure on its pedestal, and Christ's arms span nearly its height", () => {
    const city = {
      monuments: [{ id: "c", x: 50, y: 50, kind: "open-arms", height: 30, pedestal: 8 }],
      terrain: slope(),
    } as unknown as CityMap;
    const mesh = buildMonuments(city)!;
    const p = mesh.geometry.getAttribute("position");
    let top = -Infinity;
    let west = Infinity;
    let east = -Infinity;
    for (let i = 0; i < p.count; i++) {
      top = Math.max(top, p.getY(i));
      west = Math.min(west, p.getX(i));
      east = Math.max(east, p.getX(i));
    }
    const ground = heightAt(slope(), 50, 50);
    expect(top).toBeCloseTo(ground + 8 + 30, 3);
    expect(east - west).toBeGreaterThan(30 * 0.9);
  });

  it("draw Christ the Redeemer's robe broader at the shoulders than at the feet, head bowed, hands full size", () => {
    const city = { monuments: [{ id: "c", x: 0, y: 0, kind: "open-arms", height: 30, pedestal: 8 }] } as unknown as CityMap;
    const p = buildMonuments(city)!.geometry.getAttribute("position");
    const across = (y0: number, y1: number) => {
      let w = 0;
      let d = 0;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) - 8;
        if (y < y0 * 30 || y > y1 * 30) continue;
        w = Math.max(w, Math.abs(p.getX(i)));
        d = Math.max(d, Math.abs(p.getZ(i)));
      }
      return { w, d };
    };
    const feet = across(0.02, 0.1);
    const chest = across(0.62, 0.66);
    expect(chest.w).toBeGreaterThan(feet.w * 1.15);
    // Wider than it is deep, as a figure is.
    expect(feet.d).toBeLessThan(feet.w * 0.85);
    // Above the chin the head sits in front of the body's axis.
    let front = -Infinity;
    let back = Infinity;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) - 8 < 0.93 * 30) continue;
      front = Math.max(front, p.getZ(i));
      back = Math.min(back, p.getZ(i));
    }
    expect(front + back).toBeGreaterThan(0.5);
    // 28 m from hand to hand, and each hand a tenth of the figure, not a stub at the cuff.
    const reach = across(0.7, 0.9).w;
    expect(reach * 2).toBeGreaterThan(27);
    expect(reach * 2).toBeLessThan(30);
    // The sleeve ends where its hem hangs; past it only the hand.
    const cuff = across(0.6, 0.745).w;
    expect(reach - cuff).toBeGreaterThan(2.5);
  });

  it("is nothing on a map without them", () => {
    expect(buildMonuments({} as CityMap)).toBeNull();
  });
});

describe("a car on a slope", () => {
  it("leans with the ground under it, and stands level on a flat map", () => {
    const flat = groundNormal(undefined, 5, 5, 2);
    expect(flat[1]).toBe(1);
    expect(Math.abs(flat[0]) + Math.abs(flat[2])).toBe(0);
    // 0.4 m up per metre of x: the normal leans back against the slope, 21.8 degrees.
    const n = groundNormal(slope(), 50, 50, 2);
    expect(Math.acos(n[1]) * (180 / Math.PI)).toBeCloseTo(21.8, 1);
    expect(n[0]).toBeLessThan(0);
    // A car turned along the street and leant onto it: its up axis is the ground's normal.
    const q = orient({ x: 0, z: 0, rot: 0.7, scale: 1, up: n }, new THREE.Quaternion());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    expect(up.x).toBeCloseTo(n[0], 6);
    expect(up.y).toBeCloseTo(n[1], 6);
    // Without a normal it only turns.
    const level = new THREE.Vector3(0, 1, 0).applyQuaternion(orient({ x: 0, z: 0, rot: 0.7, scale: 1 }, new THREE.Quaternion()));
    expect(level.y).toBeCloseTo(1, 6);
  });
});

describe("a large map's ground", () => {
  it("is cut into tiles the camera can leave out, keeping every triangle", () => {
    // A 1600 m lawn, laid over the relief in 4 m triangles.
    const plane = new THREE.PlaneGeometry(1600, 1600, 400, 400);
    plane.rotateX(-Math.PI / 2);
    plane.translate(800, 0, 800);
    const mesh = new THREE.Mesh(plane, new THREE.MeshStandardMaterial());
    mesh.name = "lawn";
    mesh.receiveShadow = true;
    const parts = tileMesh(mesh, 160);
    expect(parts.length).toBe(100);
    const tris = parts.reduce((n, m) => n + m.geometry.getAttribute("position").count / 3, 0);
    expect(tris).toBe(400 * 400 * 2);
    for (const m of parts) {
      const box = m.geometry.boundingBox!;
      // Each part lies in its own tile, give or take one triangle across its edge.
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(160 + 4.01);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(160 + 4.01);
      expect(m.name).toBe("lawn");
      expect(m.receiveShadow).toBe(true);
      expect(m.material).toBe(mesh.material);
    }
    // A mesh that fits in one tile is left as it is.
    const lawn = new THREE.PlaneGeometry(50, 50, 10, 10);
    lawn.rotateX(-Math.PI / 2);
    lawn.translate(40, 0, 40);
    const small = new THREE.Mesh(lawn);
    expect(tileMesh(small, 160)).toEqual([small]);
  });
});
