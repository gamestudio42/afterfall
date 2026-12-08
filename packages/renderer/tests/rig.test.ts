import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { BONE_FLOATS, CharacterRig, type RigData } from "../src/rig";
import { CharacterRig as ReferenceRig } from "./fixtures/rig-reference";
import { CHARACTER_POSES } from "../src/characters";

for (const asset of ["survivors/walker", "infected/infected", "reference/walker", "reference/infected"]) {
  test(`${asset} preserves every skin matrix through pose blends`, () => {
    const bytes = readFileSync(new URL(`../../../apps/web/public/art/${asset}.glb`, import.meta.url));
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const node = json.nodes.find((entry: { extras?: { afterfall_rig?: string } }) => entry.extras?.afterfall_rig);
    const data: RigData = JSON.parse(node.extras.afterfall_rig);
    // Exercise opposite quaternion hemispheres too: q and -q represent the same pose.
    for (const [i, pose] of Object.values(data.poses).entries()) {
      if (i % 2) pose.q = pose.q.map((value) => -value);
    }
    const optimized = new CharacterRig(data, CHARACTER_POSES);
    const reference = new ReferenceRig(data, CHARACTER_POSES);
    const actual = new Float32Array(optimized.bones * BONE_FLOATS + 8);
    const expected = new Float32Array(actual.length);
    const blends: number[][] = [Array(CHARACTER_POSES.length).fill(0)];
    for (let i = 0; i < CHARACTER_POSES.length; i++) {
      for (const weight of [0.15, 0.7, 1, 1.4]) {
        const weights = Array(CHARACTER_POSES.length).fill(0);
        weights[i] = weight;
        blends.push(weights);
        const mixed = [...weights];
        mixed[(i + 1) % weights.length] += 0.35;
        blends.push(mixed);
      }
    }
    for (const weights of blends) {
      actual.fill(123);
      expected.fill(123);
      optimized.skin(weights, actual, 4);
      reference.skin(weights, expected, 4);
      expect(actual).toEqual(expected);
    }
    if (process.env.RIG_PROFILE === "1") {
      const measure = (rig: CharacterRig | ReferenceRig) => {
        const start = performance.now();
        for (let frame = 0; frame < 120; frame++) {
          for (let person = 0; person < 296; person++) rig.skin(blends[(frame + person) % blends.length], actual, 4);
        }
        return performance.now() - start;
      };
      measure(reference);
      measure(optimized);
      const results = [];
      for (let round = 0; round < 8; round++) {
        const order = round % 2 ? [optimized, reference] : [reference, optimized];
        const times = order.map(measure);
        results.push(round % 2 ? times.reverse() : times);
      }
      writeFileSync(
        `/tmp/afterfall-rig-${asset.replace("/", "-")}.json`,
        JSON.stringify({ asset, population: 296, frames: 120, milliseconds: results }),
      );
    }
  });
}
