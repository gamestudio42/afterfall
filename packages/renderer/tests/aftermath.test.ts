import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Simulation } from "@afterfall/core";
import { BODY_LIFETIME, BODY_LIMIT, CombatAftermath } from "../src/aftermath";
import { CHARACTER_POSES, CharacterMotion } from "../src/characters";

function fixture() {
  const sim = new Simulation({ seed: 4242 });
  sim.state.entities.clear();
  const pool = new CombatAftermath();
  const spawn = () => {
    const e = sim.spawnInfected("walker", 10, 10, -1);
    const motion = new CharacterMotion(e, 10, 10, 0);
    motion.update(e, 10.1, 10, 0.1);
    pool.remember(e, new THREE.Matrix4().makeTranslation(10, 0, 10), motion);
    return e;
  };
  return { sim, pool, spawn };
}

describe("combat aftermath", () => {
  it("retains actual deaths, not retreats or administrative removals", () => {
    const { sim, pool, spawn } = fixture();
    const dead = spawn(),
      retreat = spawn();
    dead.health!.hp = 0;
    sim.removeEntity(dead.id);
    sim.removeEntity(retreat.id);
    pool.update(sim.state.entities, 1);
    expect(pool.bodies.map((b) => b.entity.id)).toEqual([dead.id]);
    pool.update(sim.state.entities, 1.4);
    const weights = [...pool.bodies[0].motion.weights];
    expect(weights[CHARACTER_POSES.indexOf("fallen")]).toBeGreaterThan(0);
    expect(weights.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.000001);
    pool.update(sim.state.entities, 1.4);
    expect(pool.bodies[0].motion.weights).toEqual(weights);
    pool.update(sim.state.entities, 3);
    expect(pool.bodies[0].motion.weights[CHARACTER_POSES.indexOf("fallen")]).toBe(1);
    pool.update(sim.state.entities, BODY_LIFETIME);
    expect(pool.bodies[0].opacity).toBeCloseTo(0.5);
    pool.update(sim.state.entities, BODY_LIFETIME + 1);
    expect(pool.bodies).toHaveLength(0);
  });
  it("bounds a mass casualty event and clears on timeline changes", () => {
    const { sim, pool, spawn } = fixture();
    for (let i = 0; i < BODY_LIMIT + 20; i++) {
      const e = spawn();
      e.health!.hp = 0;
      sim.removeEntity(e.id);
    }
    pool.update(sim.state.entities, 5);
    expect(pool.bodies).toHaveLength(BODY_LIMIT);
    pool.update(sim.state.entities, 0);
    expect(pool.bodies).toHaveLength(0);
  });
  it("settles along the local terrain slope without changing world position", () => {
    const { sim, pool, spawn } = fixture();
    const e = spawn();
    e.health!.hp = 0;
    sim.removeEntity(e.id);
    const terrain = { cell: 20, cols: 2, rows: 2, scale: 1, base: 0, heights: [0, 40, 0, 40] };
    pool.update(sim.state.entities, 1, terrain);
    pool.update(sim.state.entities, 2, terrain);
    const matrix = pool.bodies[0].matrix;
    const up = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
    expect(up.x).toBeCloseTo(-0.2 / Math.hypot(0.2, 1));
    expect(up.y).toBeCloseTo(1 / Math.hypot(0.2, 1));
    expect(matrix.elements[12]).toBe(10);
    expect(matrix.elements[14]).toBe(10);
  });

  it("does not leave an outdoor body for someone who entered a building", () => {
    const { sim, pool } = fixture();
    const e = sim.spawnSurvivor(10, 10);
    const motion = new CharacterMotion(e, 10, 10, 0);
    pool.remember(e, new THREE.Matrix4(), motion);
    e.survivor!.inside = 0;
    pool.update(sim.state.entities, 1);
    e.health!.hp = 0;
    sim.removeEntity(e.id);
    pool.update(sim.state.entities, 2);
    expect(pool.bodies).toHaveLength(0);
  });
});
