import { afterEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildPropContacts, disposePropScene, loadProps, orient, type PropPlacement, type PropScene } from "../src/props";

afterEach(() => vi.restoreAllMocks());
const placement: PropPlacement = { x: 20, z: 30, rot: Math.PI / 3, scale: 1.2, y: 4, up: [-0.1, 1, 0.2] };

it("matches a tilted, rotated model's support plane and keeps its soft footprint local", () => {
  const mesh = buildPropContacts(new Map([["car", [placement]]]))!;
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  const expectedNormal = new THREE.Vector3(...placement.up!).normalize();
  expect(new THREE.Vector3(0, 1, 0).transformDirection(matrix).distanceTo(expectedNormal)).toBeLessThan(1e-6);
  const centre = new THREE.Vector3(placement.x, placement.y! + 0.085, placement.z);
  expect(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(centre)).toBeLessThan(1e-6);
  const rotation = orient(placement, new THREE.Quaternion());
  for (const [x, z] of [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ]) {
    const offset = new THREE.Vector3(x, 0, z).applyMatrix4(matrix).sub(centre);
    expect(offset.dot(expectedNormal)).toBeCloseTo(0, 5);
    const local = offset.applyQuaternion(rotation.clone().invert());
    expect(Math.abs(local.x)).toBeCloseTo(1.25 * placement.scale);
    expect(Math.abs(local.z)).toBeCloseTo(2.43 * placement.scale);
  }
  expect(mesh.boundingSphere!.radius).toBeGreaterThan(2);
  disposePropScene({ meshes: [mesh], instances: 0, drawCalls: 1 });
});

it("uses two triangles per eligible object and excludes roof, thin and scattered props", () => {
  const kinds = ["car", "ambulance", "container", "dumpster", "barrier", "crates", "roof_ac", "fence", "sign", "lamp", "litter_bags"];
  const mesh = buildPropContacts(new Map(kinds.map((kind) => [kind, [placement]])))!;
  expect(mesh.count).toBe(6);
  expect(mesh.geometry.index!.count / 3).toBe(2);
  expect(mesh.instanceMatrix.usage).toBe(THREE.StaticDrawUsage);
  expect(mesh.castShadow).toBe(false);
  expect((mesh.material as THREE.Material).depthWrite).toBe(false);
  expect(buildPropContacts(new Map([["roof_ac", [placement]]]))).toBeNull();
  expect(buildPropContacts(new Map())).toBeNull();
  disposePropScene({ meshes: [mesh], instances: 0, drawCalls: 1 });
});

it("does not leave contacts or an open door behind when a vehicle model fails to load", async () => {
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockRejectedValue(new Error("Missing asset"));
  const ready = vi.fn();
  await loadProps("/", new Map([["car", [{ ...placement, doorOpen: true }]]]), ready);
  expect(ready).toHaveBeenCalledWith({ meshes: [], instances: 0, drawCalls: 0 });
});

it("builds contacts once per loaded object, not once per model material", async () => {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValue({ scene } as any);
  const ready = vi.fn();
  await loadProps("/", new Map([["car", [placement, { ...placement, x: 35 }]]]), ready);
  const kit = ready.mock.calls[0][0] as PropScene;
  const contacts = kit.meshes.filter((m) => m.name === "street-contact-shadows") as THREE.InstancedMesh[];
  expect(contacts).toHaveLength(1);
  expect(contacts[0].count).toBe(2);
  expect(kit.drawCalls).toBe(3);
  disposePropScene(kit);
  for (const child of scene.children as THREE.Mesh[]) {
    child.geometry.dispose();
    (child.material as THREE.Material).dispose();
  }
});

it("detaches and releases contact geometry, material and instance buffers on kit replacement", () => {
  const scene = new THREE.Scene();
  const mesh = buildPropContacts(new Map([["container", [placement]]]))!;
  scene.add(mesh);
  const disposed = vi.fn();
  mesh.addEventListener("dispose", disposed);
  mesh.geometry.addEventListener("dispose", disposed);
  (mesh.material as THREE.Material).addEventListener("dispose", disposed);
  disposePropScene({ meshes: [mesh], instances: 0, drawCalls: 1 });
  expect(disposed).toHaveBeenCalledTimes(3);
  expect(scene.children).toHaveLength(0);
  expect(() => disposePropScene(null)).not.toThrow();
});
