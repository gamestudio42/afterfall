import * as THREE from "three";
import { heightAt, type TerrainDef } from "@afterfall/world";
import { inBuilding, inWater, onRoad, type ReclamationField } from "./reclamation";
import { groundNormal } from "./terrainMesh";

export const SNOW_TRACK_CAPACITY = 384;
export const SURVIVOR_TRACK_CAPACITY = 256;
export const SNOW_TRACK_LIFE = 30;

interface Step {
  x: number;
  z: number;
  half: number;
  time: number;
  seen: number;
}

/** Short-lived surface marks, bounded independently of horde size or campaign length. */
export class SnowTracks {
  readonly mesh: THREE.InstancedMesh;
  private readonly clock = { value: 0 };
  private readonly visibility = { value: 0 };
  private readonly births = new THREE.InstancedBufferAttribute(new Float32Array(SNOW_TRACK_CAPACITY).fill(-1e6), 1);
  private readonly steps = new Map<number, Step>();
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly tilt = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private field: ReclamationField | null = null;
  private terrain?: TerrainDef;
  private epoch = 0;
  private survivorSlot = 0;
  private infectedSlot = SURVIVOR_TRACK_CAPACITY;
  private latest = -Infinity;
  private dirtyMin = SNOW_TRACK_CAPACITY;
  private dirtyMax = -1;
  private active = false;
  private cx = 0;
  private cz = 0;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geometry.setAttribute("trackBirth", this.births);
    this.births.setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.MeshBasicMaterial({
      color: 0x53616b,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTrackTime = this.clock;
      shader.uniforms.uTrackVisibility = this.visibility;
      shader.vertexShader = "attribute float trackBirth; varying float vTrackBirth; varying vec2 vTrackUv;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTrackBirth = trackBirth; vTrackUv = uv;",
      );
      shader.fragmentShader =
        "uniform float uTrackTime; uniform float uTrackVisibility; varying float vTrackBirth; varying vec2 vTrackUv;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float toe = 1.0 - smoothstep(0.75, 1.0, length((vTrackUv - vec2(0.5, 0.34)) / vec2(0.43, 0.31)));
        float heel = 1.0 - smoothstep(0.75, 1.0, length((vTrackUv - vec2(0.5, 0.77)) / vec2(0.32, 0.17)));
        float age = max(0.0, uTrackTime - vTrackBirth);
        float fade = 1.0 - smoothstep(12.0, ${SNOW_TRACK_LIFE.toFixed(1)}, age);
        diffuseColor.a *= max(toe, heel) * fade * uTrackVisibility * 0.36;
        if (diffuseColor.a < 0.002) discard;`,
      );
    };
    material.customProgramCacheKey = () => "snow-tracks-v1";
    this.mesh = new THREE.InstancedMesh(geometry, material, SNOW_TRACK_CAPACITY);
    this.mesh.name = "snow-tracks";
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset(field: ReclamationField | null, terrain?: TerrainDef): void {
    this.field = field;
    this.terrain = terrain;
    this.steps.clear();
    this.births.array.fill(-1e6);
    this.births.needsUpdate = true;
    this.survivorSlot = 0;
    this.infectedSlot = SURVIVOR_TRACK_CAPACITY;
    this.latest = -Infinity;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(time: number, distance: number, cx: number, cz: number): void {
    if (time < this.clock.value) this.reset(this.field, this.terrain);
    this.clock.value = time;
    this.cx = cx;
    this.cz = cz;
    this.epoch++;
    this.dirtyMin = SNOW_TRACK_CAPACITY;
    this.dirtyMax = -1;
    this.visibility.value = 1 - THREE.MathUtils.smoothstep(distance, 65, 100);
    this.active = this.field !== null && distance < 100;
    if (!this.active) this.steps.clear();
  }

  /** Observe the same distance-driven half-cycle as the character animation. */
  track(id: number, x: number, z: number, heading: number, phase: number, size: number, infected: boolean): void {
    if (!this.active || (x - this.cx) ** 2 + (z - this.cz) ** 2 > 80 ** 2) return;
    const time = this.clock.value;
    const half = phase < 0.5 ? 0 : 1;
    const previous = this.steps.get(id);
    if (!previous) {
      this.steps.set(id, { x, z, half, time, seen: this.epoch });
      return;
    }
    const distance = Math.hypot(x - previous.x, z - previous.z);
    const stamp = half !== previous.half && time > previous.time && distance > 0.00001 && distance <= 3;
    previous.x = x;
    previous.z = z;
    previous.half = half;
    previous.time = time;
    previous.seen = this.epoch;
    if (!stamp) return;
    const c = Math.cos(heading),
      s = Math.sin(heading);
    const side = (half === 0 ? 0.15 : -0.15) * size;
    const px = x + c * 0.12 * size - s * side,
      pz = z + s * 0.12 * size + c * side;
    const field = this.field!;
    // Road centres are mostly bare in winter; water and buildings cannot receive ground marks.
    if (
      px < field.x0 ||
      pz < field.z0 ||
      px >= field.x0 + field.cols * field.cell ||
      pz >= field.z0 + field.rows * field.cell ||
      onRoad(field, px, pz) ||
      inWater(field, px, pz) ||
      inBuilding(field, px, pz)
    )
      return;
    const slot = infected ? this.infectedSlot : this.survivorSlot;
    if (infected)
      this.infectedSlot =
        SURVIVOR_TRACK_CAPACITY + ((slot + 1 - SURVIVOR_TRACK_CAPACITY) % (SNOW_TRACK_CAPACITY - SURVIVOR_TRACK_CAPACITY));
    else this.survivorSlot = (slot + 1) % SURVIVOR_TRACK_CAPACITY;
    this.normal.set(...groundNormal(this.terrain, px, pz, 0.4));
    this.rotation.setFromAxisAngle(this.up, Math.PI / 2 - heading);
    this.rotation.premultiply(this.tilt.setFromUnitVectors(this.up, this.normal));
    this.matrix.compose(
      this.position.set(px, heightAt(this.terrain, px, pz) + 0.095, pz),
      this.rotation,
      this.scale.set(0.28 * size, 1, 0.5 * size),
    );
    this.mesh.setMatrixAt(slot, this.matrix);
    this.births.setX(slot, time);
    this.mesh.count = Math.max(this.mesh.count, slot + 1);
    this.latest = time;
    this.dirtyMin = Math.min(this.dirtyMin, slot);
    this.dirtyMax = Math.max(this.dirtyMax, slot);
  }

  end(): void {
    for (const [id, step] of this.steps) if (step.seen !== this.epoch) this.steps.delete(id);
    if (this.dirtyMax >= 0) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(this.dirtyMin * 16, (this.dirtyMax - this.dirtyMin + 1) * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.births.needsUpdate = true;
    }
    this.mesh.visible = this.active && this.clock.value - this.latest < SNOW_TRACK_LIFE;
  }

  dispose(): void {
    this.steps.clear();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
