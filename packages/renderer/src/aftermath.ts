import * as THREE from "three";
import type { TerrainDef } from "@afterfall/world";
import { groundNormal } from "./terrainMesh";
import type { Entity } from "@afterfall/core";
import { CHARACTER_POSES, type CharacterMotion } from "./characters";

export const BODY_LIMIT = 48;
export const BODY_LIFETIME = 8;
const BUCKLE = CHARACTER_POSES.indexOf("buckle");
const FALLEN = CHARACTER_POSES.indexOf("fallen");
// A curved root trajectory keeps feet above the floor between the authored keys.
export const fallLift = (blend: number) => 0.28 * Math.sin(Math.PI * blend);
const smooth = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
type BodyMotion = Pick<CharacterMotion, "weights" | "build" | "firing">;
interface Seen {
  entity: Entity;
  matrix: THREE.Matrix4;
  motion: CharacterMotion;
}
export interface FallenBody {
  entity: Entity;
  matrix: THREE.Matrix4;
  motion: BodyMotion;
  initial: number[];
  born: number;
  groundY: number;
  height: number;
  scale: THREE.Vector3;
  upright: THREE.Quaternion;
  grounded: THREE.Quaternion;
  opacity: number;
}

/** Presentation only: retain visible deaths, never despawns, retreats or people indoors. */
export class CombatAftermath {
  private readonly seen = new Map<number, Seen>();
  readonly bodies: FallenBody[] = [];
  private time = 0;

  remember(entity: Entity, matrix: THREE.Matrix4, motion: CharacterMotion): void {
    let seen = this.seen.get(entity.id);
    if (!seen) {
      seen = { entity, matrix: matrix.clone(), motion };
      this.seen.set(entity.id, seen);
    } else {
      seen.entity = entity;
      seen.matrix.copy(matrix);
      seen.motion = motion;
    }
  }

  update(entities: ReadonlyMap<number, Entity>, time: number, terrain?: TerrainDef): void {
    if (time < this.time) this.clear();
    this.time = time;
    for (const [id, seen] of this.seen) {
      if (entities.has(id) && !(seen.entity.survivor && seen.entity.survivor.inside >= 0)) continue;
      this.seen.delete(id);
      if (
        entities.has(id) ||
        !seen.entity.health ||
        seen.entity.health.hp > 0 ||
        (seen.entity.survivor && seen.entity.survivor.inside >= 0)
      )
        continue;
      const initial = [...seen.motion.weights];
      // Avoid carrying the locomotion bank into the final grounded pose.
      const position = new THREE.Vector3(),
        rotation = new THREE.Quaternion(),
        scale = new THREE.Vector3();
      seen.matrix.decompose(position, rotation, scale);
      rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -seen.motion.heading + Math.PI / 2);
      seen.matrix.compose(position, rotation, scale);
      this.bodies.push({
        entity: seen.entity,
        matrix: seen.matrix,
        initial,
        born: time,
        groundY: position.y,
        height: scale.y,
        scale,
        upright: rotation.clone(),
        grounded: new THREE.Quaternion()
          .setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...groundNormal(terrain, position.x, position.z, 1)))
          .multiply(rotation),
        opacity: 1,
        motion: { weights: [...initial], build: seen.motion.build, firing: seen.motion.firing },
      });
      if (this.bodies.length > BODY_LIMIT) this.bodies.shift();
    }
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i];
      const age = time - body.born;
      if (age >= BODY_LIFETIME) {
        this.bodies.splice(i, 1);
        continue;
      }
      const buckle = smooth(age / 0.24);
      const fall = smooth((age - 0.18) / 0.64);
      for (let k = 0; k < body.motion.weights.length; k++) body.motion.weights[k] = body.initial[k] * (1 - buckle) * (1 - fall);
      body.motion.weights[BUCKLE] += buckle * (1 - fall);
      body.motion.weights[FALLEN] += fall;
      const rotation = body.upright.clone().slerp(body.grounded, fall);
      const position = new THREE.Vector3().setFromMatrixPosition(body.matrix);
      position.y = body.groundY + fallLift(fall) * body.height;
      body.matrix.compose(position, rotation, body.scale);
      body.opacity = 1 - smooth((age - (BODY_LIFETIME - 2)) / 2);
    }
  }

  clear(): void {
    this.seen.clear();
    this.bodies.length = 0;
  }
}
