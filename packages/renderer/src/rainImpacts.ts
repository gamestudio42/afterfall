import * as THREE from "three";
import { heightAt, type RoadDef, type TerrainDef } from "@afterfall/world";
import { hash2, type ReclamationField } from "./reclamation";
import { groundNormal } from "./terrainMesh";

const SIDE = 16;
const CELL = 3;
export const RAIN_IMPACT_CAPACITY = SIDE * SIDE;

/** Fixed road samples; only shader uniforms change until the camera enters another cell. */
export class RainImpacts {
  readonly mesh: THREE.InstancedMesh;
  private readonly time = { value: 0 };
  private readonly amount = { value: 0 };
  private readonly light = { value: 1 };
  private readonly center = { value: new THREE.Vector2() };
  private readonly seeds = new THREE.InstancedBufferAttribute(new Float32Array(RAIN_IMPACT_CAPACITY * 2), 2);
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private field: ReclamationField | null = null;
  private terrain?: TerrainDef;
  private trails: RoadDef[] = [];
  private tileX = NaN;
  private tileZ = NaN;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geometry.setAttribute("impactSeed", this.seeds);
    this.seeds.setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.MeshBasicMaterial({
      color: 0xc5d5df,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uImpactTime = this.time;
      shader.uniforms.uImpactAmount = this.amount;
      shader.uniforms.uImpactLight = this.light;
      shader.uniforms.uImpactCenter = this.center;
      shader.vertexShader =
        "attribute vec2 impactSeed; varying vec2 vImpactSeed; varying vec2 vImpactUv; varying vec2 vImpactWorld;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vImpactSeed = impactSeed;
        vImpactUv = uv;
        vImpactWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;`,
      );
      shader.fragmentShader =
        "uniform float uImpactTime; uniform float uImpactAmount; uniform float uImpactLight; uniform vec2 uImpactCenter; varying vec2 vImpactSeed; varying vec2 vImpactUv; varying vec2 vImpactWorld;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float phase = fract(uImpactTime / (0.9 + vImpactSeed.y * 0.8) + vImpactSeed.x);
        float life = phase / 0.42;
        float radius = length((vImpactUv - 0.5) * 2.0);
        float angle = atan(vImpactUv.y - 0.5, vImpactUv.x - 0.5);
        float irregular = 1.0 + sin(angle * 5.0 + vImpactSeed.x * 6.283185) * 0.045;
        float width = max(fwidth(radius) * 0.65, 0.028);
        float ring = 1.0 - smoothstep(width, width * 2.0, abs(radius - mix(0.08, 0.82, life) * irregular));
        float arcs = 0.2 + 0.8 * smoothstep(-0.2, 0.5, sin(angle * 3.0 + vImpactSeed.y * 6.283185 + life));
        float crown = (1.0 - smoothstep(0.05, 0.25, radius)) * (1.0 - smoothstep(0.0, 0.12, life));
        float envelope = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.2, 1.0, life));
        float edge = 1.0 - smoothstep(14.0, 20.0, distance(vImpactWorld, uImpactCenter));
        diffuseColor.a *= max(ring * arcs * 0.55, crown) * envelope * edge * uImpactAmount * 0.32;
        if (diffuseColor.a < 0.002) discard;
        diffuseColor.rgb *= uImpactLight;`,
      );
    };
    material.customProgramCacheKey = () => "rain-impacts-v1";
    this.mesh = new THREE.InstancedMesh(geometry, material, RAIN_IMPACT_CAPACITY);
    this.mesh.name = "rain-impacts";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  reset(field: ReclamationField | null, terrain?: TerrainDef, roads: readonly RoadDef[] = []): void {
    this.field = field;
    this.terrain = terrain;
    this.trails = field ? roads.filter((road) => road.trail) : [];
    this.tileX = this.tileZ = NaN;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  update(time: number, center: THREE.Vector3, rain: number, light: number, distance: number): void {
    this.time.value = time;
    this.amount.value = rain * (1 - THREE.MathUtils.smoothstep(distance, 35, 80));
    this.light.value = light;
    this.center.value.set(center.x, center.z);
    this.mesh.visible = this.field !== null && this.amount.value > 0.02;
    if (!this.mesh.visible) return;
    const x = Math.floor(center.x / CELL),
      z = Math.floor(center.z / CELL);
    if (x !== this.tileX || z !== this.tileZ) this.rebuild(x, z);
    this.mesh.visible = this.mesh.count > 0;
  }

  private exposedRoad(x: number, z: number): boolean {
    const f = this.field!;
    const c = Math.floor((x - f.x0) / f.cell),
      r = Math.floor((z - f.z0) / f.cell);
    if (c < 0 || r < 0 || c >= f.cols || r >= f.rows) return false;
    const i = r * f.cols + c;
    // Bridges have their own deck height. Avoid guessing it from ground terrain.
    if (!f.road[i] || f.building[i] || f.water[i] || f.wet?.[i]) return false;
    // Reclamation treats earth trails as roads too. Exclude their full raster width.
    for (const trail of this.trails) {
      if (!trail.path) {
        const b = trail.rect;
        if (x >= b.x && x <= b.x + b.w && z >= b.y && z <= b.y + b.h) return false;
        continue;
      }
      const half = (trail.width ?? 8) / 2;
      for (let j = 1; j < trail.path.length; j++) {
        const a = trail.path[j - 1],
          b = trail.path[j];
        const dx = b.x - a.x,
          dz = b.y - a.y;
        const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if ((x - a.x - dx * t) ** 2 + (z - a.y - dz * t) ** 2 <= half * half) return false;
      }
    }
    return true;
  }

  private rebuild(tx: number, tz: number): void {
    this.tileX = tx;
    this.tileZ = tz;
    let count = 0;
    for (let z = tz - SIDE / 2; z < tz + SIDE / 2; z++) {
      for (let x = tx - SIDE / 2; x < tx + SIDE / 2; x++) {
        const px = (x + 0.15 + hash2(x, z, 83) * 0.7) * CELL,
          pz = (z + 0.15 + hash2(x, z, 131) * 0.7) * CELL;
        if (
          !this.exposedRoad(px - 0.4, pz - 0.4) ||
          !this.exposedRoad(px + 0.4, pz - 0.4) ||
          !this.exposedRoad(px - 0.4, pz + 0.4) ||
          !this.exposedRoad(px + 0.4, pz + 0.4)
        )
          continue;
        const seed = hash2(x, z, 211);
        const size = 0.4 + seed * 0.15;
        this.normal.set(...groundNormal(this.terrain, px, pz, 0.4));
        this.rotation.setFromUnitVectors(this.up, this.normal);
        this.matrix.compose(
          this.position.set(px, heightAt(this.terrain, px, pz) + 0.045, pz),
          this.rotation,
          this.scale.set(size, 1, size),
        );
        this.mesh.setMatrixAt(count, this.matrix);
        this.seeds.setXY(count++, seed, hash2(x, z, 307));
      }
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.seeds.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
