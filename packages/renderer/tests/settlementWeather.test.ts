import { expect, it } from "vitest";
import * as THREE from "three";
import { snowSurface } from "../src/snow";
import { wetSurface } from "../src/wetSurfaces";
import { structureMaterial } from "../src/structureMaterial";

it("keeps damage, rain and switchable snow on a reusable structure material", () => {
  const material = structureMaterial(new THREE.MeshStandardMaterial({ name: "timber" }), true);
  const snow = { value: 1 },
    rain = { value: 0 };
  wetSurface(material, rain);
  snowSurface(material, "roof", { value: 1 }, { amount: snow, instanceTint: true });
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.uniforms.uSnowAmount).toBe(snow);
  expect(shader.uniforms.uSurfaceRain).toBe(rain);
  expect(shader.vertexShader).toContain("vSnowInstanceTint = instanceColor");
  expect(shader.fragmentShader).not.toContain("snowColor * vColor.rgb");
  expect(shader.fragmentShader).toContain("vStructureDamage");
  expect(shader.fragmentShader.indexOf("float snowMask")).toBeGreaterThan(shader.fragmentShader.indexOf("float film"));
  const key = material.customProgramCacheKey();
  snow.value = 0;
  rain.value = 1;
  expect(shader.uniforms.uSnowAmount.value).toBe(0);
  expect(shader.uniforms.uSurfaceRain.value).toBe(1);
  expect(material.customProgramCacheKey()).toBe(key);
});
