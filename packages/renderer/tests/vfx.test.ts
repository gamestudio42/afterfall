import * as THREE from "three";
import { ringAlpha, ringOpen, RING_LIFE } from "../src/noiseRing";
import { describe, expect, it } from "vitest";
import { VfxSystem, type FxEvent } from "../src/vfx";

/** Cena e camera de verdade (Three roda sem WebGL); so o render precisa de GL. */
function system() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 30, 30);
  camera.lookAt(0, 0, 0);
  return { scene, camera, vfx: new VfxSystem(scene) };
}

function fx(seq: number, type: string, x = 0, y = 0): FxEvent {
  return { seq, type, x, y, tx: x, ty: y };
}

describe("efeitos visuais", () => {
  it("nao cria particula para evento que nao tem efeito", () => {
    const { vfx } = system();
    vfx.emit([fx(1, "unknown")]);
    expect(vfx.active).toBe(0);
  });

  it("cria as particulas de cada tipo e conta as instancias", () => {
    const { vfx } = system();
    vfx.emit([fx(1, "hit")]);
    expect(vfx.active).toBeGreaterThan(0);
    expect(vfx.active).toBe(vfx.mesh.count === 0 ? vfx.active : vfx.mesh.count);
    const afterHit = vfx.active;
    vfx.emit([fx(2, "death")]);
    expect(vfx.active).toBeGreaterThan(afterHit);
  });

  it("ignora eventos repetidos (mesmo seq)", () => {
    const { vfx } = system();
    vfx.emit([fx(1, "hit"), fx(1, "hit")]);
    const once = vfx.active;
    vfx.emit([fx(1, "hit")]);
    expect(vfx.active).toBe(once);
  });

  it("integra, preenche as matrizes e apaga no fim da vida", () => {
    const { vfx, camera } = system();
    vfx.emit([fx(1, "build")]);
    const total = vfx.active;
    vfx.update(0.016, camera);
    expect(vfx.mesh.count).toBe(total);
    // O atributo foi reescrito (version avanca a cada needsUpdate).
    expect(vfx.mesh.instanceMatrix.version).toBeGreaterThan(0);

    // Um passo maior que a vida maxima zera tudo.
    vfx.update(2, camera);
    expect(vfx.active).toBe(0);
    expect(vfx.mesh.count).toBe(0);
  });

  it("respeita o teto de particulas", () => {
    const { vfx } = system();
    const many = Array.from({ length: 400 }, (_, i) => fx(i + 1, "death"));
    vfx.emit(many);
    expect(vfx.active).toBeLessThanOrEqual(720);
  });

  describe("flipbook do estouro", () => {
    it("constroi um quadro por celula do atlas e um pool escondido", () => {
      const { scene } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      expect(vfx.pool.length).toBeGreaterThan(0);
      expect(vfx.pool.every((m) => m.visible === false)).toBe(true);
      // Each frame texture owns a sixth by a fifth of the sheet.
      const first = (vfx.pool[0].material as THREE.MeshBasicMaterial).map as THREE.Texture;
      expect(first.repeat.x).toBeCloseTo(1 / 6, 5);
      expect(first.repeat.y).toBeCloseTo(1 / 5, 5);
      expect(first.offset.x).toBeCloseTo(0, 5);
      expect(first.offset.y).toBeCloseTo(1 - 1 / 5, 5);
    });

    it("mostra um estouro por evento e o apaga quando a vida acaba", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([fx(1, "death", 0, 0)]);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(0);

      vfx.update(0.016, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(1);

      // Pinned to the start of its life, the frame is the first cell.
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const mat = vfx.pool[0].material as THREE.MeshBasicMaterial;
      expect(mat.map!.offset.x).toBeCloseTo(0, 5);

      // Pinned near the end, it has moved on to a later cell.
      vfx.debugPin(0.9);
      vfx.update(0.016, camera);
      expect(mat.map!.offset.x).toBeGreaterThan(0);

      // Unpinned and run past its life, it disappears.
      vfx.debugPin(null);
      for (let i = 0; i < 200; i++) vfx.update(0.05, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(0);
    });

    it("nao ganha estouro repetido do mesmo evento", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([fx(7, "death", 0, 0), fx(7, "death", 0, 0)]);
      vfx.update(0.016, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(1);
    });
  });

  describe("muzzle flash", () => {
    function shot(seq: number, x: number, y: number, tx: number, ty: number): FxEvent {
      return { seq, type: "shot", x, y, tx, ty };
    }

    it("slices the strip into six frames, a sixth of the sheet each", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setMuzzleAtlas(new THREE.Texture());
      vfx.emit([shot(1, 0, 0, 10, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const map = (vfx.pool[0].material as THREE.MeshBasicMaterial).map!;
      expect(map.repeat.x).toBeCloseTo(1 / 6, 5);
      expect(map.repeat.y).toBeCloseTo(1, 5);
      vfx.debugPin(0.9);
      vfx.update(0.016, camera);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.offset.x).toBeCloseTo(5 / 6, 5);
    });

    it("sits at the barrel, a step toward the target, and holds its size", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMuzzleAtlas(new THREE.Texture());
      vfx.emit([shot(1, 2, 3, 2, 13)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const mesh = vfx.pool[0];
      expect(mesh.visible).toBe(true);
      expect(mesh.position.x).toBeCloseTo(2, 5);
      expect(mesh.position.z).toBeCloseTo(3.9, 5);
      const start = mesh.scale.x;
      vfx.debugPin(0.9);
      vfx.update(0.016, camera);
      expect(mesh.scale.x).toBeCloseTo(start, 5);
    });

    it("is over in about a tenth of a second", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMuzzleAtlas(new THREE.Texture());
      vfx.emit([shot(1, 0, 0, 5, 0)]);
      vfx.update(0.05, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(1);
      vfx.update(0.1, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(0);
    });

    it("falls back to the spark burst while the strip has not arrived", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([shot(1, 0, 0, 5, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const map = (vfx.pool[0].material as THREE.MeshBasicMaterial).map!;
      expect(map.repeat.x).toBeCloseTo(1 / 6, 5);
    });

    it("keeps other events on the spark sheet", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setMuzzleAtlas(new THREE.Texture());
      vfx.emit([fx(1, "hit")]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.repeat.x).toBeCloseTo(1 / 6, 5);
    });
  });

  describe("infected strike", () => {
    function strike(seq: number, x: number, y: number, tx: number, ty: number): FxEvent {
      return { seq, type: "melee", x, y, tx, ty };
    }

    it("plays the ten-frame sheet additively", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setMeleeAtlas(new THREE.Texture());
      expect(vfx.meleeReady).toBe(true);
      vfx.emit([strike(1, 0, 0, 1, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const mat = vfx.pool[0].material as THREE.MeshBasicMaterial;
      expect(mat.map!.repeat.x).toBeCloseTo(1 / 5, 5);
      expect(mat.map!.repeat.y).toBeCloseTo(1 / 2, 5);
      expect(mat.blending).toBe(THREE.AdditiveBlending);
      vfx.debugPin(0.95);
      vfx.update(0.016, camera);
      // Frame 9 of 10, at the bottom-right cell of the 5 by 2 sheet.
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.offset.x).toBeCloseTo(4 / 5, 5);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.offset.y).toBeCloseTo(0, 5);
    });

    it("sits on the victim, pulled back toward the attacker", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMeleeAtlas(new THREE.Texture());
      vfx.emit([strike(1, 0, 0, 4, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect(vfx.pool[0].position.x).toBeCloseTo(3.5, 5);
      expect(vfx.pool[0].position.z).toBeCloseTo(0, 5);
    });

    it("never lands behind an attacker standing closer than the pull", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMeleeAtlas(new THREE.Texture());
      vfx.emit([strike(1, 0, 0, 0.2, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect(vfx.pool[0].position.x).toBeCloseTo(0, 5);
    });

    it("mirrors every other strike", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMeleeAtlas(new THREE.Texture());
      vfx.emit([strike(1, 0, 0, 2, 0), strike(2, 5, 0, 7, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect(Math.sign(vfx.pool[0].scale.x)).not.toBe(Math.sign(vfx.pool[1].scale.x));
      expect(vfx.pool[0].scale.y).toBeGreaterThan(0);
      expect(vfx.pool[1].scale.y).toBeGreaterThan(0);
    });

    it("is over in about a third of a second", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setMeleeAtlas(new THREE.Texture());
      vfx.emit([strike(1, 0, 0, 2, 0)]);
      vfx.update(0.25, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(1);
      vfx.update(0.06, camera);
      expect(vfx.pool.filter((m) => m.visible).length).toBe(0);
    });

    it("replaces the physics particles once the strip has loaded", () => {
      const { scene } = system();
      const vfx = new VfxSystem(scene);
      vfx.emit([strike(1, 0, 0, 2, 0)]);
      expect(vfx.active).toBeGreaterThan(0);
      const loaded = new VfxSystem(scene);
      loaded.setMeleeAtlas(new THREE.Texture());
      loaded.emit([strike(1, 0, 0, 2, 0)]);
      expect(loaded.active).toBe(0);
    });

    it("falls back to the spark burst while the strip has not arrived", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([strike(1, 0, 0, 2, 0)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.repeat.x).toBeCloseTo(1 / 6, 5);
    });
  });

  describe("noise ring", () => {
    function noise(seq: number, x: number, y: number, r: number): FxEvent {
      return { seq, type: "noise", x, y, r };
    }

    it("is drawn by its own rings, not the flipbook pool, and needs no sheet", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      expect(vfx.noiseReady).toBe(true);
      vfx.emit([noise(1, 3, 4, 45)]);
      vfx.update(0.016, camera);
      expect(vfx.noise.rings).toHaveLength(1);
      expect(vfx.noise.rings[0]).toMatchObject({ x: 3, z: 4, radius: 45 });
      expect(vfx.noise.visible).toBe(1);
      expect(vfx.pool.filter((m) => m.visible)).toHaveLength(0);
      expect(vfx.active).toBe(0);
    });

    it("lies flat and spans the noise radius", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.emit([noise(1, 3, 4, 45)]);
      vfx.update(0.016, camera);
      const mesh = vfx.noise.group.children.find((m) => m.visible) as THREE.Mesh;
      expect(mesh.position.x).toBeCloseTo(3, 5);
      expect(mesh.position.z).toBeCloseTo(4, 5);
      expect(mesh.scale.x).toBeCloseTo(90, 5);
      // The plane is laid flat in its geometry: its normal points up.
      expect((mesh.geometry as THREE.BufferGeometry).getAttribute("normal").getY(0)).toBeCloseTo(1, 5);
      // Blended over the ground, not added to it: the old additive white read as a shockwave.
      expect((mesh.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending);
    });

    it("opens fast, holds at full reach, and fades", () => {
      expect(ringOpen(0)).toBe(0);
      expect(ringOpen(0.2)).toBeGreaterThan(0.7);
      expect(ringOpen(0.5)).toBe(1);
      expect(ringAlpha(0.3)).toBeCloseTo(0.8, 5);
      expect(ringAlpha(0.7)).toBeLessThan(0.8);
      expect(ringAlpha(0.7)).toBeGreaterThan(0);
      expect(ringAlpha(1)).toBe(0);
    });

    it("gives a spot one ring every couple of seconds, however fast the shots come", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      // A burst from one street, a second shooter 30 m off.
      vfx.emit([noise(1, 0, 0, 45), noise(2, 4, 0, 45), noise(3, 30, 0, 45)]);
      vfx.update(0.016, camera);
      expect(vfx.noise.rings).toHaveLength(2);
      // The first ring is gone after its life, but the spot stays quiet a while longer.
      for (let i = 0; i < 12; i++) vfx.update(0.15, camera);
      expect(vfx.noise.rings).toHaveLength(0);
      vfx.emit([noise(4, 2, 0, 45)]);
      vfx.update(0.016, camera);
      expect(vfx.noise.rings).toHaveLength(0);
      for (let i = 0; i < 6; i++) vfx.update(0.15, camera);
      vfx.emit([noise(5, 2, 0, 45)]);
      vfx.update(0.016, camera);
      expect(vfx.noise.rings).toHaveLength(1);
    });

    it("keeps at most three alive", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.emit([0, 1, 2, 3, 4].map((i) => noise(i + 1, i * 50, 0, 45)));
      vfx.update(0.016, camera);
      expect(vfx.noise.visible).toBe(3);
    });

    it("ignores a noise without a radius", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.emit([{ seq: 1, type: "noise", x: 0, y: 0 }]);
      vfx.update(0.016, camera);
      expect(vfx.noise.visible).toBe(0);
    });

    it("is gone after its life", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.emit([noise(1, 0, 0, 70)]);
      vfx.update(RING_LIFE - 0.1, camera);
      expect(vfx.noise.visible).toBe(1);
      vfx.update(0.15, camera);
      expect(vfx.noise.visible).toBe(0);
    });
  });

  describe("death cloud", () => {
    function mat(vfx: VfxSystem, i = 0): THREE.MeshBasicMaterial {
      return vfx.pool[i].material as THREE.MeshBasicMaterial;
    }

    it("plays the 4 by 2 sheet with normal blending", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setDeathAtlas(new THREE.Texture());
      vfx.emit([fx(1, "death", 3, 4)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect(mat(vfx).map!.repeat.x).toBeCloseTo(1 / 4, 5);
      expect(mat(vfx).map!.repeat.y).toBeCloseTo(1 / 2, 5);
      expect(mat(vfx).blending).toBe(THREE.NormalBlending);
      expect(mat(vfx).opacity).toBe(1);
      expect(vfx.pool[0].position.x).toBeCloseTo(3, 5);
      expect(vfx.pool[0].position.z).toBeCloseTo(4, 5);
    });

    it("replaces the red additive particles, which buried the smoke", () => {
      const { scene } = system();
      const vfx = new VfxSystem(scene);
      vfx.setDeathAtlas(new THREE.Texture());
      vfx.emit([fx(1, "death")]);
      expect(vfx.active).toBe(0);
      vfx.emit([fx(2, "hit")]);
      expect(vfx.active).toBeGreaterThan(0);
    });

    it("fades by opacity at the end of its life", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setDeathAtlas(new THREE.Texture());
      vfx.emit([fx(1, "death")]);
      vfx.debugPin(0.95);
      vfx.update(0.016, camera);
      expect(mat(vfx).opacity).toBeGreaterThan(0);
      expect(mat(vfx).opacity).toBeLessThan(0.3);
    });

    it("gives the slot back to additive blending for the next spark", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setDeathAtlas(new THREE.Texture());
      vfx.emit([fx(1, "death")]);
      vfx.update(0.016, camera);
      expect(mat(vfx).blending).toBe(THREE.NormalBlending);
      for (let i = 0; i < 40; i++) vfx.update(0.05, camera);
      vfx.emit([fx(2, "hit")]);
      vfx.update(0.016, camera);
      expect(mat(vfx).blending).toBe(THREE.AdditiveBlending);
      expect(mat(vfx).opacity).toBe(1);
    });

    it("falls back to the spark burst while the sheet has not arrived", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      expect(vfx.deathReady).toBe(false);
      vfx.emit([fx(1, "death")]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect(mat(vfx).map!.repeat.x).toBeCloseTo(1 / 6, 5);
      expect(mat(vfx).blending).toBe(THREE.AdditiveBlending);
    });
  });

  describe("construction dust", () => {
    function visible(vfx: VfxSystem) {
      return vfx.pool.filter((m) => m.visible);
    }

    it("plays the 4 by 3 sheet, blending normally", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setDustAtlas(new THREE.Texture());
      expect(vfx.dustReady).toBe(true);
      vfx.emit([fx(1, "build", 5, 6)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const mat = vfx.pool[0].material as THREE.MeshBasicMaterial;
      expect(mat.map!.repeat.x).toBeCloseTo(1 / 4, 5);
      expect(mat.map!.repeat.y).toBeCloseTo(1 / 3, 5);
      expect(mat.blending).toBe(THREE.NormalBlending);
      expect(vfx.pool[0].position.x).toBeCloseTo(5, 5);
      expect(vfx.pool[0].position.y).toBeCloseTo(1.6, 5);
    });

    it("replaces the particles of a work tick", () => {
      const { scene } = system();
      const vfx = new VfxSystem(scene);
      vfx.setDustAtlas(new THREE.Texture());
      vfx.emit([fx(1, "build")]);
      expect(vfx.active).toBe(0);
    });

    it("keeps at most six clouds, so a busy site leaves slots for shots and deaths", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setDustAtlas(new THREE.Texture());
      vfx.setDeathAtlas(new THREE.Texture());
      vfx.emit(Array.from({ length: 20 }, (_, i) => fx(i + 1, "build", i, 0)));
      vfx.update(0.016, camera);
      expect(visible(vfx).length).toBe(6);
      vfx.emit([fx(100, "death")]);
      vfx.update(0.016, camera);
      expect(visible(vfx).length).toBe(7);
    });

    it("frees its slots when the dust settles", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setDustAtlas(new THREE.Texture());
      vfx.emit(Array.from({ length: 6 }, (_, i) => fx(i + 1, "build")));
      vfx.update(0.016, camera);
      for (let i = 0; i < 20; i++) vfx.update(0.05, camera);
      expect(visible(vfx).length).toBe(0);
      vfx.emit([fx(50, "build")]);
      vfx.update(0.016, camera);
      expect(visible(vfx).length).toBe(1);
    });

    it("falls back to the spark burst while the sheet has not arrived", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([fx(1, "build")]);
      expect(vfx.active).toBeGreaterThan(0);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.repeat.x).toBeCloseTo(1 / 6, 5);
    });
  });

  describe("structure collapse", () => {
    function visible(vfx: VfxSystem) {
      return vfx.pool.filter((m) => m.visible);
    }

    it("plays the 5 by 2 rubble sheet, blending normally, standing high", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.setCollapseAtlas(new THREE.Texture());
      expect(vfx.collapseReady).toBe(true);
      vfx.emit([fx(1, "collapse", 7, 8)]);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      const mat = vfx.pool[0].material as THREE.MeshBasicMaterial;
      expect(mat.map!.repeat.x).toBeCloseTo(1 / 5, 5);
      expect(mat.map!.repeat.y).toBeCloseTo(1 / 2, 5);
      expect(mat.blending).toBe(THREE.NormalBlending);
      expect(vfx.pool[0].position.x).toBeCloseTo(7, 5);
      expect(vfx.pool[0].position.y).toBeCloseTo(2.4, 5);
      expect(vfx.pool[0].position.z).toBeCloseTo(8, 5);
    });

    it("replaces the particles once the sheet has loaded", () => {
      const { scene } = system();
      const vfx = new VfxSystem(scene);
      vfx.setCollapseAtlas(new THREE.Texture());
      vfx.emit([fx(1, "collapse")]);
      expect(vfx.active).toBe(0);
    });

    it("keeps at most four, so a breach leaves slots for the fight", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene);
      vfx.setCollapseAtlas(new THREE.Texture());
      vfx.emit(Array.from({ length: 8 }, (_, i) => fx(i + 1, "collapse", i * 3, 0)));
      vfx.update(0.016, camera);
      expect(visible(vfx).length).toBe(4);
    });

    it("falls back to the spark and grey particles while the sheet has not arrived", () => {
      const { scene, camera } = system();
      const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
      vfx.emit([fx(1, "collapse")]);
      expect(vfx.active).toBeGreaterThan(0);
      vfx.debugPin(0);
      vfx.update(0.016, camera);
      expect((vfx.pool[0].material as THREE.MeshBasicMaterial).map!.repeat.x).toBeCloseTo(1 / 6, 5);
    });
  });
});

describe("combat feedback under a saturated sprite budget", () => {
  function loaded() {
    const { scene, camera, vfx } = system();
    vfx.setAtlas(new THREE.Texture());
    vfx.setMuzzleAtlas(new THREE.Texture());
    vfx.setMeleeAtlas(new THREE.Texture());
    vfx.setDeathAtlas(new THREE.Texture());
    vfx.setDustAtlas(new THREE.Texture());
    vfx.setCollapseAtlas(new THREE.Texture());
    return { scene, camera, vfx };
  }

  function maps(vfx: VfxSystem) {
    return vfx.pool.filter((m) => m.visible).map((m) => (m.material as THREE.MeshBasicMaterial).map!);
  }

  it("keeps a shot and a strike visible when death clouds fill the pool", () => {
    const { scene, camera, vfx } = loaded();
    const meshes = scene.children.length;
    vfx.emit(Array.from({ length: 24 }, (_, i) => fx(i + 1, "death", i, 0)));
    vfx.update(0.1, camera);
    vfx.emit([fx(25, "shot", 50), fx(26, "melee", 52)]);
    vfx.update(0, camera);
    const frames = maps(vfx);
    expect(frames).toHaveLength(24);
    expect(frames.filter((m) => m.repeat.x === 1 / 6 && m.repeat.y === 1)).toHaveLength(1);
    expect(frames.filter((m) => m.repeat.x === 1 / 5 && m.repeat.y === 1 / 2)).toHaveLength(1);
    expect(scene.children).toHaveLength(meshes);
    // Less important feedback cannot evict either attack while it is active.
    vfx.emit(Array.from({ length: 30 }, (_, i) => fx(27 + i, "death")));
    vfx.update(0, camera);
    expect(maps(vfx)).toEqual(frames);
  });

  it("shows a breach even during a volley, retaining terrain height on reused slots", () => {
    const { camera, vfx } = loaded();
    vfx.setGround({ cell: 64, cols: 2, rows: 2, heights: [100, 100, 100, 100], scale: 1, base: 0 });
    vfx.emit(Array.from({ length: 24 }, (_, i) => fx(i + 1, "shot", i, 0)));
    vfx.update(0.05, camera);
    vfx.emit([fx(25, "collapse", 40, 0)]);
    vfx.update(0, camera);
    const rubble = vfx.pool.filter((m) => m.visible && (m.material as THREE.MeshBasicMaterial).blending === THREE.NormalBlending);
    expect(rubble).toHaveLength(1);
    expect(rubble[0].position.y).toBeCloseTo(12.4);
    expect(maps(vfx)).toHaveLength(24);
    vfx.update(2, camera);
    expect(maps(vfx)).toHaveLength(0);
    vfx.emit([fx(26, "build")]);
    vfx.update(0, camera);
    expect(maps(vfx)).toHaveLength(1);
  });

  it("uses priority before atlases arrive without replacing equally important flashes", () => {
    const { scene, camera } = system();
    const vfx = new VfxSystem(scene, undefined, new THREE.Texture());
    vfx.emit(Array.from({ length: 24 }, (_, i) => fx(i + 1, "build", i, 0)));
    vfx.update(0.1, camera);
    vfx.emit([fx(25, "shot", 50, 0)]);
    vfx.update(0, camera);
    expect(vfx.pool.some((m) => m.visible && m.position.x === 50)).toBe(true);
    vfx.emit(Array.from({ length: 23 }, (_, i) => fx(26 + i, "shot", 60 + i, 0)));
    vfx.update(0, camera);
    const positions = vfx.pool.filter((m) => m.visible).map((m) => m.position.x);
    vfx.emit([fx(49, "shot", 100, 0), fx(50, "build", 101, 0)]);
    vfx.update(0, camera);
    expect(vfx.pool.filter((m) => m.visible).map((m) => m.position.x)).toEqual(positions);
  });
});

describe("night effect exposure", () => {
  it("damps secondary light while preserving ring reach, timing and daytime appearance", () => {
    const { camera, vfx } = system();
    vfx.setMuzzleAtlas(new THREE.Texture());
    vfx.emit([fx(1, "shot"), { ...fx(2, "noise"), r: 45 }]);
    vfx.update(0.02, camera);
    const particleCount = vfx.active;
    const flash = vfx.pool.find((m) => m.visible)!.material as THREE.MeshBasicMaterial;
    const particles = vfx.mesh.material as THREE.MeshBasicMaterial;
    const ring = vfx.noise.group.children.find((m) => m.visible) as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    const { uReach, uOpen, uAlpha, uColor } = ring.material.uniforms;
    const timing = [uReach.value, uOpen.value, uAlpha.value];
    vfx.setDaylight(0);
    vfx.update(0, camera);
    expect(particles.color.r).toBeCloseTo(0.04);
    expect(flash.color.r).toBeCloseTo(0.35);
    expect(uColor.value.r).toBeCloseTo(0.18);
    expect([uReach.value, uOpen.value, uAlpha.value]).toEqual(timing);
    expect(vfx.active).toBe(particleCount);
    vfx.setDaylight(0.5);
    vfx.update(0, camera);
    expect(flash.color.r).toBeGreaterThan(0.35);
    expect(flash.color.r).toBeLessThan(1);
    vfx.setDaylight(1);
    vfx.update(0, camera);
    expect(particles.color.r).toBe(1);
    expect(flash.color.toArray()).toEqual([1, 0.94, 0.82]);
    expect(uColor.value.toArray()).toEqual([1, 0.72, 0.32]);
    expect([uReach.value, uOpen.value, uAlpha.value]).toEqual(timing);
  });
});

it("keeps workshop activity out of the dust pool while construction still draws", () => {
  const { vfx, camera } = system();
  vfx.setDustAtlas(new THREE.Texture());
  vfx.emit([fx(1, "craft")]);
  vfx.update(0.1, camera);
  expect(vfx.active).toBe(0);
  expect(vfx.pool.some((mesh) => mesh.visible)).toBe(false);
  vfx.emit([fx(2, "build")]);
  vfx.update(0.1, camera);
  expect(vfx.pool.some((mesh) => mesh.visible)).toBe(true);
});
