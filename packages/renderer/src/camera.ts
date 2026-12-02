import * as THREE from "three";

/** The closest zoom out every map allows. */
export const BASE_MAX_DISTANCE = 320;

/**
 * How far the camera can pull back on a square map of this side. Through 700 m it is
 * the old 320 m. Past that it grows with the side, 0.45 of it, so a 1600 m map can be
 * seen from 720 m instead of through a 320 m keyhole a fifth of its width.
 */
export function maxDistanceFor(side: number): number {
  return Math.max(BASE_MAX_DISTANCE, Math.round(side * 0.45));
}

/**
 * Orbiting RTS camera: looks at a ground target from a fixed pitch, with
 * yaw rotation and zoom. Movement is smoothed towards target values.
 */
export class RtsCamera {
  readonly camera: THREE.PerspectiveCamera;
  target = new THREE.Vector3();
  yaw = Math.PI * 0.25;
  pitch = 0.92;
  distance = 120;
  private goalTarget = new THREE.Vector3();
  private goalYaw = this.yaw;
  private goalPitch = this.pitch;
  private goalDistance = this.distance;
  bounds = { minX: 0, maxX: 400, minZ: 0, maxZ: 400 };
  minDistance = 22;
  maxDistance = BASE_MAX_DISTANCE;
  /** The ground's height under the target on a hillside; null on a flat map. */
  groundHeight: ((x: number, z: number) => number) | null = null;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 2000);
  }

  /** Pan limits, and the zoom limit that goes with a map that wide. */
  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.bounds = { minX, maxX, minZ, maxZ };
    this.maxDistance = maxDistanceFor(Math.max(maxX - minX, maxZ - minZ));
    this.goalDistance = Math.min(this.goalDistance, this.maxDistance);
  }

  jumpTo(x: number, z: number): void {
    this.goalTarget.set(x, 0, z);
    this.target.copy(this.goalTarget);
    if (this.groundHeight) this.target.y = this.groundHeight(x, z);
  }

  focus(x: number, z: number): void {
    this.goalTarget.set(x, 0, z);
  }

  /** Pans in screen-aligned directions (right, forward), in meters scaled by zoom. */
  pan(right: number, forward: number): void {
    const k = this.goalDistance / 120;
    const sin = Math.sin(this.goalYaw);
    const cos = Math.cos(this.goalYaw);
    this.goalTarget.x += (right * cos - forward * sin) * k;
    this.goalTarget.z += (-right * sin - forward * cos) * k;
    this.clampTarget();
  }

  rotate(dYaw: number, dPitch = 0): void {
    this.goalYaw += dYaw;
    // 0.24 rad lets the top of the frame clear the horizon, so the sky and the
    // city beyond the map can be seen; at the old 0.45 the camera never saw either.
    this.goalPitch = Math.min(1.35, Math.max(0.24, this.goalPitch + dPitch));
  }

  zoom(factor: number): void {
    this.goalDistance = Math.min(this.maxDistance, Math.max(this.minDistance, this.goalDistance * factor));
  }

  private clampTarget(): void {
    const b = this.bounds;
    this.goalTarget.x = Math.min(b.maxX, Math.max(b.minX, this.goalTarget.x));
    this.goalTarget.z = Math.min(b.maxZ, Math.max(b.minZ, this.goalTarget.z));
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 10);
    // On a hillside the camera looks at the ground under its target, not at sea level:
    // it rises with the hill instead of looking into it.
    this.goalTarget.y = this.groundHeight ? this.groundHeight(this.goalTarget.x, this.goalTarget.z) : 0;
    this.target.lerp(this.goalTarget, k);
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.pitch += (this.goalPitch - this.pitch) * k;
    this.distance += (this.goalDistance - this.distance) * k;
    const horiz = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * horiz,
    );
    this.camera.lookAt(this.target);
  }
}
