import { foliageWindStrength } from "./foliageWind";
import { snowObject, snowSurface } from "./snow";
import { wetObject, wetSurface } from "./wetSurfaces";
import { biomeVisuals, BIOME_VISUALS } from "./biomes";
import { cityBiome } from "@afterfall/world";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BUILDING_TYPES, INFECTED, STRUCTURES, bagTotal, type StructureKind } from "@afterfall/content";
import type { Simulation, EntityId } from "@afterfall/core";
import { lerp, lineFrame, TICK_SECONDS, type LineFrame } from "@afterfall/shared";
import { BASE_MAX_DISTANCE, RtsCamera } from "./camera";
import { footprintSamples, plinthFrame, wallFrame, type PlinthFrame } from "./structureLayout";
import { BuildingBatch, buildingSeat, outlineOf } from "./buildingBatch";
import { selectionGeometry } from "./outline";
import { heightAt } from "@afterfall/world";
import { drape, groundNormal, rayGround, terrainTop } from "./terrainMesh";
import { buildCityGround, TEXTURED_TINT, withDecor, type GroundMaterials } from "./cityMeshes";
import { WATER_TIME, waterWindStrength } from "./water";
import { decalGeometry, placeDecals } from "./decals";
import { loadArtTextures, type ArtTextures } from "./textures";
import {
  LIES_ON_GROUND,
  disposePropScene,
  loadProps,
  placeProps,
  placeRoofProps,
  type PropKind,
  type PropPlacement,
  type PropScene,
  type RoofKind,
} from "./props";
import { Vegetation } from "./vegetation";
import { Grass } from "./grass";
import { placeLitter, type LitterKind } from "./litter";
import type { ReclamationField } from "./reclamation";
import { Doors } from "./doors";
import { buildContactShadows } from "./contact";
import { Fauna, type FaunaEvent } from "./fauna";
import { SkyDome, buildOutskirts, disposeOutskirts, placeOutskirts, setOutskirtsArt, skyColors, skyInView } from "./sky";
import { Rain, WEATHER, easeWeather, weatherFor, type WeatherKind, type WeatherState } from "./weather";
import { Snowfall } from "./snowfall";
import { CharacterBatch, CharacterMotion, survivorPalette, infectedDepth } from "./characters";
import { appearanceGeometry, appearancePartVisible, characterAppearance, characterMaterialFamily } from "./appearance";
import { SnowTracks } from "./snowTracks";
import { RainImpacts } from "./rainImpacts";
import { UnitContact } from "./unitContact";
import { CombatAftermath } from "./aftermath";
import { structureMaterial } from "./structureMaterial";
import { VfxSystem, type FxEvent } from "./vfx";
import { isSoftwareRenderer, PostFx, rendererName, type PostMode } from "./post";
import { ResolutionGovernor } from "./governor";
import { resolveQuality, TIERS, wantsEffects, type Quality, type QualityMode } from "./quality";
import { ShadowCadence, snapToTexels } from "./shadowCadence";
import { SURVIVOR_MARKER_HEIGHT, survivorMarkerScale } from "./survivorMarker";

export type OverlayMode = "none" | "resources" | "danger";

export interface Selection {
  units: EntityId[];
  building: number;
  structure: EntityId;
}

export interface BuildPreview {
  kind: StructureKind;
  cells: [number, number][];
  valid: boolean[];
  /** The angle a single piece will take. */
  yaw?: number;
  /** Where a single wall or gate will sit, when it joins a slanted line. */
  frame?: LineFrame;
}

const MAX_UNITS = 64;
const MAX_INFECTED = 600;
const MAX_STRUCTURES = 1200;
const MAX_TRACERS = 96;
/**
 * Units are drawn at life size. They used to be 1.9x, for legibility at the map
 * zoom, but once the models read as people that made a survivor 3.65 m tall — 2.6
 * times the car and taller than the door module — so the whole world looked wrong.
 * The default camera distance came down with it (see `camera.ts`), which buys back
 * most of the pixels the scale gave up.
 */
const UNIT_SCALE = 1.0;
/** Tint applied to settlement buildings, by function. */
export const FUNCTION_TINT: Record<string, number> = {
  hq: 0xe8913a,
  shelter: 0x5f8fc9,
  storage: 0xb08a4f,
  workshop: 0x9a6fc0,
};

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const lightBasis = new THREE.Matrix4();
const lightRight = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const tmpC2 = new THREE.Color();
const roofC = new THREE.Color();
const tmpQ2 = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const FORWARD = new THREE.Vector3(0, 0, 1);
const SELECTED_STRUCTURE = new THREE.Color(0xffd34d);
/** The Eiffel Tower's own brown (OSM `building:colour=#706550`), a touch lifted for the grade. */
const LATTICE_IRON = 0x7a6b55;
/** Pyramids and amphitheatres are dressed stone, sand and travertine, whatever is sold in them. */
const ANCIENT_STONE = new Set(["pyramid", "stepped", "amphitheatre", "watchtower"]);
const WORN_STONE = 0xc9b48e;
/** Petra's rose-red sandstone, for a facade carved in the rock. */
const ROSE_SANDSTONE = 0xc4836a;
const SUN_DUSK = new THREE.Color(0xff9a50);
const MOON = new THREE.Color(0x8ea6e6);

/**
 * Sends an instanced mesh's live instances to the GPU, and only those.
 *
 * `needsUpdate` alone uploads the whole buffer: a batch sized for 600 infected or 1,200
 * structures sent all of it every frame, with four people on the map. An empty batch
 * sends nothing.
 */
function uploadInstances(mesh: THREE.InstancedMesh, extra?: THREE.BufferAttribute): void {
  const n = mesh.count;
  if (n === 0) return;
  const attrs = [mesh.instanceMatrix, mesh.instanceColor, extra];
  for (const a of attrs) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  }
}

/**
 * Draws a Simulation with Three.js. Reads simulation state but never
 * mutates it; interpolates positions between ticks.
 */
/**
 * Where the portrait camera sits for the survivor model: head, one shoulder and
 * the shirt. Tighter than this and the pose's raised arms take over the frame;
 * further out and the face stops reading at 72 px.
 */
export function portraitFraming(): { eye: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; fov: number } {
  return { eye: { x: 0.45, y: 1.8, z: 0.95 }, target: { x: 0, y: 1.6, z: 0 }, fov: 32 };
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rts: RtsCamera;
  private sim: Simulation | null = null;
  private raycaster = new THREE.Raycaster();
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xbfd4e6, 0x3a3328, 1);
  private hqLight = new THREE.PointLight(0xffb060, 0, 60, 1.6);
  private cityGroup: THREE.Group | null = null;
  /** Exposed for the capture specs. */
  doors: Doors | null = null;
  /** Exposed for the capture specs. */
  buildings: BuildingBatch | null = null;
  private survivors: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private packs: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  /** Tactical diamonds draw over roofs so an unselected community remains findable. */
  readonly survivorMarkers: THREE.InstancedMesh;
  private survivorMarkerBacks: THREE.InstancedMesh;
  private infected: THREE.InstancedMesh;
  private hpBg: THREE.InstancedMesh;
  private hpFg: THREE.InstancedMesh;
  private structures: THREE.InstancedMesh;
  private blueprints: THREE.InstancedMesh;
  /** Stone under a structure built on a slope, from the lowest ground to where it stands. */
  private plinths: THREE.InstancedMesh;
  private preview: THREE.InstancedMesh;
  private selectionBox: THREE.LineSegments;
  private hqMarker: THREE.Mesh;
  private tracers: THREE.LineSegments;
  readonly vfx: VfxSystem;
  private tracerAge = new Float32Array(MAX_TRACERS);
  private tracerNext = 0;
  private lastFxSeq = 0;
  private fauna: Fauna | null = null;
  private faunaFxSeq = 0;
  private structureIds: EntityId[] = [];
  private blueprintIds: EntityId[] = [];
  /** One instanced mesh per material per kind, once `art/structures` lands. */
  private decals: THREE.Mesh | null = null;
  private decalState = "";
  private _glow: THREE.Texture | null = null;
  private markPoles: THREE.InstancedMesh | null = null;
  private markFlags: THREE.InstancedMesh | null = null;
  private doorGlow: THREE.InstancedMesh | null = null;
  private markState = "";
  private decalMat: THREE.MeshStandardMaterial | null = null;
  private structureModels = new Map<StructureKind | "wall_junction" | "wall_patch", { parts: THREE.InstancedMesh[]; ids: EntityId[] }>();
  private structuresReady = false;
  private markers: THREE.Group = new THREE.Group();
  selection: Selection = { units: [], building: -1, structure: -1 };
  private selectionOutlineOf = -1;
  buildPreview: BuildPreview | null = null;
  overlay: OverlayMode = "none";
  hoverBuilding = -1;
  private time = 0;

  /** Cached identity portraits use exactly the world's palette, without selection tint or weapons. */
  survivorPortrait(id = 0): string | null {
    const infected = !!this.sim?.state.entities.get(id)?.survivor?.infected;
    const key = `${id}:${infected}`;
    if (this.portraits.has(key)) return this.portraits.get(key)!;
    const appearance = characterAppearance(id);
    const parts = this.unitParts.filter((part) => {
      const name = (part.material as THREE.Material).name;
      return !["crowbar", "pistol", "rifle"].includes(name) && appearancePartVisible(name, appearance);
    });
    if (parts.length === 0) return null;
    const size = 192;
    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    const scene = new THREE.Scene();
    const previous = this.renderer.getRenderTarget();
    let portrait: string | null = null;
    try {
      scene.background = new THREE.Color(0x171e27);
      const palette = survivorPalette(id);
      for (const part of parts) {
        // A plain material draws the neutral authored mesh, independent of the live bone rows.
        const mat = (part.material as THREE.MeshStandardMaterial).clone();
        const tint = palette[characterMaterialFamily(mat.name) as keyof typeof palette];
        if (tint !== undefined) mat.color.setHex(tint);
        if (mat.name === "skin" && infected) mat.color.lerp(new THREE.Color(0xb3b683), 0.45);
        scene.add(new THREE.Mesh(appearanceGeometry(this.unitBatch?.fullGeometry(part) ?? part.geometry, appearance), mat));
      }
      const framing = portraitFraming();
      const camera = new THREE.PerspectiveCamera(framing.fov, 1, 0.1, 20);
      camera.position.set(framing.eye.x, framing.eye.y, framing.eye.z);
      camera.lookAt(framing.target.x, framing.target.y, framing.target.z);
      const keyLight = new THREE.DirectionalLight(0xffe1b7, 2.6);
      keyLight.position.set(1.2, 3, 2);
      const rim = new THREE.DirectionalLight(0x91b6dc, 1.8);
      rim.position.set(-1.4, 2, -1);
      scene.add(keyLight, rim, new THREE.HemisphereLight(0xbcd2ea, 0x30302c, 1.1));
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(scene, camera);
      const pixels = new Uint8Array(size * size * 4);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const image = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
          const src = (size - 1 - y) * size * 4;
          image.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
        }
        ctx.putImageData(image, 0, 0);
        portrait = canvas.toDataURL("image/png");
      }
    } catch {
      portrait = null;
    } finally {
      this.renderer.setRenderTarget(previous);
      target.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    // Bounded across selections and infections; a map change drops all identities.
    if (this.portraits.size >= MAX_UNITS * 2) this.portraits.delete(this.portraits.keys().next().value!);
    this.portraits.set(key, portrait);
    return portrait;
  }

  get characterStyle(): "current" | "reference" {
    return this.referenceCharacters ? "reference" : "current";
  }

  /** Change presentation without rebuilding the scene or touching campaign state. */
  setCharacterStyle(style: "current" | "reference"): void {
    if (this.disposed || style === this.characterStyle) return;
    this.referenceCharacters = style === "reference";
    this.characterToken++;
    this.unitBatch?.dispose();
    this.infectedBatch?.dispose();
    this.unitBatch = this.infectedBatch = null;
    this.unitParts = [];
    this.infectedParts = [];
    this.portraits.clear();
    this.motions.clear();
    for (const mesh of this.unitFallback) mesh.visible = true;
    this.infected.visible = true;
    this.rts.minDistance = this.referenceCharacters ? 8 : 22;
    this.rts.zoom(1);
    this.shadowCadence.invalidate();
    void this.loadUnitModel();
    void this.loadInfectedModel();
  }

  private async loadUnitModel(): Promise<void> {
    const token = this.characterToken;
    const batch = await CharacterBatch.load(
      this.scene,
      `${this.artBase}art/${this.referenceCharacters ? "reference/walker.glb" : "survivors/walker.glb"}`,
      MAX_UNITS,
      false,
    );
    if (!batch) return;
    if (this.disposed || token !== this.characterToken) {
      batch.dispose();
      return;
    }
    this.unitBatch = batch;
    this.unitParts = batch.meshes;
    this.portraits.clear();
    for (const mesh of this.unitFallback) mesh.visible = false;
  }

  private async loadInfectedModel(): Promise<void> {
    const token = this.characterToken;
    const batch = await CharacterBatch.load(
      this.scene,
      `${this.artBase}art/${this.referenceCharacters ? "reference/infected.glb" : "infected/infected.glb"}`,
      MAX_INFECTED,
      true,
    );
    if (!batch) return;
    if (this.disposed || token !== this.characterToken) {
      batch.dispose();
      return;
    }
    this.infectedBatch = batch;
    this.infectedParts = batch.meshes;
    this.infected.visible = false;
  }

  /**
   * Loads the structure kit and its wall variants and keeps one instanced mesh per material per kind.
   * Until they arrive (or if a file is missing) the single box mesh keeps drawing, so a
   * broken download costs a silhouette and nothing else.
   */
  private async loadStructureModels(): Promise<void> {
    const kinds: (StructureKind | "wall_junction" | "wall_patch")[] = [
      "wall",
      "wall_junction",
      "wall_patch",
      "gate",
      "tower",
      "farm",
      "well",
    ];
    const loaded = new Map<StructureKind | "wall_junction" | "wall_patch", THREE.InstancedMesh[]>();
    await Promise.all(
      kinds.map(async (kind) => {
        let gltf;
        try {
          gltf = await new GLTFLoader().loadAsync(`${this.artBase}art/structures/${kind}.glb`);
        } catch {
          return;
        }
        gltf.scene.updateMatrixWorld(true);
        const parts: THREE.InstancedMesh[] = [];
        gltf.scene.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const geo = child.geometry.clone();
          geo.applyMatrix4(child.matrixWorld);
          const src = child.material as THREE.MeshStandardMaterial;
          geo.setAttribute("structureDamage", new THREE.InstancedBufferAttribute(new Float32Array(MAX_STRUCTURES), 1));
          const mat = structureMaterial(src, !!geo.getAttribute("color"));
          wetSurface(mat, this.surfaceRain);
          snowSurface(mat, "roof", { value: 1 }, { amount: this.structureSnow, instanceTint: true });
          const inst = new THREE.InstancedMesh(geo, mat, MAX_STRUCTURES);
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          // White keeps the material's own colour; damage and selection lerp from here.
          inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STRUCTURES * 3).fill(1), 3);
          inst.count = 0;
          inst.castShadow = true;
          inst.receiveShadow = true;
          inst.frustumCulled = false;
          this.scene.add(inst);
          parts.push(inst);
        });
        if (parts.length > 0) loaded.set(kind, parts);
      }),
    );
    // Every kind has to arrive: a half-loaded kit would show walls and not gates.
    if (loaded.size !== kinds.length) {
      for (const parts of loaded.values()) {
        for (const part of parts) {
          this.scene.remove(part);
          part.geometry.dispose();
        }
      }
      return;
    }
    for (const [kind, parts] of loaded) this.structureModels.set(kind, { parts, ids: [] });
    this.structuresReady = true;
    this.structures.visible = false;
  }

  /**
   * Drops the prop kit on the sidewalks. Loading is asynchronous and the city
   * can change while it runs, so a token guards against a stale kit landing on
   * a new map.
   */
  /**
   * Lays the street wear down for this map. One merged mesh, one draw call, rebuilt only
   * when the city changes; the texture streams in like the surface maps and, until it
   * lands, the mesh simply draws nothing.
   */
  private buildDecals(sim: Simulation): void {
    if (this.decals) {
      this.scene.remove(this.decals);
      this.decals.geometry.dispose();
      this.decals = null;
    }
    const looted = new Set<number>();
    const kept = new Set<number>();
    sim.state.buildings.forEach((st, i) => {
      if (st.fn !== "none") kept.add(i);
      else if (st.searchProgress >= st.searchTotal) looted.add(i);
    });
    const placements = placeDecals(sim.city, sim.city.seed ?? 1, 3600, looted, kept);
    if (placements.length === 0) return;
    if (!this.decalMat) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 1,
        metalness: 0,
        transparent: true,
        alphaTest: 0.08,
        depthWrite: false,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      this.decalMat = mat;
      mat.opacity = 0;
      new THREE.TextureLoader().load(
        `${this.artBase}art/decals.png`,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          mat.map = tex;
          mat.opacity = 1;
          mat.needsUpdate = true;
        },
        undefined,
        () => {
          /* a missing atlas leaves the streets plain, never broken */
        },
      );
    }
    const mesh = new THREE.Mesh(drape(decalGeometry(placements), sim.city.terrain), this.decalMat);
    // Above asphalt (0.03) and paint (0.05), below the raised curb (0.12).
    mesh.position.y = 0.07;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.decals = mesh;
  }

  /**
   * A flag on every building the survivors have taken over, in the colour of what it is
   * for. A awning on the wall is invisible from an RTS camera; a flag reads from any
   * angle and from the whole zoom range, and it is the one thing on the street that gets
   * brighter as the settlement grows.
   */
  private buildMarks(sim: Simulation): void {
    for (const m of [this.markPoles, this.markFlags]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.markPoles = null;
    this.markFlags = null;
    const taken: { def: (typeof sim.city.buildings)[number]; fn: string }[] = [];
    sim.city.buildings.forEach((def, i) => {
      const st = sim.state.buildings[i];
      if (st && st.fn !== "none") taken.push({ def, fn: st.fn });
    });
    if (taken.length === 0) return;

    const poles = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.06, 0.09, 4.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b3a36, roughness: 0.9, metalness: 0 }),
      taken.length,
    );
    const flags = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide }),
      taken.length,
    );
    const color = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    taken.forEach(({ def, fn }, i) => {
      // On the roof edge facing the street. At the foot of the wall a flag is swallowed
      // by the building it belongs to, which is exactly how the first cut failed.
      const x = def.entrance.x + def.facing.x * 0.6;
      const z = def.entrance.y + def.facing.y * 0.6;
      const base = this.topOf(def) + 0.05;
      tmpM.compose(new THREE.Vector3(x, base + 2.1, z), tmpQ.setFromAxisAngle(up, 0), tmpS.set(1, 1, 1));
      poles.setMatrixAt(i, tmpM);
      // The face turned to the street, not the edge: a flag seen edge-on is four pixels
      // of nothing. Hung off one side of the pole, like a real one.
      const yaw = Math.atan2(def.facing.x, def.facing.y);
      const off = 0.78;
      tmpM.compose(
        new THREE.Vector3(x + Math.cos(yaw) * off, base + 3.7, z - Math.sin(yaw) * off),
        tmpQ.setFromAxisAngle(up, yaw),
        tmpS.set(1, 1, 1),
      );
      flags.setMatrixAt(i, tmpM);
      flags.setColorAt(i, color.setHex(FUNCTION_TINT[fn] ?? 0xffffff));
    });
    for (const m of [poles, flags]) {
      m.instanceMatrix.needsUpdate = true;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    this.markPoles = poles;
    this.markFlags = flags;

    // The warm pool under the door: at night the settlement has to look warm from
    // across the street while the rest of the city stays cold and blue.
    if (this.doorGlow) {
      this.scene.remove(this.doorGlow);
      this.doorGlow.geometry.dispose();
      this.doorGlow = null;
    }
    const glow = this.glowTexture();
    if (!glow) return;
    const pools = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: glow,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        color: 0xffb066,
      }),
      taken.length,
    );
    taken.forEach(({ def }, i) => {
      const x = def.entrance.x + def.facing.x * 1.1;
      const z = def.entrance.y + def.facing.y * 1.1;
      tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      tmpM.compose(new THREE.Vector3(x, 0.11 + this.ground(x, z), z), tmpQ, tmpS.set(5.2, 5.2, 1));
      pools.setMatrixAt(i, tmpM);
    });
    pools.instanceMatrix.needsUpdate = true;
    pools.frustumCulled = false;
    this.scene.add(pools);
    this.doorGlow = pools;
  }

  /** The radial falloff the lamp halos use, drawn once into a canvas. */
  private glowTexture(): THREE.Texture | null {
    if (this._glow) return this._glow;
    if (typeof document === "undefined") return null;
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,214,150,1)");
    g.addColorStop(0.4, "rgba(255,186,110,0.4)");
    g.addColorStop(1, "rgba(255,170,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    this._glow = new THREE.CanvasTexture(canvas);
    return this._glow;
  }

  /** Rebuilds the wear and the door signs only when the settlement actually changed. */
  private refreshBuildingArt(sim: Simulation): void {
    let loot = "";
    let owned = "";
    sim.state.buildings.forEach((st, i) => {
      if (st.fn !== "none") owned += `${i}:${st.fn},`;
      else if (st.searchProgress >= st.searchTotal) loot += `${i},`;
    });
    const decalSig = `${loot}|${owned}`;
    if (decalSig !== this.decalState) {
      this.decalState = decalSig;
      this.buildDecals(sim);
    }
    if (owned !== this.markState) {
      this.markState = owned;
      this.buildMarks(sim);
    }
  }

  private dressStreets(sim: Simulation): void {
    disposePropScene(this.propScene);
    this.propScene = null;
    const token = ++this.propToken;
    const street = placeProps(sim.city, this.sim!.grid, sim.city.seed ?? 1);
    // Litter keeps off the street furniture; a CPU rasteriser gets a third of it.
    const litter = this.reclamation
      ? placeLitter(sim.city, this.reclamation, [...street.values()].flat(), isSoftwareRenderer(this.gpuName) ? 0.35 : 1)
      : new Map<LitterKind, PropPlacement[]>();
    // On a hillside, what stands on the street stands on the ground under it.
    // What lies on it (a car, a skip, rubble) leans with the slope.
    const onGround = <K extends string>(m: Map<K, PropPlacement[]>) =>
      sim.city.terrain
        ? new Map(
            [...m].map(([k, list]) => [
              k,
              list.map((p) => ({
                ...p,
                y: (p.y ?? 0) + this.ground(p.x, p.z),
                ...(LIES_ON_GROUND.has(k) ? { up: this.groundNormal(p.x, p.z, 2 * p.scale) } : {}),
              })),
            ]),
          )
        : m;
    const placements = new Map<PropKind | RoofKind | LitterKind, PropPlacement[]>([
      ...onGround(street),
      ...placeRoofProps(sim.city.buildings, sim.city.seed ?? 1, (b) => this.topOf(b)),
      ...onGround(litter),
    ]);
    void loadProps(this.artBase, placements, (kit) => {
      if (this.disposed || token !== this.propToken) {
        disposePropScene(kit);
        return;
      }
      for (const m of kit.meshes) {
        wetObject(m, this.surfaceRain);
        if (cityBiome(sim.city) === "snow") snowObject(m);
        this.scene.add(m);
      }
      this.propScene = kit;
    });
  }

  /**
   * Hands the loaded maps to the materials that can wear them. Called once per
   * texture as it arrives, so the city gains detail without waiting on boot.
   */
  private applyArt(art: ArtTextures): void {
    const g = this.groundMats;
    if (g) {
      const set = (key: keyof GroundMaterials, tex: THREE.Texture | null, tint = TEXTURED_TINT[key]) => {
        const mat = g[key];
        if (!mat || !tex || mat.map === tex) return;
        mat.map = tex;
        mat.color.setHex(tint);
        mat.needsUpdate = true;
      };
      // An imported map has no blocks, so its base is street-level paving, not a lawn.
      set(
        "ground",
        this.groundImported || this.groundArid ? art.concrete : art.grass,
        this.groundImported ? this.biomeProfile.urbanGround : this.biomeProfile.ground,
      );
      set("blocks", art.sidewalk);
      set("curbs", art.concrete);
      set("roads", art.asphalt);
      set("parks", art.grass, this.biomeProfile.park);
      for (const [mat, detail, scale] of [
        [g.roads, art.asphalt_detail, 0.025],
        [g.blocks, art.sidewalk_detail, 0.045],
      ] as const) {
        if (!mat || !detail || mat.bumpMap === detail) continue;
        mat.bumpMap = detail;
        mat.bumpScale = scale;
        mat.roughnessMap = detail;
        mat.needsUpdate = true;
      }
    }
    if (this.buildings) this.buildings.setArt(art);
    this.decorBuildings?.setArt(art);
    if (this.outskirts) setOutskirtsArt(this.outskirts, art);
    this.doors?.setMap(art.door);
    this.vfx?.setAtlas(art.spark_atlas);
    this.vfx?.setMuzzleAtlas(art.muzzle_atlas);
    this.vfx?.setMeleeAtlas(art.melee_atlas);
    this.vfx?.setDeathAtlas(art.death_atlas);
    this.vfx?.setDustAtlas(art.dust_atlas);
    this.vfx?.setCollapseAtlas(art.collapse_atlas);
  }

  private groundMats: GroundMaterials | null = null;
  private groundImported = false;
  private groundArid = false;
  private readonly snowOverlayTint = { value: 0 };
  private readonly surfaceRain = { value: 0 };
  private readonly waterWind = { value: 1 };
  private readonly structureSnow = { value: 0 };
  private biomeProfile = BIOME_VISUALS.temperate;
  private vegetation: Vegetation | null = null;
  private reclamationTex: THREE.DataTexture | null = null;
  private reclamation: ReclamationField | null = null;
  private grass: Grass | null = null;
  private art: ArtTextures;
  private propScene: PropScene | null = null;
  private unitBatch: CharacterBatch | null = null;
  private infectedBatch: CharacterBatch | null = null;
  private unitParts: THREE.InstancedMesh[] = [];
  private infectedParts: THREE.InstancedMesh[] = [];
  private readonly unitContact: UnitContact;
  private readonly snowTracks: SnowTracks;
  private readonly rainImpacts: RainImpacts;
  private readonly aftermath = new CombatAftermath();
  private motions = new Map<EntityId, CharacterMotion>();
  private disposed = false;
  private readonly portraits = new Map<string, string | null>();
  private unitFallback: THREE.InstancedMesh[] = [];
  private artBase: string;
  private referenceCharacters: boolean;
  private characterToken = 0;
  private propToken = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    opts: { baseUrl?: string; post?: PostMode; quality?: QualityMode; slowGpu?: string; characterStyle?: "current" | "reference" } = {},
  ) {
    this.artBase = opts.baseUrl ?? "./";
    this.referenceCharacters = opts.characterStyle === "reference";
    this.art = loadArtTextures(this.artBase, (art) => this.applyArt(art));
    // The post chain draws the scene into its own 4x MSAA target and only a full-screen
    // quad reaches the canvas, so a multisampled canvas would be memory and a resolve per
    // frame for nothing. The canvas keeps MSAA only when the game starts without the chain.
    // Turned off with F4 later, the frame still goes through an MSAA target (setPost).
    const mode = opts.post ?? "auto";
    // A GPU that starts on the low tier has no chain at all: the canvas keeps its own MSAA.
    this.qualityMode = opts.quality ?? "auto";
    const probed = mode === "auto" ? probeRendererName() : "";
    const antialias = !wantsEffects(mode, resolveQuality(this.qualityMode, probed, opts.slowGpu), probed);
    this.canvasAntialias = antialias;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    // Redrawn on a cadence (shadowCadence.ts), not every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    // The post chain draws several passes a frame; count them all as one frame.
    this.renderer.info.autoReset = false;
    this.gpuName = rendererName(this.renderer.getContext());
    this.tier = resolveQuality(this.qualityMode, this.gpuName, opts.slowGpu);
    this.renderer.shadowMap.type = TIERS[this.tier].softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.rts = new RtsCamera(canvas.clientWidth / Math.max(1, canvas.clientHeight));
    if (this.referenceCharacters) this.rts.minDistance = 8;
    this.setPost(mode);
    this.scene.add(this.skyDome.mesh);
    // A software rasteriser gets a lighter shower: the streaks are lines, and lines are its slow path.
    // The same drops cover the view at every zoom (rainBox), so this is the
    // density on screen. Lines are cheap on a GPU; a software rasteriser gets fewer.
    this.rain = new Rain(this.postEnabled ? 6000 : 1200);
    this.scene.add(this.rain.lines);
    this.snowfall = new Snowfall(isSoftwareRenderer(this.gpuName) ? 500 : 1800);
    this.scene.add(this.snowfall.points);
    this.scene.fog = new THREE.Fog(0x9fb2c0, 220, 620);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.hqLight, this.markers);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -160;
    sc.right = 160;
    sc.top = 160;
    sc.bottom = -160;
    sc.near = 10;
    sc.far = 600;
    this.sun.shadow.bias = -0.0008;

    const capsule = new THREE.CapsuleGeometry(0.34, 0.85, 3, 8);
    capsule.translate(0, 0.77, 0);
    this.survivors = this.instanced(capsule, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), MAX_UNITS, true);
    const head = new THREE.SphereGeometry(0.27, 10, 8);
    head.translate(0, 1.72, 0);
    this.heads = this.instanced(head, new THREE.MeshStandardMaterial({ color: 0xe0b48f, roughness: 0.7 }), MAX_UNITS, true);
    const pack = new THREE.BoxGeometry(0.5, 0.55, 0.3);
    pack.translate(0, 1.0, -0.38);
    this.packs = this.instanced(pack, new THREE.MeshStandardMaterial({ color: 0x8a6a3c }), MAX_UNITS, false);
    this.unitFallback = [this.survivors, this.heads, this.packs];
    void this.loadUnitModel();
    const ring = new THREE.RingGeometry(0.62, 0.8, 24);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, 0.12, 0);
    this.rings = this.instanced(
      ring,
      new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.9, depthWrite: false }),
      MAX_UNITS,
      false,
    );
    const marker = new THREE.CircleGeometry(1, 4);
    this.survivorMarkerBacks = this.instanced(
      marker,
      new THREE.MeshBasicMaterial({
        color: 0x11141a,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.95,
      }),
      MAX_UNITS,
      false,
    );
    this.survivorMarkers = this.instanced(
      marker,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.95,
      }),
      MAX_UNITS,
      false,
    );
    this.survivorMarkerBacks.renderOrder = 8;
    this.survivorMarkers.renderOrder = 9;
    const zombie = new THREE.CapsuleGeometry(0.36, 0.8, 3, 7);
    zombie.translate(0, 0.76, 0);
    this.infected = this.instanced(
      zombie,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }),
      MAX_INFECTED,
      true,
    );
    // The capsule keeps drawing until the model lands, then it is hidden: a
    // missing GLB costs an infected its silhouette and nothing else.
    void this.loadInfectedModel();
    // The box above keeps drawing until the five models land; if they never do, the
    // game still shows a structure, just a crude one.
    void this.loadStructureModels();
    const bar = new THREE.PlaneGeometry(1, 0.14);
    this.hpBg = this.instanced(
      bar,
      new THREE.MeshBasicMaterial({ color: 0x1a1a1a, depthTest: false, transparent: true, opacity: 0.8 }),
      MAX_UNITS + MAX_INFECTED,
      false,
    );
    const fg = new THREE.PlaneGeometry(1, 0.14);
    fg.translate(0.5, 0, 0.001);
    this.hpFg = this.instanced(
      fg,
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }),
      MAX_UNITS + MAX_INFECTED,
      false,
    );
    this.hpBg.renderOrder = 10;
    this.hpFg.renderOrder = 11;

    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    this.structures = this.instanced(
      box,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
      MAX_STRUCTURES,
      true,
    );
    this.plinths = this.instanced(box, new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95 }), MAX_STRUCTURES, true);
    for (const mesh of [this.structures, this.plinths]) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      wetSurface(material, this.surfaceRain);
      snowSurface(material, "roof", { value: 0 }, { amount: this.structureSnow });
    }
    this.blueprints = this.instanced(
      box,
      new THREE.MeshBasicMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.45, depthWrite: false }),
      MAX_STRUCTURES,
      false,
    );
    // The placement ghost draws over everything: a gate set into a wall was otherwise
    // hidden inside that wall, exactly where the player needs to see green or red.
    this.preview = this.instanced(
      box,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false, depthTest: false }),
      400,
      false,
    );
    this.preview.renderOrder = 10;

    this.selectionBox = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd34d }));
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    const flag = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 8, 6).translate(0, 4, 0),
      new THREE.MeshStandardMaterial({ color: 0xdddddd }),
    );
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.5).translate(1.3, 7.1, 0),
      new THREE.MeshStandardMaterial({ color: 0xe8913a, side: THREE.DoubleSide }),
    );
    flag.add(pole, cloth);
    this.hqMarker = new THREE.Mesh();
    this.hqMarker.add(flag);
    this.hqMarker.visible = false;
    this.scene.add(this.hqMarker);

    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 6), 3));
    tg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 6), 3));
    this.tracers = new THREE.LineSegments(
      tg,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.tracers.frustumCulled = false;
    this.scene.add(this.tracers);

    this.unitContact = new UnitContact(this.scene, MAX_UNITS + MAX_INFECTED);
    this.snowTracks = new SnowTracks(this.scene);
    this.rainImpacts = new RainImpacts(this.scene);
    this.vfx = new VfxSystem(this.scene, undefined, this.art.spark_atlas);
    this.vfx.setMuzzleAtlas(this.art.muzzle_atlas);
    this.vfx.setMeleeAtlas(this.art.melee_atlas);
    this.vfx.setDeathAtlas(this.art.death_atlas);
    this.vfx.setDustAtlas(this.art.dust_atlas);
    this.vfx.setCollapseAtlas(this.art.collapse_atlas);
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, shadows: boolean): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(m);
    return m;
  }

  setSimulation(sim: Simulation): void {
    this.sim = sim;
    // A new map/save must not inherit the previous city's front or capture override.
    this.weatherOverride = null;
    this.weatherNow = { ...WEATHER[this.weather] };
    this.surfaceRain.value = cityBiome(sim.city) === "snow" ? 0 : this.weatherNow.rain;
    this.waterWind.value = waterWindStrength(this.weatherNow);
    this.structureSnow.value = cityBiome(sim.city) === "snow" ? 1 : 0;
    this.motions.clear();
    this.aftermath.clear();
    this.portraits.clear();
    if (this.cityGroup) {
      this.scene.remove(this.cityGroup);
    }
    if (this.buildings) {
      this.scene.remove(this.buildings.mesh);
      this.buildings.dispose();
    }
    const city = sim.city;
    this.shadowCadence.invalidate();
    this.selectionOutlineOf = -1;
    this.structureState = NaN;
    const ground = buildCityGround(city, { wind: this.waterWind, rain: this.surfaceRain });
    this.vegetation?.dispose();
    this.grass?.dispose();
    this.reclamationTex?.dispose();
    this.reclamationTex = ground.reclamationTexture;
    this.reclamation = ground.reclamation;
    this.snowTracks.reset(cityBiome(city) === "snow" ? ground.reclamation : null, city.terrain);
    this.rainImpacts.reset(cityBiome(city) === "snow" ? null : ground.reclamation, city.terrain, city.roads);
    // A CPU rasteriser (CI, a machine without a driver) pays for every alpha-tested
    // blade; it gets an eighth of the grass, a GPU the whole field.
    this.grass = new Grass(city, ground.reclamation, isSoftwareRenderer(this.gpuName) ? 0.12 : 1);
    ground.group.add(this.grass.mesh);
    this.cityGroup = ground.group;
    this.vegetation = new Vegetation(ground.group.getObjectByName("park-tree-fallback"));
    ground.group.add(this.vegetation.group);
    // Crowns and their shadows are the frame on a CPU rasteriser: keep an even sixth.
    // The ring of city drawn round a generated map grows as the map does: its parks' trees,
    // and what seeded itself in its lots.
    void this.vegetation.load(withDecor(city), this.artBase, ground.reclamation, isSoftwareRenderer(this.gpuName) ? 0.16 : 1);
    this.groundMats = ground.materials;
    for (const material of [ground.materials.blocks, ground.materials.curbs]) {
      if (material) wetSurface(material, this.surfaceRain);
    }
    for (const name of ["quays", "bridge-parapets"]) {
      const mesh = ground.group.getObjectByName(name);
      if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) {
        wetSurface(mesh.material, this.surfaceRain);
      }
    }
    this.groundImported = ground.imported;
    this.groundArid = cityBiome(city) === "arid";
    this.biomeProfile = biomeVisuals(city);
    this.applyArt(this.art);
    this.scene.add(this.cityGroup);

    this.buildings = new BuildingBatch(city.buildings, city.terrain, this.biomeProfile);
    this.groundTop = terrainTop(city.terrain);
    const seats = city.buildings.map((b) => buildingSeat(b, city.terrain));
    this.buildingBases = new Float32Array(seats.map((s) => s.base));
    this.buildingTops = new Float32Array(seats.map((s) => s.base + s.height));
    this.rts.groundHeight = city.terrain ? (x, z) => heightAt(city.terrain, x, z) : null;
    this.vfx?.setGround(city.terrain);
    // Textures may already have arrived before the city existed: apply the
    // building maps now, and let applyArt handle anything that lands later.
    if (cityBiome(city) === "snow") {
      snowSurface(this.buildings.materials.roof, "roof", this.snowOverlayTint);
      snowSurface(this.buildings.materials.trim, "roof", this.snowOverlayTint);
    }
    wetSurface(this.buildings.materials.roof, this.surfaceRain);
    this.buildings.setArt(this.art);
    this.scene.add(this.buildings.mesh);
    // Birds, strays and rats: scenery that lives in the city (fauna.ts).
    if (this.fauna) {
      this.scene.remove(this.fauna.group);
      this.fauna.dispose();
    }
    this.fauna = new Fauna(city, city.seed ?? 1);
    this.faunaFxSeq = sim.fxSeq;
    this.scene.add(this.fauna.group);
    // The city drawn round a generated map: the same buildings, painted once in their
    // type's colour, shut and dark. Not picked, not played, and not shadowed.
    if (this.decorBuildings) {
      this.scene.remove(this.decorBuildings.mesh);
      this.decorBuildings.dispose();
      this.decorBuildings = null;
    }
    if (city.decor?.buildings.length) {
      const decor = new BuildingBatch(city.decor.buildings, city.terrain, this.biomeProfile);
      decor.mesh.castShadow = false;
      decor.mesh.name = "decor-buildings";
      city.decor.buildings.forEach((b, i) => {
        tmpC.setHex(BUILDING_TYPES[b.type].color).multiplyScalar(0.82);
        decor.setColors(i, tmpC, tmpC, 0);
      });
      decor.commitColors();
      if (cityBiome(city) === "snow") {
        snowSurface(decor.materials.roof, "roof");
        snowSurface(decor.materials.trim, "roof");
      }
      wetSurface(decor.materials.roof, this.surfaceRain);
      decor.setArt(this.art);
      this.decorBuildings = decor;
      this.scene.add(decor.mesh);
    }
    if (this.doors) {
      this.scene.remove(this.doors.group);
      this.doors.dispose();
    }
    this.doors = new Doors(city.buildings, city.terrain);
    if (cityBiome(city) === "snow") snowObject(this.doors.group);
    this.doors.setMap(this.art.door);
    this.scene.add(this.doors.group);
    if (this.contact) {
      this.scene.remove(this.contact);
      this.contact.geometry.dispose();
      (this.contact.material as THREE.Material).dispose();
    }
    this.contact = buildContactShadows([...city.buildings, ...(city.decor?.buildings ?? [])]);
    this.contact.geometry = drape(this.contact.geometry, city.terrain);
    this.scene.add(this.contact);
    if (this.outskirts) {
      this.scene.remove(this.outskirts);
      disposeOutskirts(this.outskirts);
    }
    this.outskirts = buildOutskirts(
      placeOutskirts(city, city.seed ?? 1).map((b) => (city.terrain ? { ...b, y: heightAt(city.terrain, b.x, b.z) } : b)),
    );
    if (cityBiome(city) === "snow") snowObject(this.outskirts);
    setOutskirtsArt(this.outskirts, this.art);
    this.scene.add(this.outskirts);
    this.refreshBuildingColors();
    this.dressStreets(sim);
    this.buildDecals(sim);
    this.buildFootprintOverlay(sim);
    this.rts.setBounds(0, city.width, 0, city.height);
    this.rts.jumpTo(city.width / 2, city.height / 2);
    this.lastFxSeq = sim.fxSeq;
  }

  /**
   * Outlines every building footprint on the ground, behind `?feet=1`.
   *
   * A playtest report is a screenshot, and a screenshot cannot say whether a wall that
   * covers the street belongs to a footprint that covers the street — from a low camera a
   * tall facade hides the road behind it. This draws the answer on the ground.
   */
  private buildFootprintOverlay(sim: Simulation): void {
    // A new map rebuilds the city but not the scene: the previous overlay stayed behind,
    // so a second game drew the footprints of the first one over empty lots.
    const previous = this.scene.getObjectByName("feet") as THREE.LineSegments | undefined;
    if (previous) {
      this.scene.remove(previous);
      previous.geometry.dispose();
      (previous.material as THREE.Material).dispose();
    }
    if (!globalThis.location?.search.includes("feet=1")) return;
    const pts: number[] = [];
    for (const b of sim.city.buildings) {
      const poly = b.footprint ?? [
        { x: b.rect.x, y: b.rect.y },
        { x: b.rect.x + b.rect.w, y: b.rect.y },
        { x: b.rect.x + b.rect.w, y: b.rect.y + b.rect.h },
        { x: b.rect.x, y: b.rect.y + b.rect.h },
      ];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const c = poly[(i + 1) % poly.length];
        pts.push(a.x, 0.16, a.y, c.x, 0.16, c.y);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xffd23f, depthWrite: false, transparent: true, opacity: 0.95 });
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 3;
    lines.name = "feet";
    this.scene.add(lines);
  }

  /** Recolors buildings for exploration, functions and overlays. */
  refreshBuildingColors(): void {
    const sim = this.sim;
    if (!sim || !this.buildings) return;
    this.snowOverlayTint.value = this.overlay === "none" ? 0 : 1;
    sim.city.buildings.forEach((def, i) => {
      const st = sim.state.buildings[i];
      // A lattice tower is painted iron whatever the shops under it sell.
      tmpC.setHex(
        def.colour !== undefined
          ? def.colour
          : def.landmark === "lattice"
            ? LATTICE_IRON
            : def.landmark === "rockcut"
              ? ROSE_SANDSTONE
              : def.landmark && ANCIENT_STONE.has(def.landmark)
                ? WORN_STONE
                : BUILDING_TYPES[def.type].color,
      );
      // A mapper's colour on ancient stone is a swatch, not weathered rock: Giza's pyramids
      // are tagged #f69b3c, a traffic-cone orange. Drawn halfway to worn stone.
      if (def.colour !== undefined && def.landmark && ANCIENT_STONE.has(def.landmark)) tmpC.lerp(tmpC2.setHex(WORN_STONE), 0.6);
      if (this.overlay === "resources") {
        const left = st.fn === "none" ? bagTotal(st.remainingLoot) / Math.max(1, st.searchTotal) : 0;
        tmpC.setRGB(0.25 + 0.1 * (1 - left), 0.3 + 0.6 * left, 0.25);
      } else if (this.overlay === "danger") {
        const d = Math.min(1, st.hiddenInfected / 8);
        tmpC.setRGB(0.3 + 0.6 * d, 0.3 * (1 - d) + 0.15, 0.3 * (1 - d) + 0.15);
      } else {
        if (st.fn !== "none") tmpC.lerp(tmpC2.setHex(FUNCTION_TINT[st.fn] ?? 0xffffff), 0.12);
        else if (st.searchProgress >= st.searchTotal) {
          const grey = 0.299 * tmpC.r + 0.587 * tmpC.g + 0.114 * tmpC.b;
          tmpC.lerp(tmpC2.setRGB(grey, grey, grey), 0.45).multiplyScalar(0.78);
        } else if (!st.explored) tmpC.multiplyScalar(0.82);
        if (st.cache) tmpC.lerp(tmpC2.setHex(0x4ee0c0), 0.5);
      }
      if (i === this.hoverBuilding) tmpC.lerp(tmpC2.setHex(0xffffff), 0.18);
      // The roof map is already dark tar: tinting it at 0.7 as well turned roofs to mud.
      roofC.copy(tmpC);
      // Windows glow only in settlement buildings.
      this.buildings!.setColors(i, tmpC, roofC, st.fn !== "none" ? 1 : 0);
    });
    this.buildings.commitColors();
    this.refreshBuildingArt(sim);
  }

  /** The driver's name, for the dev overlay and for deciding the post chain. */
  readonly gpuName: string;
  private postFx: PostFx | null = null;
  private skyEnv: THREE.Texture | null = null;
  private contact: THREE.Mesh | null = null;
  private outskirts: THREE.Group | null = null;
  private decorBuildings: BuildingBatch | null = null;
  private skyDome = new SkyDome();
  private rain: Rain | null = null;
  private snowfall: Snowfall | null = null;
  private weatherNow: WeatherState = { ...WEATHER.clear };
  private weatherOverride: WeatherKind | null = null;
  private frameDt = 0;

  /** The weather being drawn: the day's, from the seed, unless a capture forced one. */
  get weather(): WeatherKind {
    const sim = this.sim;
    return this.weatherOverride ?? (sim ? weatherFor(sim.state.seed, sim.clock.day, cityBiome(sim.city)) : "clear");
  }

  /** Forces a weather (captures and tests), or null to follow the day again. `instant` skips the front. */
  setWeather(kind: WeatherKind | null, instant = false): void {
    this.weatherOverride = kind;
    if (instant) this.weatherNow = { ...WEATHER[this.weather] };
  }
  private postMode: PostMode = "auto";
  /** Whether the canvas was created with MSAA (only when the chain was off at load). */
  private canvasAntialias = true;
  private daylight = 1;
  private skyColor = new THREE.Color();
  private sunDir = new THREE.Vector3();

  /** Whether bloom and the grade are being drawn. */
  get postEnabled(): boolean {
    return this.postFx?.effects ?? false;
  }

  get post(): PostMode {
    return this.postMode;
  }

  /** Turns the post chain on, off, or leaves it to the driver (off on a software rasteriser). */
  setPost(mode: PostMode): void {
    this.postMode = mode;
    const tier = TIERS[this.tier];
    const want = wantsEffects(mode, this.tier, this.gpuName);
    // The sky environment is sampled in every lit fragment. On a GPU that is
    // free; on a software rasteriser it took the e2e job from 8 minutes to 15
    // and four specs past their timeouts, so it follows the same switch.
    const env = want && tier.environment;
    if (env && !this.scene.environment) this.scene.environment = this.skyEnv ??= skyEnvironment(this.renderer);
    else if (!env) this.scene.environment = null;
    // Without the effects, a canvas that has no MSAA of its own still draws through
    // the chain's MSAA target, so the edges stay smooth after F4.
    const chain = want ? "effects" : this.canvasAntialias ? "none" : "resolve";
    const has = !this.postFx ? "none" : this.postFx.effects ? "effects" : "resolve";
    if (chain === has && (!this.postFx || this.postFx.samples === tier.samples)) return;
    this.postFx?.dispose();
    this.postFx = null;
    if (chain === "none") return;
    this.postFx = new PostFx(this.renderer, this.scene, this.rts.camera, chain === "effects", tier.samples);
    const size = this.renderer.getSize(new THREE.Vector2());
    this.postFx.setSize(size.x, size.y, this.renderer.getPixelRatio());
    this.postFx.setMood(this.daylight);
  }

  private shadowCadence = new ShadowCadence();
  private shadowDue = true;

  private draw(): void {
    this.renderer.info.reset();
    // Set here, not where the cadence is asked: any other render on this renderer
    // (the portrait) would otherwise spend the flag.
    this.renderer.shadowMap.needsUpdate = this.shadowDue;
    this.shadowDue = false;
    if (this.postFx) this.postFx.render();
    else this.renderer.render(this.scene, this.rts.camera);
  }

  private governor = new ResolutionGovernor();
  private qualityMode: QualityMode = "auto";
  private tier: Quality = "high";

  /** The tier being drawn. "auto" starts high and falls to low when resolution runs out. */
  get quality(): Quality {
    return this.tier;
  }

  get qualityChoice(): QualityMode {
    return this.qualityMode;
  }

  /** Forces a tier, or hands the choice back to the frame times ("auto" keeps the current one). */
  setQuality(mode: QualityMode): void {
    this.qualityMode = mode;
    if (mode !== "auto") this.applyTier(mode);
  }

  private applyTier(tier: Quality): void {
    if (tier === this.tier) return;
    this.tier = tier;
    const type = TIERS[tier].softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== type) {
      this.renderer.shadowMap.type = type;
      // The filter is compiled into every lit program, and three.js only notices on a rebuild.
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        for (const mat of Array.isArray(m) ? m : m ? [m] : []) mat.needsUpdate = true;
      });
      this.shadowDue = true;
    }
    this.setPost(this.postMode);
  }
  private cssSize = { width: 0, height: 0 };
  /** Render scale the governor has settled on, 1 being the display's pixel ratio (capped at 2). */
  get resolutionScale(): number {
    return this.governor.scale;
  }

  /**
   * Feeds the real interval between two frames to the resolution governor. A software
   * rasteriser is slow by nature and its frames say nothing about fill rate, so it
   * keeps its resolution.
   */
  observeFrame(ms: number): void {
    if (isSoftwareRenderer(this.gpuName)) return;
    const scale = this.governor.sample(ms);
    // Resolution is the first thing to go; when it is at its floor and the frames are
    // still slow, the low tier takes over (quality.ts): no bloom or grade unless the
    // player forced them with F4, fewer MSAA samples, plain shadows, no sky reflections.
    if (this.governor.starved && this.qualityMode === "auto") this.applyTier("low");
    if (scale === null) return;
    // Honour the governor floor in both scene targets. The HUD is HTML and
    // retains native text resolution independently of the WebGL canvas.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * scale);
    this.resize(this.cssSize.width, this.cssSize.height);
  }

  resize(width: number, height: number): void {
    this.cssSize = { width, height };
    this.renderer.setSize(width, height, false);
    this.postFx?.setSize(width, height, this.renderer.getPixelRatio());
    this.rts.camera.aspect = width / Math.max(1, height);
    this.rts.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------
  // Picking
  // ---------------------------------------------------------------------

  private ray(ndcX: number, ndcY: number): THREE.Raycaster {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.rts.camera);
    return this.raycaster;
  }

  groundPoint(ndcX: number, ndcY: number): { x: number; y: number } | null {
    const r = this.ray(ndcX, ndcY).ray;
    const hit = rayGround(r.origin, r.direction, this.sim?.city.terrain, this.groundTop);
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** Height of the ground at a map point: 0 on a flat map. */
  ground(x: number, z: number): number {
    return heightAt(this.sim?.city.terrain, x, z);
  }

  /** The ground's normal at a point, from its heights `reach` metres either side. */
  groundNormal(x: number, z: number, reach: number): [number, number, number] {
    return groundNormal(this.sim?.city.terrain, x, z, reach);
  }

  /** Highest ground on the map, where a pick starts marching down. */
  private groundTop = 0;
  /** The ground each building stands on: the lowest under its outline (BuildingBatch does the same). */
  private buildingBases: Float32Array = new Float32Array(0);

  /** Where a building's roof is drawn: its base plus its drawn height. */
  private buildingTops: Float32Array = new Float32Array(0);

  topOf(b: { index: number; height: number }): number {
    return this.buildingTops[b.index] ?? b.height;
  }

  baseOf(b: { index: number }): number {
    return this.buildingBases[b.index] ?? 0;
  }

  pickBuilding(ndcX: number, ndcY: number): number {
    if (!this.buildings) return -1;
    return this.buildings.pick(this.ray(ndcX, ndcY));
  }

  pickStructure(ndcX: number, ndcY: number): EntityId {
    const r = this.ray(ndcX, ndcY);
    let best: { id: EntityId; d: number } | null = null;
    for (const { parts, ids } of this.structureModels.values()) {
      for (const part of parts) {
        const hit = r.intersectObject(part, false)[0];
        if (!hit || hit.instanceId === undefined) continue;
        const id = ids[hit.instanceId] ?? -1;
        if (id >= 0 && (!best || hit.distance < best.d)) best = { id, d: hit.distance };
      }
    }
    if (!this.structuresReady) {
      const hit = r.intersectObject(this.structures, false)[0];
      if (hit && hit.instanceId !== undefined) {
        const id = this.structureIds[hit.instanceId] ?? -1;
        if (id >= 0 && (!best || hit.distance < best.d)) best = { id, d: hit.distance };
      }
    }
    const blue = r.intersectObject(this.blueprints, false)[0];
    if (blue && blue.instanceId !== undefined && (!best || blue.distance < best.d)) {
      return this.blueprintIds[blue.instanceId] ?? -1;
    }
    return best?.id ?? -1;
  }

  /** Screen position (CSS pixels) of a world point. */
  toScreen(x: number, y: number, h = 1): { x: number; y: number; visible: boolean } {
    tmpV.set(x, h + this.ground(x, y), y).project(this.rts.camera);
    const w = this.canvas.clientWidth;
    const hh = this.canvas.clientHeight;
    return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * hh, visible: tmpV.z < 1 };
  }

  // ---------------------------------------------------------------------
  // Frame
  // ---------------------------------------------------------------------

  render(dt: number): void {
    const sim = this.sim;
    this.time += dt;
    // Wrapped, so the ripples keep their float precision after hours of play.
    WATER_TIME.value = (WATER_TIME.value + dt) % 3600;
    this.frameDt = dt;
    this.rts.update(dt);
    if (sim) {
      const alpha = sim.alpha;
      this.updateLighting(sim);
      this.updateUnits(sim, alpha);
      this.updateStructures(sim);
      this.updateSelection(sim);
      this.updatePreview(sim);
      this.updateFx(sim, dt);
    }
    const wind = foliageWindStrength(this.weatherNow);
    this.vegetation?.update(this.time, this.rts.camera, wind);
    this.grass?.update(this.time, wind);
    if (sim && this.fauna) this.updateFauna(sim, dt);
    this.vfx.update(dt, this.rts.camera);
    this.draw();
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  /** Triangles the last frame submitted, for probes and budget checks. */
  get trianglesRendered(): number {
    return this.renderer.info.render.triangles;
  }

  get geometryCount(): number {
    return this.renderer.info.memory.geometries;
  }

  /** Draws one frame without advancing the simulation, for probes and captures. */
  renderFrame(): void {
    // Probes and captures measure or show a whole frame, shadow pass included.
    this.shadowDue = true;
    this.shadowCadence.invalidate();
    this.draw();
  }

  private updateLighting(sim: Simulation): void {
    const h = sim.clock.hourFloat;
    // Sun travels east to west between 06:00 and 18:00.
    const dayT = (h - 6) / 12;
    const elev = Math.sin(Math.PI * Math.min(1, Math.max(0, dayT)));
    const daylight = Math.min(1, Math.max(0, Math.min(h - 5.3, 19.2 - h) / 1.6));
    const az = Math.PI * dayT;
    const tgt = this.rts.target;
    // The shadow camera has to cover what the camera can see, and an RTS camera sees more
    // as it pulls back. A fixed box left the far half of the screen unlit — buildings with
    // a shadow on one side and none on the other, the sixth playtest report.
    // Past the 320 m every map allows, the cap grows with the map's own zoom limit: on a
    // 1600 m map at 720 m a 340 m box left most of the screen without shadows.
    const half = Math.max(90, Math.min((340 * this.rts.maxDistance) / BASE_MAX_DISTANCE, this.rts.distance * 1.15));
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - half) > 1) {
      sc.left = -half;
      sc.right = half;
      sc.top = half;
      sc.bottom = -half;
      sc.far = 600 + half;
      sc.updateProjectionMatrix();
    }
    // The sun follows the view, and a centre that slides by fractions of a texel makes
    // every shadow edge crawl while the camera pans. Whole texels keep them still.
    this.sun.position.set(tgt.x + Math.cos(az) * 160, 30 + elev * 200, tgt.z + 70);
    lightBasis.lookAt(this.sun.position, tgt, UP).extractBasis(lightRight, lightUp, tmpV);
    const snapped = snapToTexels(tgt, lightRight, lightUp, (2 * sc.right) / this.sun.shadow.mapSize.x);
    this.sun.position.add(tmpV.set(snapped.x - tgt.x, snapped.y - tgt.y, snapped.z - tgt.z));
    this.sun.target.position.set(snapped.x, snapped.y, snapped.z);
    this.shadowDue = this.shadowCadence.due(snapped.x, snapped.z, sc.right);
    const dusk = 1 - Math.abs(elev * 2 - 0.4) * 1.2;
    const atmosphere = this.biomeProfile.atmosphere;
    const sunColor = tmpC2.setHex(atmosphere.sun).lerp(SUN_DUSK, Math.max(0, Math.min(1, dusk)) * 0.6);
    this.sun.color.copy(daylight > 0.05 ? sunColor : MOON);
    // The moon is a real key light: at 1.0 the night was a dark green murk where
    // the streets, the units and the horde all had the same value.
    // Weather arrives as a front: the state eases toward the day's kind.
    const w = (this.weatherNow = easeWeather(this.weatherNow, WEATHER[this.weather], this.frameDt));
    this.surfaceRain.value = cityBiome(sim.city) === "snow" ? 0 : w.rain;
    this.waterWind.value = waterWindStrength(w);
    this.sun.intensity = lerp(2.3, 3.6, daylight) * (1 - w.dim * 0.6);
    // Fill comes from two places: the hemisphere (cheap, flat) and the sky
    // environment (follows the surface normal and gives metal something to
    // reflect). The hemisphere used to carry all of it at 1.6, which filled
    // every shadow and made noon look overcast; it is lower now, the fill is
    // bluer than the sun, and the shadows have a colour.
    // Without the environment the hemisphere carries its share of the fill too.
    const envFill = lerp(0.3, 0.58, daylight);
    // Cloud takes from the sun and gives a little back as flat fill.
    this.hemi.intensity = (lerp(1.25, 0.88, daylight) + (this.scene.environment ? 0 : envFill)) * (1 + w.dim * 0.25);
    this.hemi.color.set(daylight > 0.3 ? atmosphere.skyFill : 0x6a84cc);
    // Regional ground bounce: soil, vegetation or snow; keep the night fill shared.
    this.hemi.groundColor.set(daylight > 0.3 ? atmosphere.groundFill : 0x232838);
    this.scene.environmentIntensity = envFill;
    this.daylight = daylight;
    this.vfx.setDaylight(daylight);
    this.unitBatch?.setDaylight(daylight);
    this.infectedBatch?.setDaylight(daylight);
    // Tactical symbols identify people; they should not look like lamps at night.
    (this.survivorMarkers.material as THREE.MeshBasicMaterial).color.setScalar(lerp(0.28, 1, daylight));
    this.postFx?.setMood(daylight, w.dim, atmosphere);
    // The fog and the clear colour take the sky's horizon, so the far ground
    // dissolves into the dome instead of meeting it at a line.
    const colors = skyColors(daylight, dusk, w.cloud, atmosphere);
    const sky = this.skyColor.setRGB(colors.horizon[0], colors.horizon[1], colors.horizon[2]);
    this.scene.background = sky;
    this.sunDir.copy(this.sun.position).sub(tgt).normalize();
    this.skyDome.mesh.visible = skyInView(this.rts.pitch, THREE.MathUtils.degToRad(this.rts.camera.fov));
    if (this.skyDome.mesh.visible) {
      this.skyDome.update(this.rts.camera.position, colors, this.sunDir, this.sun.color, daylight, w.cloud, this.time);
    }
    this.rain?.update(this.time, tgt, w.rain, lerp(0.35, 1, daylight), this.rts.distance);
    this.rainImpacts.update(this.time, tgt, this.surfaceRain.value, lerp(0.35, 1, daylight), this.rts.distance);
    this.snowfall?.update(
      this.time,
      tgt,
      w.snow,
      lerp(0.4, 1, daylight),
      this.rts.distance,
      this.canvas.height,
      this.renderer.getPixelRatio(),
    );
    // Rain leaves the asphalt wet: smoother, so it takes a sheen from the sky.
    const roads = this.groundMats?.roads;
    if (roads) roads.roughness = lerp(0.9, 0.42, w.rain);
    // Night pulls the fog in: the map edge disappears and the streets read as a
    // place you cannot see the end of, which is the point of the night phase.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(sky);
    // Fog weather closes in to about a block and a half: the far street is a
    // guess, the near one is still playable. At 18 to 210 m it was a whiteout.
    // Fog is measured from the lens, but what the player looks at is the
    // target: zoomed out to 320 m the whole map sat inside a rain's fog and
    // read as a white sheet. Pushing it out by how far the camera stands from
    // the target (past the closest 120 m) keeps the same haze on the ground at
    // every zoom.
    const pull = Math.max(0, this.rts.distance - 120);
    // Dust hangs over the empty city: a day haze that starts nearer than clean air would.
    fog.near = lerp(lerp(150, 185, daylight), 45, w.fog) + pull;
    fog.far = lerp(lerp(520, 620, daylight), 330, w.fog) + pull;
    this.buildings?.setNight(1 - daylight);
    this.decorBuildings?.setNight(1 - daylight);
    if (this.doorGlow) {
      const lit = Math.max(0, Math.min(1, (1 - daylight) * 1.2 - 0.1));
      (this.doorGlow.material as THREE.MeshBasicMaterial).opacity = lit * 0.55;
      this.doorGlow.visible = lit > 0.01;
    }
    const hq = sim.state.hq;
    if (hq >= 0) {
      const b = sim.city.buildings[hq];
      // At door height: over the roof it turns the roof into a white plate, which is
      // what the first cut of the night did.
      this.hqLight.position.set(b.entrance.x, 3.1 + this.ground(b.entrance.x, b.entrance.y), b.entrance.y);
      // A generator that is not quite healthy: the base flickers, the city does not.
      const flicker = 0.93 + 0.07 * Math.sin(sim.state.tick * 0.021) * Math.sin(sim.state.tick * 0.0037);
      // A warm entrance pool, below the level that washes out people and masonry in bloom.
      // Snow's bright ground needs less local fill to retain the same readable silhouettes.
      const peak = cityBiome(sim.city) === "snow" ? 16 : 32;
      this.hqLight.intensity = (1 - daylight) * peak * flicker;
      this.hqMarker.visible = true;
      // Flag on the roof, near the first corner of the outline.
      const corner = outlineOf(b)[0];
      const cx = b.rect.x + b.rect.w / 2;
      const cy = b.rect.y + b.rect.h / 2;
      const d = Math.hypot(cx - corner.x, cy - corner.y) || 1;
      const k = Math.min(1.5, d * 0.4) / d;
      this.hqMarker.position.set(corner.x + (cx - corner.x) * k, this.topOf(b) + 0.2, corner.y + (cy - corner.y) * k);
    } else {
      this.hqMarker.visible = false;
      this.hqLight.intensity = 0;
    }
  }

  private updateUnits(sim: Simulation, alpha: number): void {
    const cam = this.rts.camera;
    let su = 0;
    let sp = 0;
    let sr = 0;
    let zi = 0;
    let bars = 0;
    this.unitContact.begin();
    this.unitBatch?.begin(this.rts.distance);
    this.infectedBatch?.begin(this.rts.distance);
    const animationTime = (sim.state.tick + alpha) * TICK_SECONDS;
    this.aftermath.update(sim.state.entities, animationTime, sim.city.terrain);
    this.snowTracks.begin(animationTime, this.rts.distance, this.rts.target.x, this.rts.target.z);
    const selected = new Set(this.selection.units);
    const barQ = cam.quaternion;
    const addBar = (x: number, y: number, z: number, frac: number, color: number) => {
      if (bars >= MAX_UNITS + MAX_INFECTED) return;
      tmpM.compose(tmpV.set(x, y, z), barQ, tmpS.set(1.6, 1.6, 1));
      this.hpBg.setMatrixAt(bars, tmpM);
      tmpV.set(-0.8, 0, 0).applyQuaternion(barQ);
      tmpM.compose(tmpV.add(tmpS.set(x, y, z)), barQ, tmpS.set(Math.max(0.001, frac) * 1.6, 1.6, 1));
      this.hpFg.setMatrixAt(bars, tmpM);
      this.hpFg.setColorAt(bars, tmpC.setHex(color));
      bars++;
    };
    for (const e of sim.state.entities.values()) {
      const t = e.transform;
      if (!t) continue;
      const x = lerp(t.px, t.x, alpha);
      const z = lerp(t.py, t.y, alpha);
      if (!e.survivor && !e.infected) continue;
      let motion = this.motions.get(e.id);
      if (!motion) {
        motion = new CharacterMotion(e, x, z, animationTime);
        this.motions.set(e.id, motion);
      }
      // A taller body covers more ground a stride, so its stride is scaled with it.
      const strideScale = e.infected ? INFECTED[e.infected.kind].scale * motion.build!.height : 1;
      motion.update(e, x, z, animationTime, strideScale);
      if (e.survivor) {
        const s = e.survivor;
        if (s.inside >= 0 || su >= MAX_UNITS) continue;
        if (s.mounted < 0) {
          this.unitContact.place(x, this.ground(x, z), z, UNIT_SCALE, sim.city.terrain);
          this.snowTracks.track(e.id, x, z, motion.heading, motion.phase, UNIT_SCALE, false);
        }
        const y = (s.mounted >= 0 ? 3.4 : 0) + this.ground(x, z);
        tmpQ.setFromAxisAngle(UP, -motion.heading + Math.PI / 2);
        // Leaning into a turn, pivoting on the feet (the model faces +Z, so its roll is about Z).
        if (motion.bank !== 0) tmpQ.multiply(tmpQ2.setFromAxisAngle(FORWARD, motion.bank));
        tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(UNIT_SCALE, UNIT_SCALE, UNIT_SCALE));
        this.survivors.setMatrixAt(su, tmpM);
        this.heads.setMatrixAt(su, tmpM);
        const color = s.infected ? 0x9fbf6a : s.manual ? 0x3f7fe0 : 0x4a90b8;
        const tint = tmpC.setHex(selected.has(e.id) ? 0x67c4ff : color);
        // A small shift per person, so a crowd is a crowd: identical figures standing
        // shoulder to shoulder merge into one silhouette from the camera's height.
        if (!selected.has(e.id)) tint.offsetHSL((((e.id * 7) % 9) - 4) * 0.006, 0, (((e.id * 37) % 11) - 5) * 0.014);
        this.survivors.setColorAt(su, tint);
        this.unitBatch?.place(e, tmpM, motion, selected.has(e.id), false);
        this.aftermath.remember(e, tmpM, motion);
        const markerY = y + SURVIVOR_MARKER_HEIGHT;
        const size = survivorMarkerScale(
          cam.position.distanceTo(tmpV.set(x, markerY, z)),
          cam.fov,
          this.canvas.clientHeight,
          selected.has(e.id),
          s.infected,
        );
        tmpM.compose(tmpV.set(x, markerY, z), barQ, tmpS.setScalar(size));
        this.survivorMarkerBacks.setMatrixAt(su, tmpM);
        tmpM.compose(tmpV.set(x, markerY, z), barQ, tmpS.setScalar(size * 0.65));
        this.survivorMarkers.setMatrixAt(su, tmpM);
        this.survivorMarkers.setColorAt(su, tmpC.setHex(s.infected ? 0xf0c040 : selected.has(e.id) ? 0xffffff : 0x6fd0ff));
        su++;
        if (bagTotal(s.carry) > 0) {
          this.survivors.getMatrixAt(su - 1, tmpM);
          this.packs.setMatrixAt(sp++, tmpM);
        }
        if (selected.has(e.id)) {
          tmpM.compose(tmpV.set(x, y, z), tmpQ.identity(), tmpS.set(UNIT_SCALE, 1, UNIT_SCALE));
          this.rings.setMatrixAt(sr++, tmpM);
        }
        const h = e.health!;
        if (selected.has(e.id) || h.hp < h.max)
          addBar(x, y + 2.2 * UNIT_SCALE, z, h.hp / h.max, h.hp > 60 ? 0x5fd36b : h.hp > 30 ? 0xf0c040 : 0xe0503c);
      } else if (e.infected) {
        if (zi >= MAX_INFECTED) continue;
        const def = INFECTED[e.infected.kind];
        const build = motion.build!;
        // The body pivots on its feet: a lean forward, a list to one side, and a rock from
        // foot to foot that follows the stride (once a cycle, the left foot forward at 0).
        const rock = build.rock * motion.striding * Math.sin(Math.PI * 2 * motion.phase);
        tmpQ.setFromAxisAngle(UP, -motion.heading + Math.PI / 2);
        tmpQ.multiply(tmpQ2.setFromEuler(tmpE.set(build.lean, 0, build.list + rock + motion.bank, "XZY")));
        const width = e.infected.kind === "brute" ? 1.25 : e.infected.kind === "runner" ? 0.78 : 1;
        const scale = def.scale * build.height;
        this.unitContact.place(x, this.ground(x, z), z, scale * width, sim.city.terrain);
        this.snowTracks.track(e.id, x, z, motion.heading, motion.phase, scale * width, true);
        tmpM.compose(tmpV.set(x, this.ground(x, z), z), tmpQ, tmpS.set(scale * width, scale, scale * infectedDepth(e.infected.kind)));
        this.aftermath.remember(e, tmpM, motion);
        if (this.infectedBatch) {
          this.infectedBatch.place(e, tmpM, motion, false, this.overlay === "danger");
        } else {
          this.infected.setMatrixAt(zi, tmpM);
          this.infected.setColorAt(zi, tmpC.setHex(def.color));
        }
        zi++;
        const h = e.health!;
        if (h.hp < h.max) addBar(x, 2.1 * def.scale * UNIT_SCALE + this.ground(x, z), z, h.hp / h.max, 0xd04a3a);
      }
    }
    // Entities that died keep their phase forever otherwise.
    for (const id of this.motions.keys()) {
      if (!sim.state.entities.has(id)) this.motions.delete(id);
    }
    this.survivors.count = su;
    this.heads.count = su;
    // Living units fill the existing batches first; remains use only spare capacity.
    for (const body of this.aftermath.bodies) {
      const batch = body.entity.survivor ? this.unitBatch : this.infectedBatch;
      batch?.place(body.entity, body.matrix, body.motion, false, false, body.opacity);
    }
    this.unitBatch?.end();
    this.infectedBatch?.end();
    this.unitContact.end();
    this.snowTracks.end();
    this.packs.count = sp;
    this.rings.count = sr;
    this.survivorMarkers.count = su;
    this.survivorMarkerBacks.count = su;
    // The capsule only draws the frames before the model lands.
    this.infected.count = this.infectedParts.length > 0 ? 0 : zi;
    this.hpBg.count = bars;
    this.hpFg.count = bars;
    uploadInstances(this.survivors);
    uploadInstances(this.heads);
    uploadInstances(this.packs);
    uploadInstances(this.rings);
    uploadInstances(this.survivorMarkers);
    uploadInstances(this.survivorMarkerBacks);
    uploadInstances(this.infected);
    uploadInstances(this.hpBg);
    uploadInstances(this.hpFg);
  }

  /**
   * What the structure meshes were last built from. Walls stand still for minutes at a
   * time, and rebuilding every instance of every piece each frame — neighbour lookups,
   * matrices, and the upload of all of it — was the largest per-frame cost on a walled
   * settlement.
   */
  private structureState = NaN;

  /** A number that changes when anything `updateStructures` draws from changes. */
  private structureSignature(sim: Simulation): number {
    let h = (this.selection.structure | 0) ^ (this.structuresReady ? 0x5bd1e995 : 0) ^ Math.imul(sim.grid.version | 0, 0x9e3779b1);
    let n = 0;
    for (const e of sim.structures()) {
      const s = e.structure;
      const hp = e.health ? Math.round((e.health.hp / e.health.max) * 255) : 255;
      h = Math.imul(h ^ e.id, 0x01000193);
      h = Math.imul(h ^ (s.built ? 0x10000 | hp : Math.round(s.progress * 8)), 0x01000193);
      n++;
    }
    return (h >>> 0) + n * 4294967296;
  }

  private updateStructures(sim: Simulation): void {
    const signature = this.structureSignature(sim);
    if (signature === this.structureState) return;
    this.structureState = signature;
    let b = 0;
    this.blueprintIds.length = 0;
    this.structureIds.length = 0;
    const cell = sim.grid.cell;
    for (const model of this.structureModels.values()) model.ids.length = 0;
    for (const model of this.structureModels.values()) for (const part of model.parts) part.count = 0;

    // Walls and gates are axial pieces: their long side has to run along the line they
    // are part of, or a north-south wall is drawn as a row of slabs lying across the
    // line. The neighbours in the navigation grid decide; a corner (both axes) and a
    // lone piece default to the east-west orientation the model is authored in.
    const wallMeasure = (s: { cx: number; cy: number; line?: LineFrame }): { yaw: number; stretch: number } => {
      // A wall drawn at an angle carries that angle: its neighbours on the grid's
      // staircase would turn the pieces to 0°, 45° and 90° in turn.
      if (s.line) return s.line;
      const g = sim.grid;
      const at = (x: number, y: number) => {
        if (!g.inBounds(x, y)) return false;
        const kind = sim.state.entities.get(g.structureAt[g.index(x, y)])?.structure?.kind;
        return kind === "wall" || kind === "gate";
      };
      return wallFrame(
        at(s.cx, s.cy - 1),
        at(s.cx, s.cy + 1),
        at(s.cx + 1, s.cy),
        at(s.cx - 1, s.cy),
        at(s.cx + 1, s.cy - 1),
        at(s.cx + 1, s.cy + 1),
        at(s.cx - 1, s.cy + 1),
        at(s.cx - 1, s.cy - 1),
      );
    };
    // A junction needs both orientations: the slab only fills its own axis, so an L or T
    // cell left as one slab shows a shoulder-width notch where the other run stops.
    const isCorner = (s: { cx: number; cy: number; line?: LineFrame }): boolean => {
      if (s.line) return false;
      const g = sim.grid;
      const at = (x: number, y: number) => {
        if (!g.inBounds(x, y)) return false;
        const kind = sim.state.entities.get(g.structureAt[g.index(x, y)])?.structure?.kind;
        return kind === "wall" || kind === "gate";
      };
      const nz = at(s.cx, s.cy - 1) || at(s.cx, s.cy + 1);
      const nx = at(s.cx + 1, s.cy) || at(s.cx - 1, s.cy);
      return nz && nx;
    };

    const up = UP;
    let plinths = 0;
    for (const e of sim.structures()) {
      const s = e.structure;
      const def = STRUCTURES[s.kind];
      const size = def.size * cell;
      const cx = (s.cx + def.size / 2 + (s.line?.ox ?? 0)) * cell;
      const cz = (s.cy + def.size / 2 + (s.line?.oy ?? 0)) * cell;
      // On a slope a piece stands on the highest ground under it, so no end is buried, and
      // a plinth fills the gap down to the lowest. The plinth is the piece's own footprint,
      // turned with it: a square to the grid stood askew under a turned farm or tower, and
      // a wall drawn at an angle stood on a staircase of whole-cell squares (a playtest
      // report: the bases are out of place).
      const base = plinthFrame(
        s.kind,
        size,
        s.kind === "wall" || s.kind === "gate" ? (isCorner(s) ? null : wallMeasure(s)) : null,
        s.line?.yaw,
      );
      const seat = this.seatOnFrame(cx, cz, base);
      if (s.built && seat.top - seat.low > 0.15 && plinths < MAX_STRUCTURES) {
        tmpQ.setFromAxisAngle(up, base.yaw);
        tmpM.compose(tmpV.set(cx, seat.low - 0.3, cz), tmpQ, tmpS.set(base.length, seat.top - seat.low + 0.3, base.depth));
        this.plinths.setMatrixAt(plinths++, tmpM);
      }
      if (!s.built) {
        if (b >= MAX_STRUCTURES) continue;
        // A ghost is a promise, not a progress bar: at eight percent of the wall's height
        // a blueprint was a hairline on the grass, and a line of them read as nothing at
        // all — the ninth playtest report ("não consigo traçar uma linha reta").
        const frac = Math.max(0.35, s.progress / def.work);
        // The ghost wears the same footprint and the same orientation as the finished
        // piece: a wall under construction is a thin slab along its line, not a cube.
        const axial = s.kind === "wall" || s.kind === "gate";
        const frameB = axial ? wallMeasure(s) : { yaw: s.line?.yaw ?? 0, stretch: 1 };
        tmpQ2.setFromAxisAngle(up, frameB.yaw);
        tmpM.compose(
          tmpV.set(cx, seat.top, cz),
          tmpQ2,
          // A gate going into a wall is drawn around that wall, or it would hide inside it.
          s.replaces !== undefined
            ? tmpS.set(size * frameB.stretch + 0.1, STRUCTURES.wall.height + 0.25, 1.1)
            : tmpS.set(axial ? (size - 0.1) * frameB.stretch : size - 0.1, Math.max(0.2, def.height * frac), axial ? 0.5 : size - 0.1),
        );
        this.blueprints.setMatrixAt(b, tmpM);
        this.blueprints.setColorAt(b, tmpC.setHex(e.id === this.selection.structure ? 0xffd34d : 0x6fd0ff));
        this.blueprintIds[b++] = e.id;
        continue;
      }
      const corner = s.kind === "wall" && isCorner(s);
      const variation = ((s.cx * 73856093) ^ (s.cy * 19349663)) >>> 0;
      const model = this.structureModels.get(corner ? "wall_junction" : s.kind === "wall" && variation % 3 === 0 ? "wall_patch" : s.kind);
      if (!model) {
        // Fallback box, until the models land.
        if (this.structureIds.length >= MAX_STRUCTURES) continue;
        const n = this.structureIds.length;
        const inset = s.kind === "wall" || s.kind === "gate" ? 0 : 0.3;
        tmpM.compose(tmpV.set(cx, seat.top, cz), tmpQ.identity(), tmpS.set(size - inset, def.height, size - inset));
        this.structures.setMatrixAt(n, tmpM);
        this.structures.setColorAt(n, tmpC.setHex(def.color));
        this.structureIds[n] = e.id;
        continue;
      }
      const axial = s.kind === "wall" || s.kind === "gate";
      // A tower, farm or well turns as placed; it never stretches.
      const frame = axial ? wallMeasure(s) : { yaw: s.line?.yaw ?? 0, stretch: 1 };
      const yaw = frame.yaw;
      // A dedicated masonry pier joins runs without stretching timber or rubble.
      const placements = [{ yaw: yaw + (s.kind === "wall" && variation % 2 ? Math.PI : 0) }];
      const hpFrac = e.health ? e.health.hp / e.health.max : 1;
      tmpC.setScalar(0.88 + (variation % 13) / 100);
      if (hpFrac < 0.99) tmpC.multiplyScalar(0.8 + hpFrac * 0.2);
      if (e.id === this.selection.structure) tmpC.lerp(SELECTED_STRUCTURE, 0.4);
      for (const placement of placements) {
        if (model.ids.length >= MAX_STRUCTURES) break;
        const n = model.ids.length;
        tmpQ2.setFromAxisAngle(up, placement.yaw);
        // Junction geometry is authored at its final dimensions.
        tmpM.compose(tmpV.set(cx, seat.top, cz), tmpQ2, tmpS.set(corner ? 1 : frame.stretch, 1, 1));
        for (const part of model.parts) {
          part.setMatrixAt(n, tmpM);
          part.setColorAt(n, tmpC);
          part.geometry.getAttribute("structureDamage").setX(n, 1 - hpFrac);
          part.count = n + 1;
        }
        model.ids[n] = e.id;
      }
    }

    this.structures.count = this.structureIds.length;
    this.blueprints.count = b;
    for (const model of this.structureModels.values()) {
      for (const part of model.parts) uploadInstances(part, part.geometry.getAttribute("structureDamage") as THREE.BufferAttribute);
    }
    uploadInstances(this.structures);
    uploadInstances(this.blueprints);
    this.plinths.count = plinths;
    uploadInstances(this.plinths);
  }

  /** Highest and lowest ground under a piece's turned footprint: its corners, its middle and along its length. */
  private seatOnFrame(x: number, z: number, f: PlinthFrame): { top: number; low: number } {
    const terrain = this.sim?.city.terrain;
    if (!terrain) return { top: 0, low: 0 };
    let top = -Infinity;
    let low = Infinity;
    for (const [u, v] of footprintSamples(f)) {
      const h = heightAt(terrain, x + u, z + v);
      top = Math.max(top, h);
      low = Math.min(low, h);
    }
    return { top, low };
  }

  /** Highest and lowest ground under a square of half side `half` around a point. */
  private seatOn(x: number, z: number, half: number): { top: number; low: number } {
    const terrain = this.sim?.city.terrain;
    if (!terrain) return { top: 0, low: 0 };
    let top = -Infinity;
    let low = Infinity;
    for (const [dx, dz] of [
      [0, 0],
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ]) {
      const h = heightAt(terrain, x + dx, z + dz);
      top = Math.max(top, h);
      low = Math.min(low, h);
    }
    return { top, low };
  }

  private updateSelection(sim: Simulation): void {
    const i = this.selection.building;
    if (i >= 0) {
      if (i !== this.selectionOutlineOf) {
        // Outline the building's own shape: bottom and top rings plus uprights at the
        // corners. Uprights on every vertex read as a forest of lines on a curved footprint.
        const b = sim.city.buildings[i];
        this.selectionBox.geometry.dispose();
        this.selectionBox.geometry = selectionGeometry(outlineOf(b), this.topOf(b) - this.baseOf(b));
        this.selectionBox.position.y = this.baseOf(b);
        this.selectionOutlineOf = i;
      }
      this.selectionBox.visible = true;
    } else this.selectionBox.visible = false;
  }

  private updatePreview(sim: Simulation): void {
    const p = this.buildPreview;
    if (!p) {
      this.preview.count = 0;
      return;
    }
    const def = STRUCTURES[p.kind];
    const cell = sim.grid.cell;
    let n = 0;
    const first = p.cells[0];
    const last = p.cells[p.cells.length - 1];
    const axial = p.kind === "wall" || p.kind === "gate";
    // A wall or gate previews as the slab it will be, turned the way it will stand: a
    // cube gave no hint of the angle, and from above it read as a hexagon.
    const axisYaw = p.cells.length > 1 ? (first[1] === last[1] ? 0 : Math.PI / 2) : (p.yaw ?? 0);
    p.cells.forEach(([cx, cy], i) => {
      if (n >= 400) return;
      const line = !axial ? null : p.cells.length > 1 ? lineFrame(first, last, [cx, cy]) : (p.frame ?? null);
      const yaw = line ? line.yaw : axisYaw;
      const length = def.size * cell * (line?.stretch ?? 1);
      tmpQ.identity();
      if (axial) tmpQ.setFromAxisAngle(UP, yaw);
      else if (p.yaw) tmpQ.setFromAxisAngle(UP, p.yaw);
      const px = (cx + def.size / 2 + (line?.ox ?? 0)) * cell;
      const pz = (cy + def.size / 2 + (line?.oy ?? 0)) * cell;
      tmpM.compose(
        tmpV.set(px, this.seatOn(px, pz, (def.size * cell) / 2).top, pz),
        tmpQ,
        axial
          ? tmpS.set(length - 0.05, Math.max(0.4, def.height), 0.5)
          : tmpS.set(def.size * cell - 0.1, Math.max(0.4, def.height), def.size * cell - 0.1),
      );
      this.preview.setMatrixAt(n, tmpM);
      this.preview.setColorAt(n, tmpC.setHex(p.valid[i] ? 0x7dff9a : 0xff5040));
      n++;
    });
    this.preview.count = n;
    uploadInstances(this.preview);
  }

  /** Moves the animals, feeding them the shots and noises since the last frame. */
  private updateFauna(sim: Simulation, dt: number): void {
    const noises: { x: number; z: number }[] = [];
    for (const fx of sim.fx) {
      if (fx.seq <= this.faunaFxSeq) continue;
      if (fx.type === "shot" || fx.type === "noise" || fx.type === "collapse") noises.push({ x: fx.x, z: fx.y });
    }
    this.faunaFxSeq = sim.fxSeq;
    const near = (hash: Simulation["infectedHash"], x: number, z: number, r: number) => {
      let hit = false;
      hash.query(x, z, r, (id) => {
        if (hit) return;
        const t = sim.state.entities.get(id)?.transform;
        if (t && (t.x - x) ** 2 + (t.y - z) ** 2 < r * r) hit = true;
      });
      return hit;
    };
    this.fauna!.update(dt, {
      infectedNear: (x, z, r) => near(sim.infectedHash, x, z, r),
      survivorNear: (x, z, r) => near(sim.survivorHash, x, z, r),
      noises,
      walkable: (x, z) => sim.grid.passable(x, z, "survivor"),
      path: (x0, z0, x1, z1) => sim.grid.findPath(x0, z0, x1, z1, "survivor", 4000)?.points.map((p) => ({ x: p.x, z: p.y })) ?? null,
      daylight: this.daylight,
    });
  }

  /** What the animals did that can be heard since the last call, for the audio director. */
  drainFaunaSounds(): FaunaEvent[] {
    return this.fauna?.drain() ?? [];
  }

  /** How many flocks sit near a point, and the weather, for the soundscape. */
  soundscape(x: number, z: number): { flocks: number; daylight: number; rain: number; cloud: number } {
    return {
      flocks: this.fauna?.near(x, z).flocks ?? 0,
      daylight: this.daylight,
      rain: this.weatherNow.rain,
      cloud: this.weatherNow.cloud,
    };
  }

  private updateFx(sim: Simulation, dt: number): void {
    const pos = this.tracers.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = this.tracers.geometry.getAttribute("color") as THREE.BufferAttribute;
    const fresh: FxEvent[] = [];
    for (const fx of sim.fx) {
      if (fx.seq <= this.lastFxSeq) continue;
      fresh.push(fx);
      if (fx.type !== "shot") continue;
      const i = this.tracerNext;
      this.tracerNext = (this.tracerNext + 1) % MAX_TRACERS;
      pos.setXYZ(i * 2, fx.x, 1.3 + this.ground(fx.x, fx.y), fx.y);
      pos.setXYZ(i * 2 + 1, fx.tx, 1.0 + this.ground(fx.tx, fx.ty), fx.ty);
      this.tracerAge[i] = 0.12;
    }
    this.vfx.emit(fresh);
    this.lastFxSeq = sim.fxSeq;
    for (let i = 0; i < MAX_TRACERS; i++) {
      this.tracerAge[i] = Math.max(0, this.tracerAge[i] - dt);
      const k = this.tracerAge[i] / 0.12;
      col.setXYZ(i * 2, 1 * k, 0.85 * k, 0.4 * k);
      col.setXYZ(i * 2 + 1, 0.6 * k, 0.3 * k, 0.1 * k);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    disposePropScene(this.propScene);
    this.propScene = null;
    this.unitContact.dispose();
    this.snowTracks.dispose();
    this.rainImpacts.dispose();
    this.vegetation?.dispose();
    this.grass?.dispose();
    this.reclamationTex?.dispose();
    this.unitBatch?.dispose();
    this.infectedBatch?.dispose();
    this.motions.clear();
    this.aftermath.clear();
    this.portraits.clear();
    this.postFx?.dispose();
    this.skyDome.dispose();
    this.rain?.dispose();
    this.snowfall?.dispose();
    this.skyEnv?.dispose();
    this.survivorMarkers.geometry.dispose();
    (this.survivorMarkers.material as THREE.Material).dispose();
    (this.survivorMarkerBacks.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}

/**
 * A prefiltered sky for image-based light: pale at the horizon, blue overhead
 * and a warm dark ground. It is neutral on purpose, because its intensity
 * follows the hour and the sun carries the colour of the moment. Without an
 * environment every metal in the scene reflected black.
 */
function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const sky = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader:
        "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 vDir;
        void main() {
          float h = normalize(vDir).y;
          vec3 zenith = vec3(0.5, 0.6, 0.78);
          vec3 horizon = vec3(0.86, 0.9, 0.95);
          vec3 ground = vec3(0.2, 0.17, 0.14);
          vec3 c = h > 0.0 ? mix(horizon, zenith, pow(h, 0.55)) : mix(horizon * 0.55, ground, pow(-h, 0.35));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(sky, 0.04).texture;
  pmrem.dispose();
  dome.geometry.dispose();
  (dome.material as THREE.Material).dispose();
  return env;
}

/** The driver's name from a throwaway context, before the real one picks its antialiasing. */
function probeRendererName(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return "";
    const name = rendererName(gl);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "";
  }
}
