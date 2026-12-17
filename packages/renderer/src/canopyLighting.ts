import * as THREE from "three";

/** Light a crown as one volume instead of alternating bright/dark leaf cards.
 * Use the full-detail bounds for every LOD so thinning cannot shift the lighting.
 * Positions, alpha UVs and source pigments stay untouched.
 */
export function canopyNormals(geometry: THREE.BufferGeometry, bounds: THREE.Box3): void {
  const centre = bounds.getCenter(new THREE.Vector3());
  const radius = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const position = geometry.getAttribute("position");
  const normals = new Float32Array(position.count * 3);
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    n.set(
      (position.getX(i) - centre.x) / Math.max(radius.x, 0.01),
      Math.max(0.2, ((position.getY(i) - centre.y) / Math.max(radius.y, 0.01)) * 0.75 + 0.45),
      (position.getZ(i) - centre.z) / Math.max(radius.z, 0.01),
    ).normalize();
    n.toArray(normals, i * 3);
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
}

/** A leaf's back represents the same crown volume, not an inverted light probe. */
export function canopyLighting(material: THREE.MeshStandardMaterial): void {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  material.customProgramCacheKey = () => `${key}|canopy-lighting-v1`;
}
