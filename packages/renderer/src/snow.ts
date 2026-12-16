import * as THREE from "three";

export type SnowSurface = "ground" | "road" | "sidewalk" | "roof" | "foliage";
const COVERAGE: Record<SnowSurface, number> = { ground: 0.96, road: 0.04, sidewalk: 0.68, roof: 0.94, foliage: 0.74 };

interface SnowOptions {
  /** Shared by long-lived materials that survive a change of city. */
  amount?: { value: number };
  /** Keep selection tint without inheriting baked timber/plant vertex colours. */
  instanceTint?: boolean;
}

/** Cosmetic accumulation in the existing draw; no new mesh, pass or texture. */
export function snowSurface(material: THREE.MeshStandardMaterial, kind: SnowSurface, tint = { value: 0 }, options: SnowOptions = {}): void {
  if (material.userData.snowSurface) return;
  material.userData.snowSurface = kind;
  material.userData.snowTint = tint;
  const amount = options.amount ?? { value: 1 };
  material.userData.snowAmount = amount;
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uSnowTint = tint;
    shader.uniforms.uSnowAmount = amount;
    const varyings =
      "varying vec3 vSnowPosition;\nvarying float vSnowUp;\n" + (options.instanceTint ? "varying vec3 vSnowInstanceTint;\n" : "");
    shader.vertexShader = varyings + shader.vertexShader;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <defaultnormal_vertex>",
        "#include <defaultnormal_vertex>\nvSnowUp = inverseTransformDirection(transformedNormal, viewMatrix).y;",
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 snowPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowPosition = instanceMatrix * snowPosition;
        #endif
        vSnowPosition = (modelMatrix * snowPosition).xyz;
        ${
          options.instanceTint
            ? `
          vSnowInstanceTint = vec3(1.0);
          #ifdef USE_INSTANCING_COLOR
            vSnowInstanceTint = instanceColor;
          #endif
        `
            : ""
        }`,
      );
    shader.fragmentShader =
      varyings +
      /* glsl */ `
      uniform float uSnowTint;
      uniform float uSnowAmount;
      float snowHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float snowNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x),
          mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1)), f.x), f.y);
      }
    ` +
      shader.fragmentShader;
    // After maps, vertex colours, reclamation and decay: snow covers their pigment.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
      if (uSnowAmount > 0.001) {
      float snowPatch = snowNoise(vSnowPosition.xz * 0.22) * 0.76 + snowNoise(vSnowPosition.xz * 1.45) * 0.24;
      float snowCoverage = ${COVERAGE[kind].toFixed(2)};
      ${
        kind === "road"
          ? `
        vec2 snowUv = (vSnowPosition.xz - uReclaimRect.xy) * uReclaimRect.zw;
        vec2 snowStep = uReclaimRect.zw * 1.8;
        float snowInterior = min(min(texture2D(uReclaim, snowUv + vec2(snowStep.x, 0)).b,
          texture2D(uReclaim, snowUv - vec2(snowStep.x, 0)).b),
          min(texture2D(uReclaim, snowUv + vec2(0, snowStep.y)).b,
          texture2D(uReclaim, snowUv - vec2(0, snowStep.y)).b));
        snowCoverage += (1.0 - snowInterior) * 0.78 + rcReclaimed * 0.12;
      `
          : ""
      }
      float snowMask = smoothstep(1.0 - snowCoverage - 0.12, 1.0 - snowCoverage + 0.12, snowPatch)
        * smoothstep(0.28, 0.72, vSnowUp) * clamp(uSnowAmount, 0.0, 1.0);
      vec3 snowColor = mix(vec3(0.38, 0.47, 0.55), vec3(0.72, 0.78, 0.82), snowPatch);
      ${
        options.instanceTint
          ? "snowColor *= mix(vec3(1.0), vSnowInstanceTint, uSnowTint);"
          : `
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          snowColor = mix(snowColor, snowColor * vColor.rgb, uSnowTint);
        #endif
      `
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowMask);
      roughnessFactor = mix(roughnessFactor, 0.96, snowMask);
      metalnessFactor *= 1.0 - snowMask;
      }`,
    );
  };
  material.customProgramCacheKey = () => `${key}|snow-${kind}-v1${options.instanceTint ? "-instance" : ""}`;
  material.needsUpdate = true;
}

/** Accumulate on the tops of props and canopies, leaving vertical faces exposed. */
export function snowObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (material instanceof THREE.MeshStandardMaterial) snowSurface(material, "roof");
    }
  });
}
