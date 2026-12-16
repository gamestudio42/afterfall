import { expect, it } from "vitest";
import * as THREE from "three";
import { generateCity } from "@afterfall/world";
import { buildReclamation } from "../src/reclamation";
import { waterMaterial, waterWindStrength, WATER_TIME } from "../src/water";
import { WEATHER, easeWeather } from "../src/weather";
import { BIOME_VISUALS } from "../src/biomes";

it("preserves clear-water amplitude and follows fronts continuously within bounds", () => {
  expect(waterWindStrength(WEATHER.clear)).toBe(1);
  const rain = waterWindStrength(WEATHER.rain);
  expect(rain).toBeCloseTo(2.05);
  expect(waterWindStrength(WEATHER.snow)).toBeGreaterThan(1);
  expect(waterWindStrength(WEATHER.snow)).toBeLessThan(rain);
  const front = waterWindStrength(easeWeather(WEATHER.clear, WEATHER.rain, 0.016));
  expect(front).toBeGreaterThan(1);
  expect(front).toBeLessThan(1.01);
  expect(waterWindStrength({ cloud: -1, rain: -1, snow: -1 })).toBe(0.8);
  expect(waterWindStrength({ cloud: 2, rain: 2, snow: 2 })).toBeCloseTo(2.35);
});

it("shares weather across regional water without changing its palette or animation clock", () => {
  const field = buildReclamation(generateCity({ seed: 3 }));
  const shore = new THREE.Texture();
  const weather = { wind: { value: 1 }, rain: { value: 0 } };
  const palette = BIOME_VISUALS.arid.water;
  const mat = waterMaterial(field, shore, palette, weather);
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as THREE.WebGLProgramParametersWithUniforms;
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.uniforms.uWaterWind).toBe(weather.wind);
  expect(shader.uniforms.uWaterRain).toBe(weather.rain);
  expect(shader.uniforms.uWaterTime).toBe(WATER_TIME);
  expect(shader.uniforms.uWaterDeep.value.toArray()).toEqual(palette.deep);
  expect(shader.uniforms.uShore.value).toBe(shore);
  expect(shader.fragmentShader).toContain("length(fwidth(p))");
  const time = WATER_TIME.value,
    key = mat.customProgramCacheKey();
  weather.wind.value = 2;
  weather.rain.value = 1;
  expect(shader.uniforms.uWaterRain.value).toBe(1);
  expect(shader.uniforms.uWaterWind.value).toBe(2);
  expect(WATER_TIME.value).toBe(time);
  expect(mat.customProgramCacheKey()).toBe(key);
  mat.dispose();
  shore.dispose();
});
