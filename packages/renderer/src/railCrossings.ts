import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { heightAt, type CityMap } from "@afterfall/world";
import { closestOnSegment, pointInPolygon, type Vec2 } from "@afterfall/shared";

/** Roadside furniture only: never infer a level crossing from lines on different levels. */
export function buildRailCrossings(city: CityMap): THREE.Group {
  const group = new THREE.Group();
  group.name = "rail-crossings";
  const parts: THREE.BufferGeometry[][] = [[], [], []];
  const nearest = (point: Vec2, paths: { path: Vec2[]; width: number }[]) => {
    let best: { distance: number; dx: number; dz: number; width: number } | undefined;
    for (const { path, width } of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i],
          dx = b.x - a.x,
          dz = b.y - a.y;
        const len = Math.hypot(dx, dz);
        if (len < 0.1) continue;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dz) / (len * len)));
        const distance = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dz);
        if (distance <= 2 && (!best || distance < best.distance)) best = { distance, dx: dx / len, dz: dz / len, width };
      }
    }
    return best;
  };
  const roads = city.roads.filter((r) => r.path && !r.trail).map((r) => ({ path: r.path!, width: r.width ?? city.roadWidth }));
  const rails = (city.rails ?? []).map((r) => ({ path: r.path, width: 3 }));
  const box = (colour: number, size: number[], centre: THREE.Vector3, axis?: THREE.Vector3) => {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    if (axis) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis));
    g.translate(centre.x, centre.y, centre.z);
    parts[colour].push(g);
  };
  const seen: Vec2[] = [];
  for (const crossing of city.railCrossings ?? []) {
    if (seen.some((p) => Math.hypot(p.x - crossing.x, p.y - crossing.y) < 8)) continue;
    const road = nearest(crossing, roads),
      rail = nearest(crossing, rails);
    if (!road || !rail) continue;
    const sine = Math.abs(road.dx * rail.dz - road.dz * rail.dx);
    if (sine < 0.45) continue; // No credible roadside placement for nearly parallel ways.
    const cosine = Math.abs(road.dx * rail.dx + road.dz * rail.dz);
    const along = (4 + (road.width / 2 + 1) * cosine) / sine;
    for (const side of [-1, 1]) {
      const x = crossing.x + side * (road.dx * along - road.dz * (road.width / 2 + 1));
      const z = crossing.y + side * (road.dz * along + road.dx * (road.width / 2 + 1));
      if (x < 1 || z < 1 || x > city.width - 1 || z > city.height - 1) continue;
      if (
        city.buildings.some((b) =>
          b.footprint
            ? pointInPolygon(x, z, b.footprint)
            : x >= b.rect.x && x <= b.rect.x + b.rect.w && z >= b.rect.y && z <= b.rect.y + b.rect.h,
        )
      )
        continue;
      const occupied = [...roads, ...rails].some(({ path, width }) =>
        path.slice(1).some((b, i) => {
          const p = closestOnSegment(x, z, path[i], b);
          return Math.hypot(x - p.x, z - p.y) < width / 2 + 0.4;
        }),
      );
      if (occupied) continue;
      const y = heightAt(city.terrain, x, z);
      box(0, [0.5, 0.2, 0.5], new THREE.Vector3(x, y + 0.1, z));
      box(0, [0.24, 1.25, 0.24], new THREE.Vector3(x, y + 0.825, z));
      // Raised, slightly outward: the visual must agree with the walkable road.
      const axis = new THREE.Vector3(-side * road.dz * 0.16, 1, side * road.dx * 0.16).normalize();
      for (let i = 0; i < 6; i++)
        box(i % 2 ? 2 : 1, [0.16, 0.48, 0.16], new THREE.Vector3(x, y + 1.45, z).addScaledVector(axis, (i + 0.5) * 0.48), axis);
    }
    seen.push(crossing);
  }
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].length) continue;
    const geometry = mergeGeometries(parts[i]);
    for (const p of parts[i]) p.dispose();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: [0x4c514d, 0xc5beb0, 0x85443a][i], roughness: 0.84 }));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
