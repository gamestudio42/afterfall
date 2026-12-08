import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { distantCharacterIndex } from "../src/characterLod";

describe("distant character geometry", () => {
  it("collapses subpixel triangles without merging separate joints or changing source attributes", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.001, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0], 3));
    geometry.setAttribute("skinBind", new THREE.Float32BufferAttribute([0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 2, 3, 1], 3));
    geometry.setIndex([0, 1, 2, 1, 2, 3, 4, 2, 3]);
    const positions = Array.from(geometry.getAttribute("position").array);
    expect(Array.from(distantCharacterIndex(geometry).array)).toEqual([0, 2, 3, 4, 2, 3]);
    expect(Array.from(geometry.index!.array)).toEqual([0, 1, 2, 1, 2, 3, 4, 2, 3]);
    expect(Array.from(geometry.getAttribute("position").array)).toEqual(positions);
  });
});
