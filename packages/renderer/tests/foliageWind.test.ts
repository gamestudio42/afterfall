import { expect, it } from "vitest";
import * as THREE from "three";
import { foliageWind, foliageWindStrength } from "../src/foliageWind";
import { WEATHER, easeWeather } from "../src/weather";
import { snowSurface } from "../src/snow";

it("follows an eased weather front within a restrained amplitude range", () => {
  const clear = foliageWindStrength(WEATHER.clear);
  const rain = foliageWindStrength(WEATHER.rain);
  const snow = foliageWindStrength(WEATHER.snow);
  expect(clear).toBeCloseTo(0.75);
  expect(rain).toBeCloseTo(1.7);
  expect(snow).toBeGreaterThan(clear);
  expect(snow).toBeLessThan(rain);
  const front = easeWeather(WEATHER.clear, WEATHER.rain, 0.016);
  expect(foliageWindStrength(front)).toBeGreaterThan(clear);
  expect(foliageWindStrength(front)).toBeLessThan(clear + 0.01);
  expect(foliageWindStrength({ cloud: -1, rain: -1, snow: -1 })).toBe(0.65);
  expect(foliageWindStrength({ cloud: 2, rain: 2, snow: 2 })).toBeCloseTo(2.05);
});

it("shares identical leaf deformation and uniforms with shadows, composing snow", () => {
  const wind = { time: { value: 3 }, strength: { value: 1.7 } };
  const leaf = new THREE.MeshStandardMaterial();
  const depth = new THREE.MeshDepthMaterial();
  const shaders = [leaf, depth].map((material, i) => {
    material.customProgramCacheKey = () => "prior";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.prior = { value: 1 };
    };
    foliageWind(material, wind, "tree");
    if (i === 0) snowSurface(leaf, "foliage");
    const lib = i === 0 ? THREE.ShaderLib.standard : THREE.ShaderLib.depth;
    const shader = {
      vertexShader: lib.vertexShader,
      fragmentShader: lib.fragmentShader,
      uniforms: {},
    } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.foliageTime).toBe(wind.time);
    expect(shader.uniforms.foliageStrength).toBe(wind.strength);
    expect(shader.uniforms.prior.value).toBe(1);
    expect(material.customProgramCacheKey()).toContain("prior|foliage-wind-tree-v2");
    return shader;
  });
  const deformation = (shader: THREE.WebGLProgramParametersWithUniforms) =>
    shader.vertexShader.split("vec3 foliageRoot")[1].split("#include <morphtarget_vertex>")[0];
  expect(deformation(shaders[0])).toBe(deformation(shaders[1]));
  wind.strength.value = 0.75;
  expect(shaders.every((s) => s.uniforms.foliageStrength.value === 0.75)).toBe(true);
  expect(wind.time.value).toBe(3);
});
