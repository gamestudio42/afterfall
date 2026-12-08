import * as THREE from "three";

/** Cluster only vertices with matching skin influences. Original attributes remain
 * intact; the distant index reuses representative vertices from the full mesh. */
export function distantCharacterIndex(geometry: THREE.BufferGeometry, cell = 0.055): THREE.BufferAttribute {
  const position = geometry.getAttribute("position");
  const skin = geometry.getAttribute("skinBind");
  const cells = new Map<string, number>();
  const representatives = new Uint32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const key = [
      Math.round(position.getX(i) / cell),
      Math.round(position.getY(i) / cell),
      Math.round(position.getZ(i) / cell),
      skin.getX(i),
      skin.getY(i),
      Math.round(skin.getZ(i) * 8),
    ].join(":");
    let representative = cells.get(key);
    if (representative === undefined) cells.set(key, (representative = i));
    representatives[i] = representative;
  }
  const indices: number[] = [];
  const count = geometry.index?.count ?? position.count;
  for (let i = 0; i < count; i += 3) {
    const a = representatives[geometry.index?.getX(i) ?? i];
    const b = representatives[geometry.index?.getX(i + 1) ?? i + 1];
    const c = representatives[geometry.index?.getX(i + 2) ?? i + 2];
    if (a !== b && b !== c && c !== a) indices.push(a, b, c);
  }
  return new THREE.Uint32BufferAttribute(indices, 1);
}
