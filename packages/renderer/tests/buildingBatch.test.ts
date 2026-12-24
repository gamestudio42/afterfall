import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { BuildingDef, TerrainDef } from "@afterfall/world";
import { BuildingBatch, FLOOR, GROUPS, MODULE, facadeStyle } from "../src/buildingBatch";

function building(index: number, type: string, x: number, floors = 3, w = 10, d = 8): BuildingDef {
  return {
    id: `b${index}`,
    index,
    type: type as BuildingDef["type"],
    zone: "residential" as BuildingDef["zone"],
    rect: { x, y: 0, w, h: d },
    area: w * d,
    floors,
    height: floors * FLOOR + 0.6,
    entrance: { x: x + w / 2, y: -1 },
    facing: { x: 0, y: -1 },
  };
}

function groupOf(batch: BuildingBatch, name: (typeof GROUPS)[number]) {
  return batch.mesh.geometry.groups[GROUPS.indexOf(name)];
}

/** Vertices of one building in one group, read back from the geometry. */
function verticesIn(batch: BuildingBatch, name: (typeof GROUPS)[number]): number[][] {
  const g = groupOf(batch, name);
  const pos = batch.mesh.geometry.getAttribute("position");
  const out: number[][] = [];
  for (let v = g.start; v < g.start + g.count; v++) out.push([pos.getX(v), pos.getY(v), pos.getZ(v)]);
  return out;
}

describe("building batch", () => {
  it("maps building types to facade styles", () => {
    expect(facadeStyle("apartment")).toBe("residential");
    expect(facadeStyle("office")).toBe("office");
    expect(facadeStyle("warehouse")).toBe("industrial");
    expect(facadeStyle("something new")).toBe("residential");
  });

  it("draws one group per material, in the declared order", () => {
    const batch = new BuildingBatch([building(0, "house", 0)]);
    expect(batch.mesh.geometry.groups.map((g) => g.materialIndex)).toEqual(GROUPS.map((_, i) => i));
    expect((batch.mesh.material as THREE.Material[]).length).toBe(GROUPS.length);
    expect(groupOf(batch, "residential").count).toBeGreaterThan(0);
    expect(groupOf(batch, "office").count).toBe(0);
  });

  it("gives a shop a storefront ground floor and its style above it", () => {
    const batch = new BuildingBatch([building(0, "shop", 0, 3)]);
    const front = verticesIn(batch, "storefront");
    expect(front.length).toBeGreaterThan(0);
    expect(Math.max(...front.map((v) => v[1]))).toBeCloseTo(FLOOR, 5);
    const upper = verticesIn(batch, "office");
    expect(Math.min(...upper.map((v) => v[1]))).toBeCloseTo(FLOOR, 5);
    // The facade stops at the last floor line; the band above it is the cornice.
    expect(Math.max(...upper.map((v) => v[1]))).toBeCloseTo(3 * FLOOR, 5);
  });

  it("keeps a one-floor shop on its own style, with no storefront", () => {
    const batch = new BuildingBatch([building(0, "shop", 0, 1)]);
    expect(groupOf(batch, "storefront").count).toBe(0);
  });

  it("raises a parapet above the roof", () => {
    const b = building(0, "office", 0, 2);
    const batch = new BuildingBatch([b]);
    const trim = verticesIn(batch, "trim");
    expect(Math.max(...trim.map((v) => v[1]))).toBeGreaterThan(b.height + 0.3);
    const roof = verticesIn(batch, "roof");
    expect(roof.every((v) => Math.abs(v[1] - b.height) < 1e-6)).toBe(true);
  });

  it("gives each wall of a facade whole bays, so no window is cut by a corner", () => {
    // 13.1 by 5.9 m: neither wall is a whole number of 3.2 m bays as measured.
    const batch = new BuildingBatch([building(4, "house", 0, 2, 13.1, 5.9)]);
    const g = groupOf(batch, "residential");
    const uv = batch.mesh.geometry.getAttribute("uv");
    const pos = batch.mesh.geometry.getAttribute("position");
    const starts = new Set<string>();
    // Each wall is two triangles; read its U span and its length on the ground.
    for (let v = g.start; v < g.start + g.count; v += 6) {
      const us = [0, 1, 2, 3, 4, 5].map((k) => uv.getX(v + k));
      const xs = [0, 1, 2, 3, 4, 5].map((k) => [pos.getX(v + k), pos.getZ(v + k)]);
      const len = Math.max(...xs.map(([x, z]) => Math.hypot(x - xs[0][0], z - xs[0][1])));
      const bays = ((Math.max(...us) - Math.min(...us)) * MODULE) / FLOOR;
      expect(bays).toBeCloseTo(Math.round(bays), 5);
      expect(bays).toBe(Math.round(len / FLOOR));
      starts.add((Math.min(...us) * MODULE).toFixed(3));
    }
    // Every wall starts on the same bay line, a whole number of bays in.
    expect(starts.size).toBe(1);
    const u0 = Number([...starts][0]);
    expect(u0 / FLOOR).toBeCloseTo(Math.round(u0 / FLOOR), 5);
    const vs: number[] = [];
    for (let v = g.start; v < g.start + g.count; v++) vs.push(uv.getY(v));
    // The vertical shift is a whole number of floors.
    const v0 = Math.min(...vs) * MODULE;
    expect(v0 / FLOOR).toBeCloseTo(Math.round(v0 / FLOOR), 5);
  });

  it("maps a ray hit back to its building, whichever group the triangle is in", () => {
    const batch = new BuildingBatch([building(0, "house", 0), building(1, "shop", 30)]);
    const ray = new THREE.Raycaster(new THREE.Vector3(35, 1.5, -20), new THREE.Vector3(0, 0, 1));
    expect(batch.pick(ray)).toBe(1);
    const roofRay = new THREE.Raycaster(new THREE.Vector3(5, 50, 4), new THREE.Vector3(0, -1, 0));
    expect(batch.pick(roofRay)).toBe(0);
  });

  it("keeps ground-floor doorways flush while upper sills project from the wall", () => {
    const batch = new BuildingBatch([building(0, "house", 0)]);
    const rayAt = (height: number) => new THREE.Raycaster(new THREE.Vector3(5, height, -5), new THREE.Vector3(0, 0, 1));
    expect(rayAt(0.78).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(0, 5);
    expect(rayAt(FLOOR + 0.78).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(-0.22, 5);
    batch.dispose();
  });

  it("projects upper window jambs while keeping glass and ground-floor entrances flush", () => {
    for (const [type, halfWidth, head] of [
      ["house", 0.65, 2.5],
      ["office", 1.5, 2.75],
    ] as const) {
      const batch = new BuildingBatch([building(0, type, 0)]);
      const k = 10 / 3 / FLOOR;
      const ray = (x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, -5), new THREE.Vector3(0, 0, 1));
      const left = (1.6 - halfWidth) * k;
      expect(ray(left, FLOOR + 1.5).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(-0.085, 5);
      expect(ray(1.6 * k, FLOOR + 1.5).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(0, 5);
      expect(ray(1.6 * k, FLOOR + head + 0.04).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(-0.085, 5);
      expect(ray(left, 1.5).intersectObject(batch.mesh)[0].point.z).toBeCloseTo(0, 5);
      batch.dispose();
    }
  });

  it("lights windows only where a building glows, and only once the mask has arrived", () => {
    const batch = new BuildingBatch([building(0, "house", 0), building(1, "house", 30)]);
    batch.setColors(0, new THREE.Color(1, 1, 1), new THREE.Color(0.7, 0.7, 0.7), 1);
    batch.setColors(1, new THREE.Color(1, 1, 1), new THREE.Color(0.7, 0.7, 0.7), 0);
    batch.commitColors();
    const glow = batch.mesh.geometry.getAttribute("glow");
    const g = groupOf(batch, "residential");
    const values = new Set<number>();
    for (let v = g.start; v < g.start + g.count; v++) values.add(glow.getX(v));
    expect([...values].sort()).toEqual([0, 1]);

    batch.setNight(1);
    expect(batch.materials.residential.emissiveIntensity).toBe(0);
    batch.setArt({ facade_residential_lit: new THREE.Texture() });
    expect(batch.materials.residential.emissiveIntensity).toBeGreaterThan(0);
    expect(batch.materials.office.emissiveIntensity).toBe(0);
    batch.setNight(0);
    expect(batch.materials.residential.emissiveIntensity).toBe(0);
  });

  it("tints the trim a little darker than the wall, and the roof with its own colour", () => {
    const batch = new BuildingBatch([building(0, "house", 0)]);
    batch.setColors(0, new THREE.Color(1, 0.5, 0.25), new THREE.Color(0.2, 0.2, 0.2), 0);
    const color = batch.mesh.geometry.getAttribute("color");
    expect(color.getX(groupOf(batch, "residential").start)).toBeCloseTo(1, 5);
    expect(color.getX(groupOf(batch, "trim").start)).toBeCloseTo(0.86, 5);
    expect(color.getX(groupOf(batch, "roof").start)).toBeCloseTo(0.2, 5);
  });
});

describe("large cities", () => {
  it("builds a map far bigger than the old stack could take", () => {
    // Ten blocks by ten is 435 buildings and about 43k triangles — smaller than a real
    // imported neighbourhood, and enough to overflow the stack when the groups were
    // concatenated with `push(...array)`.
    const city = Array.from({ length: 435 }, (_, i) => building(i, i % 3 === 0 ? "shop" : "house", (i % 21) * 14, 2 + (i % 4)));
    const batch = new BuildingBatch(city);
    const pos = batch.mesh.geometry.getAttribute("position");
    expect(pos.count).toBeGreaterThan(40_000);
    // Every triangle belongs to a building that exists, read back through the API the
    // renderer itself uses for picking.
    const triangles = pos.count / 3;
    for (let t = 0; t < triangles; t += 97) {
      const owner = batch.ownerOfTriangle(t);
      expect(owner).toBeGreaterThanOrEqual(0);
      expect(owner).toBeLessThan(city.length);
    }
  });
});

describe("landmarks", () => {
  /** Widest radius of a building's geometry in each tenth of its height. */
  function profile(batch: BuildingBatch, height: number, cx: number, cz: number): number[] {
    const pos = batch.mesh.geometry.getAttribute("position");
    const bands = Array.from({ length: 10 }, () => 0);
    // One building, so every vertex in the geometry belongs to it.
    for (let v = 0; v < pos.count; v++) {
      const k = Math.min(9, Math.max(0, Math.floor((pos.getY(v) / height) * 10)));
      bands[k] = Math.max(bands[k], Math.hypot(pos.getX(v) - cx, pos.getZ(v) - cz));
    }
    return bands;
  }

  function tower(landmark: NonNullable<BuildingDef["landmark"]>, height = 330): BuildingBatch {
    const b: BuildingDef = {
      id: "t1",
      index: 0,
      type: "civic" as BuildingDef["type"],
      zone: "downtown" as BuildingDef["zone"],
      rect: { x: 0, y: 0, w: 100, h: 100 },
      footprint: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      area: 10_000,
      floors: Math.round(height / 3.2),
      height,
      landmark,
      entrance: { x: 50, y: -1 },
      facing: { x: 0, y: -1 },
    };
    return new BuildingBatch([b]);
  }

  it("a tower narrows as it rises", () => {
    // OSM maps the Eiffel Tower as the square around its four legs; extruded like a
    // building it is the hall between them, and it needs rings that step in.
    // Vertices only exist at the ring heights, so empty bands carry no width and the
    // comparison runs over the bands that do.
    const bands = profile(tower("tower"), 330, 50, 50).filter((w) => w > 0);
    expect(bands[0]).toBeGreaterThan(40);
    expect(bands[bands.length - 1]).toBeLessThan(bands[0] * 0.4);
    for (let k = 1; k < bands.length; k++) expect(bands[k]).toBeLessThanOrEqual(bands[k - 1] + 0.01);
  });

  it("a lattice tower is open between its legs and reaches its full height", () => {
    const batch = tower("lattice");
    const pos = batch.mesh.geometry.getAttribute("position");
    let top = 0;
    let underArches = 0;
    for (let v = 0; v < pos.count; v++) {
      top = Math.max(top, pos.getY(v));
      // Nothing stands on the ground between the piers: the middle of the base, low down.
      if (pos.getY(v) < 20 && Math.hypot(pos.getX(v) - 50, pos.getZ(v) - 50) < 20) underArches++;
    }
    expect(top).toBeCloseTo(330, 3);
    expect(underArches).toBe(0);
    // Every triangle is iron: no facade, no roof, no shop front.
    const iron = groupOf(batch, "iron");
    expect(iron.count).toBe(pos.count);
  });

  it("a lattice tower is mostly air", () => {
    // Seen from the side, on a 2 m grid: how many cells does the tower cover? The solid
    // taper of the same outline covers its whole silhouette; a lattice leaves most of it
    // open between the members.
    const covered = (batch: BuildingBatch) => {
      const pos = batch.mesh.geometry.getAttribute("position");
      const cells = new Set<number>();
      for (let v = 0; v < pos.count; v += 3) {
        const p = [0, 1, 2].map((k) => [pos.getX(v + k), pos.getY(v + k)]);
        const x0 = Math.floor(Math.min(...p.map((q) => q[0])) / 2),
          x1 = Math.floor(Math.max(...p.map((q) => q[0])) / 2);
        const y0 = Math.floor(Math.min(...p.map((q) => q[1])) / 2),
          y1 = Math.floor(Math.max(...p.map((q) => q[1])) / 2);
        const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const cx = x * 2 + 1,
              cy = y * 2 + 1;
            const w1 = ((p[1][0] - cx) * (p[2][1] - cy) - (p[2][0] - cx) * (p[1][1] - cy)) / area;
            const w2 = ((p[2][0] - cx) * (p[0][1] - cy) - (p[0][0] - cx) * (p[2][1] - cy)) / area;
            if (w1 >= 0 && w2 >= 0 && w1 + w2 <= 1) cells.add(y * 1000 + x);
          }
      }
      return cells.size;
    };
    expect(covered(tower("lattice"))).toBeLessThan(covered(tower("tower")) * 0.6);
  });

  it("a pyramid narrows to an apex", () => {
    const bands = profile(tower("pyramid", 120), 120, 50, 50).filter((w) => w > 0);
    expect(bands[bands.length - 1]).toBeLessThan(bands[0] * 0.15);
  });

  it("a stepped pyramid has terraces, a platform and a temple on it", () => {
    const batch = tower("stepped", 30);
    const pos = batch.mesh.geometry.getAttribute("position");
    const nrm = batch.mesh.geometry.getAttribute("normal");
    // Flat, upward faces at distinct heights: one per terrace, the platform and the roof.
    const levels = new Set<number>();
    for (let v = 0; v < pos.count; v++) if (nrm.getY(v) > 0.99) levels.add(Math.round(pos.getY(v) * 10));
    expect(levels.size).toBeGreaterThanOrEqual(7);
    // The temple: the top 15% of the height stands on a narrow part of the base.
    const bands = profile(batch, 30, 50, 50);
    expect(bands[9]).toBeLessThan(bands[0] * 0.3);
    // Real stairs: far more upward faces than terraces, and the temple's doorways in the dark tone.
    let treads = 0;
    for (let v = 0; v < pos.count; v++) if (nrm.getY(v) > 0.99) treads++;
    expect(treads).toBeGreaterThan(4 * 50 * 6);
    expect(groupOf(batch, "roof").count).toBe(4 * 6);
  });

  it("an amphitheatre is open over its arena", () => {
    const batch = tower("amphitheatre", 40);
    const pos = batch.mesh.geometry.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      // Nothing above the arena floor's height in the middle of the bowl.
      if (Math.hypot(pos.getX(v) - 50, pos.getZ(v) - 50) < 20) expect(pos.getY(v)).toBeLessThan(40 * 0.15);
    }
    // And the outer wall stands to the full height.
    expect(Math.max(...Array.from({ length: pos.count }, (_, v) => pos.getY(v)))).toBeCloseTo(40, 3);
  });

  it("an amphitheatre is arcaded, stands whole only on its north side, and shows its hypogeum", () => {
    // The Colosseum: an ellipse 189 by 156 m, 48 m tall.
    const ellipse = Array.from({ length: 96 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      return { x: 100 + Math.cos(a) * 94.5, y: 100 + Math.sin(a) * 78 };
    });
    const b: BuildingDef = {
      id: "col",
      index: 0,
      type: "civic" as BuildingDef["type"],
      zone: "downtown" as BuildingDef["zone"],
      rect: { x: 5.5, y: 22, w: 189, h: 156 },
      footprint: ellipse,
      area: Math.round(Math.PI * 94.5 * 78),
      floors: 15,
      height: 48,
      landmark: "amphitheatre",
      entrance: { x: 100, y: 180 },
      facing: { x: 0, y: 1 },
    };
    const pos = new BuildingBatch([b]).mesh.geometry.getAttribute("position");
    let north = 0;
    let south = 0;
    let arena = 0;
    let arched = 0;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v) - 100;
      const y = pos.getY(v);
      const z = pos.getZ(v) - 100;
      // On the outer wall: the ellipse's own radius there, give or take its thickness.
      const r = Math.hypot(x / 94.5, z / 78);
      if (r > 0.97) {
        if (z < -60) north = Math.max(north, y);
        if (z > 60) south = Math.max(south, y);
      }
      // Arch crowns: curved soffits, vertices neither on a storey line nor on the ground.
      if (r > 0.97 && y > 2 && y < 10 && Math.abs(y - Math.round(y)) > 0.05) arched++;
      if (Math.hypot(x / (94.5 * 0.4), z / (78 * 0.4)) < 1) arena = Math.max(arena, y);
    }
    // The outer wall stands to its attic on the north and is gone on the south.
    expect(north).toBeCloseTo(48, 3);
    expect(south).toBeLessThan(5);
    expect(arched).toBeGreaterThan(500);
    // Inside the arena, only the hypogeum's low walls and the relaid floor: no seating over it.
    expect(arena).toBeGreaterThan(1);
    expect(arena).toBeLessThan(5);
  });

  it("a watchtower is plain masonry with merlons over its parapet and loopholes, no facade", () => {
    const batch = tower("watchtower", 11);
    const pos = batch.mesh.geometry.getAttribute("position");
    let top = 0;
    for (let v = 0; v < pos.count; v++) top = Math.max(top, pos.getY(v));
    // Parapet 0.7 m and merlons 0.9 m over the roof.
    expect(top).toBeCloseTo(11 + 0.7 + 0.9, 3);
    // Plain stone and its arched loopholes in the dark tone: no facade, so no office windows.
    const loopholes = groupOf(batch, "roof").count;
    expect(loopholes).toBeGreaterThan(0);
    expect(groupOf(batch, "trim").count + loopholes).toBe(pos.count);
  });

  it("a great pyramid is coursed, its top lost, with its entrance on the north", () => {
    const batch = tower("pyramid", 139);
    const pos = batch.mesh.geometry.getAttribute("position");
    const nrm = batch.mesh.geometry.getAttribute("normal");
    const treads = new Set<number>();
    let top = 0;
    for (let v = 0; v < pos.count; v++) {
      if (nrm.getY(v) > 0.99 && pos.getY(v) > 2 && pos.getY(v) < 138) treads.add(Math.round(pos.getY(v) * 10));
      top = Math.max(top, pos.getY(v));
    }
    // Dozens of courses, each a flat tread.
    expect(treads.size).toBeGreaterThan(40);
    // The mast over the lost apex stands above the drawn height.
    expect(top).toBeGreaterThan(139);
    // The doorways in the dark tone, on the north face (y < 50 in the map, so z < 50).
    const dark = groupOf(batch, "roof");
    expect(dark.count).toBeGreaterThan(0);
    for (let v = dark.start; v < dark.start + dark.count; v++) expect(pos.getZ(v)).toBeLessThan(50);
    // A small pyramid keeps its smooth faces.
    expect(tower("pyramid", 20).mesh.geometry.getAttribute("position").count).toBeLessThan(200);
  });

  it("a rock-cut facade is carved on the side the door faces, proud of the rock", () => {
    // Door to the north (y = -1): the carving stands out of the north face, at y < 0.
    const batch = tower("rockcut", 39);
    const pos = batch.mesh.geometry.getAttribute("position");
    let north = Infinity;
    let south = -Infinity;
    let top = 0;
    for (let v = 0; v < pos.count; v++) {
      north = Math.min(north, pos.getZ(v));
      south = Math.max(south, pos.getZ(v));
      top = Math.max(top, pos.getY(v));
    }
    expect(north).toBeLessThan(-0.9);
    expect(north).toBeGreaterThan(-3);
    // The cliff runs on behind the outline, by under a third of the facade's width.
    expect(south).toBeGreaterThan(100);
    expect(south).toBeLessThan(100 + 39 * 0.64 * 0.31);
    // The rock rises in a crest behind the facade.
    expect(top).toBeGreaterThan(39);
    // And the doorway is there, in the darker tone.
    expect(groupOf(batch, "roof").count).toBeGreaterThan(0);
  });

  it("a dome rises from a hall on a platform to a finial", () => {
    const batch = tower("dome", 60);
    const bands = profile(batch, 60, 50, 50);
    // The platform is the whole footprint; the dome near the top is much narrower.
    expect(bands[0]).toBeGreaterThan(60);
    expect(bands[8]).toBeLessThan(bands[0] * 0.4);
    const pos = batch.mesh.geometry.getAttribute("position");
    let top = 0;
    for (let v = 0; v < pos.count; v++) top = Math.max(top, pos.getY(v));
    expect(top).toBeCloseTo(60, 3);
  });

  it("a domed hall is the Taj Mahal's: iwans with doorways, a slim onion, kiosks round it", () => {
    const h = 73;
    const batch = tower("dome", h);
    const trim = verticesIn(batch, "trim");
    // The hall's cut corners: something stands on the diagonal well inside the platform's corner.
    const diagonal = trim.filter(([x, y, z]) => y > h * 0.2 && y < h * 0.4 && Math.abs(x - 50 - (z - 50)) < 0.5);
    const reach = Math.max(...diagonal.map(([x, , z]) => Math.hypot(x - 50, z - 50)));
    expect(reach).toBeLessThan(30 * Math.SQRT2 * 0.95);
    // The iwan is cut into the face it stands on: surfaces set back from its front.
    const front = trim.filter(([x, y, z]) => Math.abs(x - 50) < 12 && y > h * 0.2 && y < h * 0.3 && z < 25);
    const depths = front.map(([, , z]) => z);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(2);
    // Its doorway is in the darker tone.
    expect(verticesIn(batch, "roof").length).toBeGreaterThan(0);
    // The onion is about two fifths of the hall across at its widest, not the whole roof.
    const onion = trim.filter(([, y]) => y > h * 0.66 && y < h * 0.72).map(([x, , z]) => Math.hypot(x - 50, z - 50));
    const widest = Math.max(...onion.filter((r) => r < 20));
    expect(widest * 2).toBeGreaterThan(60 * 0.4);
    expect(widest * 2).toBeLessThan(60 * 0.55);
    // Four kiosks on the roof round it, one in each quarter.
    const kiosks = trim.filter(([x, y, z]) => y > h * 0.55 && y < h * 0.6 && Math.hypot(x - 50, z - 50) > 15);
    const quarters = new Set(kiosks.map(([x, , z]) => `${Math.sign(x - 50)}${Math.sign(z - 50)}`));
    expect(quarters.size).toBe(4);
  });

  it("a spire is slender at the top, an obelisk narrows once", () => {
    const spire = profile(tower("spire"), 330, 50, 50).filter((w) => w > 0);
    expect(spire[spire.length - 1]).toBeLessThan(spire[0] * 0.1);
    const obelisk = profile(tower("obelisk"), 330, 50, 50).filter((w) => w > 0);
    expect(obelisk[obelisk.length - 1]).toBeLessThan(obelisk[0] * 0.1);
  });

  it("a church is a nave under a roof, with no facade above its eaves", () => {
    // Sé cathedral: 4,800 m², 26 m tall. It was the footprint drawn in to a point, in
    // the facade, windows and all.
    const batch = tower("spire", 26);
    const facade = ["residential", "office", "industrial", "storefront"] as const;
    const walls = facade.flatMap((g) => verticesIn(batch, g));
    expect(walls.length).toBeGreaterThan(0);
    const eave = Math.max(...walls.map((v) => v[1]));
    expect(eave).toBeLessThan(26 * 0.5);
    // Walls stand upright on the footprint's edge.
    for (const [x, , z] of walls) expect(Math.min(x, z, 100 - x, 100 - z)).toBeLessThan(1e-6);
    // The roof rises from the eaves to a ridge well inside, in the roof tile.
    const roof = verticesIn(batch, "roof");
    expect(Math.min(...roof.map((v) => v[1]))).toBeCloseTo(eave, 5);
    expect(Math.max(...roof.map((v) => v[1]))).toBeGreaterThan(eave + 3);
    // A tall church carries a tower and a spire to its tagged height.
    const steeple = verticesIn(tower("spire", 70), "roof");
    expect(Math.max(...steeple.map((v) => v[1]))).toBeCloseTo(70, 5);
    const near = steeple.filter((v) => v[1] > 60);
    for (const [x, , z] of near) expect(Math.hypot(x - 50, z - 50)).toBeLessThan(8);
  });

  it("a tall, slim building tapers even without a landmark tag", () => {
    const b: BuildingDef = {
      ...building(0, "office", 0, 10, 12, 12),
      height: 90,
      floors: 28,
    };
    const batch = new BuildingBatch([b]);
    const bands = profile(batch, 90, 6, 6).filter((w) => w > 0);
    expect(bands[bands.length - 1]).toBeLessThan(bands[0] * 0.85);
  });
});

describe("a courtyard", () => {
  it("leaves the roof open over the yard and walls it", () => {
    const outer = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
      { x: 0, y: 40 },
    ];
    const yard = [
      { x: 12, y: 12 },
      { x: 28, y: 12 },
      { x: 28, y: 28 },
      { x: 12, y: 28 },
    ];
    const b: BuildingDef = {
      ...building(0, "apartment", 0, 4, 40, 40),
      footprint: outer,
      holes: [yard],
      area: 40 * 40 - 16 * 16,
    };
    const batch = new BuildingBatch([b]);
    const pos = batch.mesh.geometry.getAttribute("position");
    // No roof triangle may cover the middle of the yard; one vertex inside it is enough to
    // catch a cap that ignored the hole.
    const roofGroup = GROUPS.indexOf("roof");
    const range = batch.mesh.geometry.groups[roofGroup];
    let inside = 0;
    for (let v = range.start; v < range.start + range.count; v++) {
      const x = pos.getX(v);
      const z = pos.getZ(v);
      if (x > 13 && x < 27 && z > 13 && z < 27) inside++;
    }
    expect(inside).toBe(0);
    // And the yard has walls of its own: the residential group holds the building's four
    // sides plus the four of the courtyard.
    const wallVerts = batch.mesh.geometry.groups[GROUPS.indexOf("residential")].count;
    const solid = new BuildingBatch([{ ...b, holes: undefined }]);
    expect(wallVerts).toBeGreaterThan(solid.mesh.geometry.groups[GROUPS.indexOf("residential")].count);
  });
});

describe("recolouring", () => {
  const city = [building(0, "house", 0, 0, 10, 10), building(1, "office", 20, 0, 12, 12), building(2, "shop", 40, 0, 10, 10)];
  const ranges = (batch: BuildingBatch) => (batch.mesh.geometry.getAttribute("color") as THREE.BufferAttribute).updateRanges;
  const version = (batch: BuildingBatch) => (batch.mesh.geometry.getAttribute("color") as THREE.BufferAttribute).version;

  it("sends nothing when no building changed colour", () => {
    // The game repaints every building five times a second; the whole colour buffer of a
    // real map is megabytes, and almost every repaint is the colour it already has.
    const batch = new BuildingBatch(city);
    const wall = new THREE.Color(0.5, 0.4, 0.3);
    city.forEach((_, i) => batch.setColors(i, wall, wall, 0));
    batch.commitColors();
    const sent = version(batch);
    city.forEach((_, i) => batch.setColors(i, wall, wall, 0));
    batch.commitColors();
    expect(version(batch)).toBe(sent);
  });

  it("sends only the building that changed", () => {
    const batch = new BuildingBatch(city);
    const wall = new THREE.Color(0.5, 0.4, 0.3);
    city.forEach((_, i) => batch.setColors(i, wall, wall, 0));
    batch.commitColors();
    ranges(batch).length = 0;
    const sent = version(batch);
    batch.setColors(1, new THREE.Color(0.9, 0.5, 0.2), wall, 1);
    batch.commitColors();
    expect(version(batch)).toBeGreaterThan(sent);
    const color = batch.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
    const covered = ranges(batch).reduce((n, r) => n + r.count, 0);
    expect(covered).toBeGreaterThan(0);
    expect(covered).toBeLessThan(color.array.length);
    // Every vertex inside the ranges belongs to building 1, and it wears the new colour.
    for (const r of ranges(batch)) {
      for (let k = r.start; k < r.start + r.count; k += 3) {
        expect(batch.ownerOfTriangle(Math.floor(k / 9))).toBe(1);
      }
    }
    const glow = batch.mesh.geometry.getAttribute("glow") as THREE.BufferAttribute;
    expect(Array.from(glow.array as Float32Array).filter((g) => g === 1).length).toBeGreaterThan(0);
  });
});

describe("spatial building sectors", () => {
  const city = () => [building(0, "house", -170), building(1, "shop", 0), building(2, "office", 190, 12)];

  it("shares vertex attributes and submits each original vertex exactly once", () => {
    const batch = new BuildingBatch(city(), undefined, undefined, 80);
    const source = batch.mesh.geometry;
    expect(source.drawRange.count).toBe(0);
    expect(batch.mesh.children.length).toBe(3);
    const seen = new Set<number>();
    let submitted = 0;
    const p = new THREE.Vector3();
    for (const child of batch.mesh.children) {
      const sector = child as THREE.Mesh;
      for (const name of Object.keys(source.attributes)) expect(sector.geometry.getAttribute(name)).toBe(source.getAttribute(name));
      expect(sector.material).toBe(batch.mesh.material);
      const index = sector.geometry.index!;
      for (let i = 0; i < index.count; i++) {
        const v = index.getX(i);
        seen.add(v);
        submitted++;
        p.fromBufferAttribute(source.getAttribute("position"), v);
        expect(sector.geometry.boundingBox!.containsPoint(p)).toBe(true);
      }
      expect(sector.geometry.groups.reduce((n, g) => n + g.count, 0)).toBe(index.count);
      expect(sector.castShadow && sector.receiveShadow).toBe(true);
    }
    expect(submitted).toBe(source.getAttribute("position").count);
    expect(seen.size).toBe(submitted);
    batch.dispose();
  });

  it("culls independent sectors and preserves roof picking", () => {
    const source = city(),
      batch = new BuildingBatch(source, undefined, undefined, 80);
    const legacy = new BuildingBatch(source, undefined, undefined, 0);
    batch.mesh.updateMatrixWorld(true);
    for (const b of source) {
      const ray = new THREE.Raycaster(new THREE.Vector3(b.rect.x + 5, 100, 4), new THREE.Vector3(0, -1, 0));
      expect(batch.pick(ray)).toBe(b.index);
      expect(batch.pick(ray)).toBe(legacy.pick(ray));
    }
    const camera = new THREE.OrthographicCamera(-25, 25, 25, -25, 0.1, 200);
    camera.position.set(5, 100, 4);
    camera.lookAt(5, 0, 4);
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    expect(batch.mesh.children.filter((c) => frustum.intersectsObject(c)).length).toBe(1);
    batch.dispose();
    legacy.dispose();
  });

  it("repaints the shared buffers and disposes every sector geometry", () => {
    const batch = new BuildingBatch(city(), undefined, undefined, 80);
    batch.setColors(1, new THREE.Color(0.8, 0.4, 0.2), new THREE.Color(0.2, 0.2, 0.2), 1);
    batch.commitColors();
    const source = batch.mesh.geometry;
    for (const child of batch.mesh.children) {
      const geo = (child as THREE.Mesh).geometry;
      expect((geo.getAttribute("color") as THREE.BufferAttribute).version).toBeGreaterThan(0);
      for (let i = 0; i < geo.index!.count; i++) {
        const vertex = geo.index!.getX(i);
        expect(geo.getAttribute("glow").getX(vertex)).toBe(batch.ownerOfTriangle(Math.floor(vertex / 3)) === 1 ? 1 : 0);
      }
    }
    let disposed = 0;
    for (const geo of [source, ...batch.mesh.children.map((c) => (c as THREE.Mesh).geometry)])
      geo.addEventListener("dispose", () => disposed++);
    batch.dispose();
    expect(disposed).toBe(4);
  });

  it("bounds the complete building beyond its nominal sector and above terrain", () => {
    const terrain: TerrainDef = {
      cell: 10,
      cols: 41,
      rows: 2,
      heights: Array.from({ length: 82 }, (_, i) => (i % 41) * 40),
      scale: 1,
      base: 0,
    };
    const b = building(0, "house", 190, 3, 100, 8);
    const batch = new BuildingBatch([b], terrain, undefined, 80);
    const sector = batch.mesh.children[0] as THREE.Mesh;
    expect(sector.geometry.boundingBox!.min.x).toBeLessThan(240); // The nominal sector starts at x = 240.
    expect(sector.geometry.boundingBox!.max.x).toBeGreaterThanOrEqual(290);
    expect(sector.geometry.boundingBox!.min.y).toBeGreaterThan(70);
    const p = new THREE.Vector3();
    for (let i = 0; i < sector.geometry.index!.count; i++) {
      p.fromBufferAttribute(sector.geometry.getAttribute("position"), sector.geometry.index!.getX(i));
      expect(sector.geometry.boundingBox!.containsPoint(p)).toBe(true);
    }
    batch.dispose();
  });

  it("automatically partitions large building sets", () => {
    const buildings = Array.from({ length: 512 }, (_, i) => building(i, "warehouse", i * 12, 1));
    const batch = new BuildingBatch(buildings);
    expect(batch.mesh.children.length).toBeGreaterThan(1);
    expect(batch.mesh.geometry.drawRange.count).toBe(0);
    batch.dispose();
  });

  it("keeps small maps on the original submission path", () => {
    const batch = new BuildingBatch(city());
    expect(batch.mesh.children).toHaveLength(0);
    expect(batch.mesh.geometry.drawRange.count).toBe(Infinity);
    batch.dispose();
  });
});
