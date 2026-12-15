import { expect, it } from "vitest";
import * as THREE from "three";
import { wetSurface } from "../src/wetSurfaces";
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
