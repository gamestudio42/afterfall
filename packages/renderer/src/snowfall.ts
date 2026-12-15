import * as THREE from "three";
import { rainBox } from "./weather";

/** Sparse, depth-tested flakes. Only uniforms change each frame; no texture or CPU particle loop. */
export class Snowfall {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(count: number) {
    const seeds = new Float32Array(count * 3);
    let seed = 0x7f4a7c15;
    for (let i = 0; i < seeds.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      seeds[i] = (seed >>> 0) / 4294967296;
    }
    const geometry = new THREE.BufferGeometry();
    // The position attribute is an immutable seed; world positions are computed below.
    geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uBox: { value: 150 },
        uHeight: { value: 70 },
        uScale: { value: 1 },
        uAmount: { value: 0 },
        uLight: { value: 1 },
        uPixels: { value: 900 },
        uPixelRatio: { value: 1 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uCenter;
        uniform float uBox;
        uniform float uHeight;
        uniform float uScale;
        uniform float uPixels;
        uniform float uPixelRatio;
        varying float vFade;
        void main() {
          vec3 seed = position;
          float phase = seed.z * 6.283185;
          float fall = mod(seed.y * uHeight - uTime * (1.5 + seed.x * 1.2) * uScale, uHeight);
          vec2 drift = vec2(uTime * 0.65 + sin(uTime * 0.55 + phase) * 1.8,
                            sin(uTime * 0.38 + phase) * 1.2) * uScale;
          vec2 local = (seed.xz - 0.5) * uBox + drift;
          local = mod(local - uCenter.xz + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 p = vec3(local.x + uCenter.x, uCenter.y + fall, local.y + uCenter.z);
          // Fade at the box boundaries instead of popping as the camera moves.
          vFade = (1.0 - smoothstep(0.38, 0.5, max(abs(local.x), abs(local.y)) / uBox))
            * smoothstep(0.0, 0.06, fall / uHeight) * (1.0 - smoothstep(0.88, 1.0, fall / uHeight));
          vec4 view = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * view;
          float size = (0.12 + seed.z * 0.14) * uScale * uPixels * projectionMatrix[1][1] / max(1.0, -view.z * 2.0);
          gl_PointSize = clamp(size, uPixelRatio, 3.5 * uPixelRatio);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAmount;
        uniform float uLight;
        varying float vFade;
        void main() {
          float radius = length(gl_PointCoord - 0.5);
          float alpha = (1.0 - smoothstep(0.12, 0.5, radius)) * vFade * uAmount * 0.72;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vec3(0.88, 0.93, 1.0) * uLight, alpha);
        }`,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.name = "snowfall";
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
  }

  update(time: number, center: THREE.Vector3, amount: number, light: number, distance: number, pixels: number, pixelRatio: number): void {
    this.points.visible = amount > 0.02;
    if (!this.points.visible) return;
    const box = rainBox(distance);
    const u = this.points.material.uniforms;
    u.uTime.value = time;
    u.uCenter.value.copy(center);
    u.uBox.value = box.size;
    u.uHeight.value = box.height;
    u.uScale.value = box.scale;
    u.uAmount.value = amount;
    u.uLight.value = light;
    u.uPixels.value = pixels;
    u.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
