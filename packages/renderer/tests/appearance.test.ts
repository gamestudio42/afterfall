import { expect, it } from "vitest";
import * as THREE from "three";
import { appearanceGeometry, appearancePartVisible, characterAppearance, HAIR_STYLES } from "../src/appearance";

it("keeps independent appearance choices stable when saved entity IDs are restored", () => {
  const ids = Array.from({ length: 200 }, (_, i) => i + 1);
  const before = ids.map(characterAppearance);
  const restored = JSON.parse(JSON.stringify(ids)) as number[];
  expect(restored.reverse().map(characterAppearance).reverse()).toEqual(before);
  expect(new Set(before.map((a) => `${a.body}:${a.face}:${a.hair}`)).size).toBe(27);
  for (const a of before) {
    expect(HAIR_STYLES.filter((name) => appearancePartVisible(name, a))).toEqual([a.hair]);
    expect(appearancePartVisible("skin", a)).toBe(true);
    expect(appearancePartVisible("hair", a)).toBe(true);
  }
});

it("shapes a portrait without modifying the shared world geometry", () => {
  const source = new THREE.BufferGeometry();
  source.setAttribute("position", new THREE.Float32BufferAttribute([0.2, 1.2, 0.1], 3));
  source.setAttribute("bodyOffset", new THREE.Float32BufferAttribute([0.04, 0, 0.02], 3));
  source.setAttribute("faceOffset", new THREE.Float32BufferAttribute([0, 0, 0], 3));
  const original = Array.from(source.getAttribute("position").array);
  const compact = appearanceGeometry(source, { body: -1, face: 0, hair: "hair_crop" });
  const broad = appearanceGeometry(source, { body: 1, face: 0, hair: "hair_tied" });
  expect(compact.getAttribute("position").getX(0)).toBeCloseTo(0.16);
  expect(broad.getAttribute("position").getX(0)).toBeCloseTo(0.24);
  expect(Array.from(source.getAttribute("position").array)).toEqual(original);
  compact.dispose();
  broad.dispose();
  source.dispose();
});
