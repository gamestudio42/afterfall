import * as THREE from "three";
import type { TerrainDef } from "@afterfall/world";
import { groundNormal } from "./terrainMesh";

/** Soft local occlusion under feet, including when directional shadows are disabled. */
export class UnitContact {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  constructor(scene: THREE.Scene, capacity: number) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; void main() {
        float r = length((vUv - 0.5) * 2.0);
        float shade = 1.0 - smoothstep(0.05, 1.0, r);
        gl_FragColor = vec4(0.025, 0.03, 0.035, shade * shade * 0.26);
      }`,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.name = "unit-contact-shadows";
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }
  begin(): void {
    this.mesh.count = 0;
  }
  place(x: number, y: number, z: number, scale: number, terrain?: TerrainDef): void {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    this.normal.set(...groundNormal(terrain, x, z, 0.5));
    this.rotation.setFromUnitVectors(this.up, this.normal);
    this.matrix.compose(this.position.set(x, y + 0.09, z), this.rotation, this.scale.set(1.1 * scale, 1, 0.85 * scale));
    this.mesh.setMatrixAt(this.mesh.count++, this.matrix);
  }
  end(): void {
    if (this.mesh.count) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, this.mesh.count * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
