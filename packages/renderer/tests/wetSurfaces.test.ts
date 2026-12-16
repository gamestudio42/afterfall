import { expect, it } from "vitest";
import * as THREE from "three";
import { wetObject, wetSurface } from "../src/wetSurfaces";
import { snowSurface } from "../src/snow";

it("shares the rain front without mutating base colours, roughness or existing hooks", () => {
  const rain = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.9 });
  material.customProgramCacheKey = () => "original";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.existing = { value: 7 };
  };
  wetSurface(material, rain);
  wetSurface(material, rain);
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(material.customProgramCacheKey()).toBe("original|rain-film-v1");
  expect(shader.uniforms.existing.value).toBe(7);
  expect(shader.uniforms.uSurfaceRain).toBe(rain);
  rain.value = 1;
  expect(shader.uniforms.uSurfaceRain.value).toBe(1);
  rain.value = 0;
  expect(shader.uniforms.uSurfaceRain.value).toBe(0);
  expect(material.color.getHex()).toBe(0x8899aa);
  expect(material.roughness).toBe(0.9);
});

it("lets snow restore its matte response after the rain film", () => {
  const material = new THREE.MeshStandardMaterial();
  snowSurface(material, "roof");
  wetSurface(material, { value: 0 });
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.fragmentShader.indexOf("float film")).toBeLessThan(shader.fragmentShader.indexOf("float snowMask"));
  expect(material.userData.snowSurface).toBe("roof");
  expect(material.customProgramCacheKey()).toContain("snow-roof-v1|rain-film-v1");
});

it("wets nested prop parts and material arrays without changing lamp halos or transforms", () => {
  const rain = { value: 0.8 };
  const paint = new THREE.MeshStandardMaterial({ color: 0x917f68 });
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.2 });
  const halo = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending });
  const root = new THREE.Group();
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), [paint, glass], 1);
  const matrix = new THREE.Matrix4().makeTranslation(4, 2, 7);
  body.setMatrixAt(0, matrix);
  const nested = new THREE.Group();
  nested.add(body, new THREE.Mesh(new THREE.PlaneGeometry(), halo));
  root.add(nested);
  const before = Array.from(body.instanceMatrix.array);
  wetObject(root, rain);
  const key = paint.customProgramCacheKey();
  wetObject(root, rain);
  expect(paint.userData.surfaceRain).toBe(rain);
  expect(glass.userData.surfaceRain).toBe(rain);
  expect(halo.userData.surfaceRain).toBeUndefined();
  expect(halo.blending).toBe(THREE.AdditiveBlending);
  expect(paint.customProgramCacheKey()).toBe(key);
  expect(paint.color.getHex()).toBe(0x917f68);
  expect(glass.roughness).toBe(0.2);
  expect(Array.from(body.instanceMatrix.array)).toEqual(before);
  expect(root.children).toEqual([nested]);
});
