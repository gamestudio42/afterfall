import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { generateCity, heightAt, NavGrid, type CityMap } from "@afterfall/world";
import { buildRailCrossings } from "../src/railCrossings";

function fixture(angle = 0): CityMap {
  const p = (x: number, y: number) => ({
    x: 100 + x * Math.cos(angle) - y * Math.sin(angle),
    y: 100 + x * Math.sin(angle) + y * Math.cos(angle),
  });
  return {
    ...generateCity({ seed: 42 }),
    buildings: [],
    parks: [],
    roads: [{ id: "street", rect: { x: 94, y: 0, w: 12, h: 200 }, horizontal: false, width: 12, path: [p(0, -90), p(0, 90)] }],
    rails: [{ id: "rail", path: [p(-90, 0), p(90, 0)] }],
    railCrossings: [{ id: "crossing", ...p(0, 0) }],
  };
}

describe("mapped railway crossing furniture", () => {
  it.each([0, 0.7, 1.8])("keeps raised arms outside the road at rotation %s", (angle) => {
    const city = fixture(angle),
      before = JSON.stringify(city),
      navigation = Array.from(NavGrid.fromCity(city).kind);
    const group = buildRailCrossings(city);
    expect(group.children).toHaveLength(3);
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const positions = child.geometry.getAttribute("position");
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i) - 100,
          z = positions.getZ(i) - 100;
        expect(Math.abs(x * Math.cos(angle) + z * Math.sin(angle))).toBeGreaterThan(6.5);
        expect(Math.abs(-x * Math.sin(angle) + z * Math.cos(angle))).toBeGreaterThan(3.6);
      }
    });
    expect(JSON.stringify(city)).toBe(before);
    expect(Array.from(NavGrid.fromCity(city).kind)).toEqual(navigation);
  });
  it("omits furniture without explicit crossing, nearby tracks or an actual intersecting direction", () => {
    const city = fixture();
    expect(buildRailCrossings({ ...city, railCrossings: undefined }).children).toHaveLength(0);
    expect(buildRailCrossings({ ...city, rails: [] }).children).toHaveLength(0);
    expect(buildRailCrossings({ ...city, rails: [{ id: "parallel", path: city.roads[0].path! }] }).children).toHaveLength(0);
    expect(buildRailCrossings({ ...city, railCrossings: [{ id: "remote", x: 20, y: 20 }] }).children).toHaveLength(0);
  });
  it("deduplicates a junction and uses one material batch per colour", () => {
    const city = fixture(),
      one = buildRailCrossings(city);
    city.railCrossings!.push({ id: "duplicate", x: 100, y: 100 });
    const duplicate = buildRailCrossings(city);
    expect(duplicate.children.map((m) => (m as THREE.Mesh).geometry.getAttribute("position").count)).toEqual(
      one.children.map((m) => (m as THREE.Mesh).geometry.getAttribute("position").count),
    );
  });
  it("anchors rigid posts to the terrain instead of deforming their vertices", () => {
    const city = fixture();
    city.terrain = { cols: 2, rows: 2, cell: 480, heights: [100, 200, 200, 300], scale: 1, base: 0 };
    const group = buildRailCrossings(city),
      post = group.children[0] as THREE.Mesh;
    const p = post.geometry.getAttribute("position");
    for (const x of [93, 107]) {
      const z = x === 93 ? 104 : 96;
      const at = heightAt(city.terrain, x, z);
      const ys: number[] = [];
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.3) ys.push(p.getY(i));
      expect(Math.min(...ys)).toBeCloseTo(at, 4);
    }
  });
});
