import { describe, expect, it } from "vitest";
import { RtsCamera } from "../src/camera";

describe("camera on an 800 m place", () => {
  it("pans to the map edge and zooms out to 360 m", () => {
    const cam = new RtsCamera(16 / 9);
    expect(cam.maxDistance).toBe(320);
    cam.setBounds(0, 800, 0, 800);
    cam.jumpTo(400, 400);
    cam.pan(10_000, 0);
    cam.zoom(10);
    cam.update(10);
    expect(cam.target.x).toBeLessThanOrEqual(800);
    expect(cam.target.x).toBeGreaterThan(700);
    expect(cam.target.z).toBeGreaterThanOrEqual(0);
    expect(cam.target.z).toBeLessThanOrEqual(800);
    expect(cam.distance).toBeCloseTo(360, 0);
  });
});

describe("camera on a 1600 m map", () => {
  it("pulls back further on a wider map, and no further on a small one", () => {
    const cam = new RtsCamera(16 / 9);
    cam.setBounds(0, 600, 0, 600);
    expect(cam.maxDistance).toBe(320);
    cam.setBounds(0, 1600, 0, 1600);
    expect(cam.maxDistance).toBe(720);
    cam.jumpTo(800, 800);
    cam.zoom(100);
    cam.update(10);
    expect(cam.distance).toBeCloseTo(720, 0);
    // Back to a small map: the zoom comes in with the limit.
    cam.setBounds(0, 450, 0, 450);
    cam.update(10);
    expect(cam.distance).toBeCloseTo(320, 0);
  });
});
