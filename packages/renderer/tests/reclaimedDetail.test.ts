import { expect, it } from "vitest";
import * as THREE from "three";
import { generateCity } from "@afterfall/world";
import { buildReclamation, reclamationTexture, reclaimSurface, reclaimUniforms, type ReclaimKind } from "../src/reclamation";
import { snowSurface } from "../src/snow";
import { wetSurface } from "../src/wetSurfaces";

function compile(material: THREE.MeshStandardMaterial): THREE.WebGLProgramParametersWithUniforms {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

it("shares pigment detail across surfaces without changing the field or leaking into another city", () => {
  const field = buildReclamation(generateCity({ seed: 4242 }));
  const before = field.growth.slice();
  const texture = reclamationTexture(field);
  const uniforms = reclaimUniforms(field, texture);
  const fresh = reclaimUniforms(field, texture);
  const materials = (["ground", "sidewalk", "curb", "road", "park"] as ReclaimKind[]).map((kind) => {
    const mat = new THREE.MeshStandardMaterial();
    reclaimSurface(mat, kind, uniforms);
    return mat;
  });
  const shaders = materials.map(compile);
  uniforms.uReclaimDetail.value = 0;
  for (let i = 0; i < materials.length; i++) {
    expect(materials[i].userData.reclaimDetail).toBe(uniforms.uReclaimDetail);
    expect(shaders[i].uniforms.uReclaimDetail.value).toBe(0);
    expect(shaders[i].uniforms.uReclaim).toBe(uniforms.uReclaim);
    materials[i].dispose();
  }
  expect(fresh.uReclaimDetail.value).toBe(1);
  expect(field.growth).toEqual(before);
  texture.dispose();
});

it("adds pigment before weather while retaining the surface hook and coverage-based roughness", () => {
  const field = buildReclamation(generateCity({ seed: 4242 }));
  const texture = reclamationTexture(field),
    uniforms = reclaimUniforms(field, texture);
  const mat = new THREE.MeshStandardMaterial(),
    rain = { value: 0.5 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.prior = { value: 1 };
  };
  mat.customProgramCacheKey = () => "prior";
  reclaimSurface(mat, "sidewalk", uniforms);
  wetSurface(mat, rain);
  snowSurface(mat, "sidewalk");
  const shader = compile(mat),
    fragment = shader.fragmentShader;
  expect(shader.uniforms.prior.value).toBe(1);
  expect(shader.uniforms.uSurfaceRain).toBe(rain);
  expect(shader.uniforms.uReclaimDetail).toBe(uniforms.uReclaimDetail);
  expect(fragment.indexOf("rcGreen *=")).toBeLessThan(fragment.indexOf("float snowMask"));
  expect(fragment).toContain("roughnessFactor = mix(roughnessFactor, 1.0 - 0.3 * uRegion.z, rcReclaimed)");
  expect(fragment).toContain("smoothstep(0.25, 0.8, rcFootprint)");
  expect(mat.customProgramCacheKey()).toContain("prior|reclaim-sidewalk-v6");
  mat.dispose();
  texture.dispose();
});
