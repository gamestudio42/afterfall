import * as THREE from "three";

/** Rain film in the existing surface draw; one shared value follows the weather front. */
export function wetSurface(material: THREE.MeshStandardMaterial, rain: { value: number }): void {
  if (material.userData.surfaceRain) return;
  material.userData.surfaceRain = rain;
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uSurfaceRain = rain;
    const varyings = "varying vec3 vWetPosition;\nvarying float vWetUp;\n";
    shader.vertexShader = varyings + shader.vertexShader;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <defaultnormal_vertex>",
        "#include <defaultnormal_vertex>\nvWetUp = inverseTransformDirection(transformedNormal, viewMatrix).y;",
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 wetPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wetPosition = instanceMatrix * wetPosition;
        #endif
        vWetPosition = (modelMatrix * wetPosition).xyz;`,
      );
    shader.fragmentShader =
      varyings +
      /* glsl */ `
      uniform float uSurfaceRain;
      float wetHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float wetPatch(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wetHash(i), wetHash(i + vec2(1, 0)), f.x),
          mix(wetHash(i + vec2(0, 1)), wetHash(i + vec2(1)), f.x), f.y);
      }
      ` +
      shader.fragmentShader;
    // Before reclaimed growth and snow restore their matte response. Only the top
    // of stone edges gets a film; no geometry is raised and no puddle covers a door.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      if (uSurfaceRain > 0.001) {
        float film = clamp(uSurfaceRain, 0.0, 1.0) * smoothstep(0.35, 0.85, vWetUp);
        float wetVariation = wetPatch(vWetPosition.xz * 0.42);
        float sheen = film * (0.5 + 0.5 * smoothstep(0.3, 0.7, wetVariation));
        diffuseColor.rgb *= 1.0 - film * 0.16;
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.38), sheen);
      }`,
    );
  };
  material.customProgramCacheKey = () => `${key}|rain-film-v1`;
  material.needsUpdate = true;
}

/** Apply the shared front to solid prop parts, leaving additive lamp halos alone. */
export function wetObject(object: THREE.Object3D, rain: { value: number }): void {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (material instanceof THREE.MeshStandardMaterial) wetSurface(material, rain);
    }
  });
}
