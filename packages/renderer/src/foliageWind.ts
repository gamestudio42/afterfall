import type * as THREE from "three";
import type { WeatherState } from "./weather";

/** Modulate amplitude, never time: a front must not jump the animation phase. */
export function foliageWindStrength(weather: Pick<WeatherState, "cloud" | "rain" | "snow">): number {
  const unit = (n: number) => Math.max(0, Math.min(1, n));
  return 0.65 + unit(weather.cloud) * 0.4 + unit(weather.rain) * 0.65 + unit(weather.snow) * 0.35;
}

export interface FoliageWind {
  time: { value: number };
  strength: { value: number };
}

/** The same vertex deformation in leaf colour/depth passes and every LOD. */
export function foliageWind(material: THREE.Material, wind: FoliageWind, kind: "tree" | "grass"): void {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms.foliageTime = wind.time;
    shader.uniforms.foliageStrength = wind.strength;
    shader.vertexShader = "uniform float foliageTime;\nuniform float foliageStrength;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vec3 foliageRoot = instanceMatrix[3].xyz;
      // A slow front crosses nearby plants together; fine flutter remains local.
      float gust = 0.75 + 0.25 * sin(foliageTime * 0.55 - foliageRoot.x * 0.035 - foliageRoot.z * 0.012);
      ${
        kind === "tree"
          ? `vec3 leafWorld = (instanceMatrix * vec4(position, 1.0)).xyz;
             float flutter = sin(foliageTime * 1.3 + leafWorld.x * 0.7 + leafWorld.z * 0.4);
             float bend = flutter * min(max(position.y, 0.0) * 0.012, 0.07);`
          : `float sway = sin(foliageTime * 1.7 + foliageRoot.x * 0.35 + foliageRoot.z * 0.25) * 0.6
               + sin(foliageTime * 3.1 + foliageRoot.z * 0.9) * 0.25;
             float bend = sway * position.y * position.y * 0.12;`
      }
      // Undo instance yaw: every plant bends along the same world-space axis.
      // Instances have equal X/Z scale; local amplitude still scales with the plant.
      vec3 windAxis = inverseTransformDirection(normalize(vec3(0.94, 0.0, 0.34)), instanceMatrix);
      transformed += windAxis * bend * gust * foliageStrength;`,
    );
  };
  material.customProgramCacheKey = () => `${key}|foliage-wind-${kind}-v2`;
}
