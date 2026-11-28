/**
 * A Roman amphitheatre, drawn after the Colosseum.
 *
 * It was a smooth drum with three bands round it and a funnel of plain steps inside: from
 * the game's camera, a gas holder (a playtest report: improve the seven wonders, the
 * Colosseum for example). It is now built as the real one stands:
 *
 * - The outer wall: three storeys of arcades, about one arch for every 6.6 m of its length
 *   (eighty round the Colosseum), an engaged half-column on every pier and an entablature
 *   over every storey; above them the attic, a closed wall with a pilaster at every bay and
 *   a small square window in every other.
 * - The ruin: the outer wall stands only along the north, about two fifths of the way
 *   round, its two broken ends stepped down like the buttresses that hold them. Elsewhere
 *   it is gone, and the second ring shows behind it, its arcades open and its top broken
 *   off at uneven heights.
 * - Inside, the seating is gone too: what is left is the maze that carried it, rings of
 *   wall stepping down towards the arena and walls running out to them like spokes, with
 *   one sector of steps rebuilt.
 * - The arena has lost its floor: the hypogeum shows, a long corridor down the middle and
 *   walls along it and round it, with a stretch of floor relaid at the east end.
 *
 * The outline is the footprint as OSM maps it (an ellipse for the Colosseum, any ring for
 * another amphitheatre), resampled by length so the bays are even. One group, the plain
 * stone; real openings, so the arches cast their own shadows.
 */

export interface Out {
  pos: number[];
  nrm: number[];
  uv: number[];
}

type P = { x: number; y: number };
type V3 = [number, number, number];

/** One arch for about every this many metres of the outer wall (the Colosseum's: 527 m, 80). */
const BAY = 6.6;
/** The Colosseum's storeys, as shares of its 48 m: three arcades and the attic. */
const STOREYS = [10.5, 11.85, 11.6, 14.05].map((h) => h / 48);

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** A flat quad, wound to face along `n`. */
function quad(out: Out, a: V3, b: V3, c: V3, d: V3, n: V3): void {
  const face = cross(sub(b, a), sub(c, a));
  const flip = face[0] * n[0] + face[1] * n[1] + face[2] * n[2] < 0;
  const tris = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  for (const v of tris) {
    out.pos.push(v[0], v[1], v[2]);
    out.nrm.push(n[0] / len, n[1] / len, n[2] / len);
    // Stone wants a texture that does not stretch: metres over 3 along both axes.
    const horizontal = Math.abs(n[1]) > 0.7;
    out.uv.push(horizontal ? v[0] / 3 : (v[0] + v[2]) / 3, horizontal ? v[2] / 3 : v[1] / 3);
  }
}

/**
 * A box between two points on the ground plan, `depth` thick toward `inward`, from y0 to
 * y1: a pier, a column, a stretch of wall.
 */
function slab(out: Out, a: P, b: P, inward: P, depth: number, y0: number, y1: number, ends = true): void {
  if (y1 <= y0) return;
  const a2 = { x: a.x + inward.x * depth, y: a.y + inward.y * depth };
  const b2 = { x: b.x + inward.x * depth, y: b.y + inward.y * depth };
  const v = (p: P, y: number): V3 => [p.x, y, p.y];
  const out_: V3 = [-inward.x, 0, -inward.y];
  const in_: V3 = [inward.x, 0, inward.y];
  const along: V3 = [b.x - a.x, 0, b.y - a.y];
  quad(out, v(a, y0), v(b, y0), v(b, y1), v(a, y1), out_);
  quad(out, v(a2, y0), v(b2, y0), v(b2, y1), v(a2, y1), in_);
  quad(out, v(a, y1), v(b, y1), v(b2, y1), v(a2, y1), [0, 1, 0]);
  if (!ends) return;
  quad(out, v(a, y0), v(a2, y0), v(a2, y1), v(a, y1), [-along[0], 0, -along[2]]);
  quad(out, v(b, y0), v(b2, y0), v(b2, y1), v(b, y1), along);
}

/** A ring of points round the outline, evenly spaced by length, with their inward normals. */
interface Ring {
  at: P[];
  inward: P[];
}

function ring(poly: P[], count: number, offset: number): Ring {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(poly[(i + 1) % n].x - poly[i].x, poly[(i + 1) % n].y - poly[i].y);
    lens.push(l);
    total += l;
  }
  const point = (s: number): P => {
    let k = 0;
    let rest = ((s % total) + total) % total;
    while (rest > lens[k] && k < n - 1) rest -= lens[k++];
    const a = poly[k];
    const b = poly[(k + 1) % n];
    const t = lens[k] ? rest / lens[k] : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  const at: P[] = [];
  const inward: P[] = [];
  for (let i = 0; i < count; i++) {
    const s = (total * i) / count;
    const p = point(s);
    const q0 = point(s - 0.5);
    const q1 = point(s + 0.5);
    const tx = q1.x - q0.x;
    const ty = q1.y - q0.y;
    const tl = Math.hypot(tx, ty) || 1;
    // The left of the direction of travel is inside for a counter-clockwise outline.
    const sign = area > 0 ? 1 : -1;
    const nx = (-ty / tl) * sign;
    const ny = (tx / tl) * sign;
    at.push({ x: p.x + nx * offset, y: p.y + ny * offset });
    inward.push({ x: nx, y: ny });
  }
  return { at, inward };
}

function perimeter(poly: P[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++)
    s += Math.hypot(poly[(i + 1) % poly.length].x - poly[i].x, poly[(i + 1) % poly.length].y - poly[i].y);
  return s;
}

function lerp(a: P, b: P, t: number): P {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * One bay of an arcade storey: a pier at its start and an arch over the rest, the spandrel
 * above the arch filled to the storey's top, all `depth` thick.
 */
function arcadeBay(out: Out, a: P, b: P, inward: P, depth: number, y0: number, y1: number, pier: number): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const p0 = lerp(a, b, pier / len);
  slab(out, a, p0, inward, depth, y0, y1);
  const span = len - pier;
  const r = span / 2;
  // The arch springs so its crown leaves a little wall under the storey's top.
  const spring = Math.max(y0 + (y1 - y0) * 0.35, y1 - r - (y1 - y0) * 0.12);
  const crown = (t: number) => spring + Math.sqrt(Math.max(0, r * r - (t * span - r) ** 2));
  const slices = 8;
  const v = (p: P, y: number): V3 => [p.x, y, p.y];
  const back = (p: P): P => ({ x: p.x + inward.x * depth, y: p.y + inward.y * depth });
  for (let k = 0; k < slices; k++) {
    const t0 = k / slices;
    const t1 = (k + 1) / slices;
    const q0 = lerp(p0, b, t0);
    const q1 = lerp(p0, b, t1);
    const c0 = crown(t0);
    const c1 = crown(t1);
    // The spandrel's two faces, and the arch's soffit under them.
    quad(out, v(q0, c0), v(q1, c1), v(q1, y1), v(q0, y1), [-inward.x, 0, -inward.y]);
    quad(out, v(back(q0), c0), v(back(q1), c1), v(back(q1), y1), v(back(q0), y1), [inward.x, 0, inward.y]);
    quad(out, v(q0, c0), v(q1, c1), v(back(q1), c1), v(back(q0), c0), [0, -1, 0]);
    quad(out, v(q0, y1), v(q1, y1), v(back(q1), y1), v(back(q0), y1), [0, 1, 0]);
  }
}

/** Whether a direction from the middle of the outline is on the side that still stands (north, -y). */
function standing(dx: number, dy: number): boolean {
  const a = Math.atan2(-dy, dx);
  let d = Math.abs(a - Math.PI / 2);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d < Math.PI * 0.4;
}

/** A hash in [0, 1) for a bay, so the broken tops are the same every time. */
function rnd(i: number, k: number): number {
  let h = Math.imul(i * 374761393 + k * 668265263, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function amphitheatre(poly: P[], h: number, out: Out): void {
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x / poly.length;
    cy += p.y / poly.length;
  }
  const length = perimeter(poly);
  const bays = Math.max(16, Math.round(length / BAY));
  // The storeys: three arcades and the attic for a tall one; a low one has fewer.
  const tiers = h >= 30 ? STOREYS : h >= 16 ? [0.45, 0.4, 0.15] : [0.85, 0.15];
  const tops: number[] = [];
  let acc = 0;
  for (const t of tiers) tops.push((acc += t) * h);
  const arcades = tiers.length - 1;
  const outer = ring(poly, bays, 0);
  const second = ring(poly, bays, 6);
  const third = ring(poly, bays, 12);
  const scale = Math.sqrt(Math.max(1, length / 527));
  const depth = 2.4 * scale;
  const pierW = BAY * 0.32 * (length / bays / BAY);

  // Each bay's middle, to tell the standing side from the fallen.
  const up: boolean[] = [];
  for (let i = 0; i < bays; i++) {
    const m = lerp(outer.at[i], outer.at[(i + 1) % bays], 0.5);
    up.push(standing(m.x - cx, m.y - cy));
  }

  for (let i = 0; i < bays; i++) {
    const j = (i + 1) % bays;
    const a = outer.at[i];
    const b = outer.at[j];
    const inward = lerp(outer.inward[i], outer.inward[j], 0.5);
    if (up[i]) {
      // The outer wall, whole: arcades, columns, entablatures, the attic.
      let y0 = 0;
      for (let s = 0; s < arcades; s++) {
        arcadeBay(out, a, b, inward, depth, y0, tops[s], pierW);
        // The half-column on the pier, standing a little out of the wall.
        const mid = lerp(a, lerp(a, b, pierW / Math.hypot(b.x - a.x, b.y - a.y)), 0.5);
        const half = 0.45 * scale;
        const along = { x: (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y), y: (b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y) };
        const c0 = { x: mid.x - along.x * half - inward.x * 0.55, y: mid.y - along.y * half - inward.y * 0.55 };
        const c1 = { x: mid.x + along.x * half - inward.x * 0.55, y: mid.y + along.y * half - inward.y * 0.55 };
        slab(out, c0, c1, inward, 0.55, y0, tops[s] - (tops[s] - y0) * 0.1);
        // The entablature: a band standing out across the storey's top.
        const e0 = { x: a.x - inward.x * 0.6, y: a.y - inward.y * 0.6 };
        const e1 = { x: b.x - inward.x * 0.6, y: b.y - inward.y * 0.6 };
        slab(out, e0, e1, inward, 0.6 + depth, tops[s] - (tops[s] - y0) * 0.1, tops[s], false);
        y0 = tops[s];
      }
      // The attic: a closed wall, a pilaster at the bay's start, a window in every other bay.
      const y1 = h;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (i % 2 === 0) {
        const w0 = lerp(a, b, 0.4);
        const w1 = lerp(a, b, 0.6);
        const sill = y0 + (y1 - y0) * 0.45;
        const head = y0 + (y1 - y0) * 0.62;
        slab(out, a, w0, inward, depth, y0, y1);
        slab(out, w1, b, inward, depth, y0, y1);
        slab(out, w0, w1, inward, depth, y0, sill, false);
        slab(out, w0, w1, inward, depth, head, y1, false);
      } else slab(out, a, b, inward, depth, y0, y1);
      const pl = lerp(a, b, Math.min(0.5, (0.6 * scale) / len));
      slab(
        out,
        { x: a.x - inward.x * 0.3, y: a.y - inward.y * 0.3 },
        { x: pl.x - inward.x * 0.3, y: pl.y - inward.y * 0.3 },
        inward,
        0.3,
        y0,
        y1 - 0.8,
      );
      // Where the standing stretch breaks off, it steps down like the buttresses that hold it.
      const prev = (i - 1 + bays) % bays;
      if (!up[prev] || !up[j]) {
        const end = up[prev] ? b : a;
        const dir = up[prev] ? { x: b.x - a.x, y: b.y - a.y } : { x: a.x - b.x, y: a.y - b.y };
        const dl = Math.hypot(dir.x, dir.y) || 1;
        for (let k = 0; k < 4; k++) {
          const from = { x: end.x + (dir.x / dl) * k * 2.2 * scale, y: end.y + (dir.y / dl) * k * 2.2 * scale };
          const to = { x: from.x + (dir.x / dl) * 2.2 * scale, y: from.y + (dir.y / dl) * 2.2 * scale };
          slab(out, from, to, inward, depth, 0, h * (0.92 - k * 0.2));
        }
      }
    }
    // The second ring: whole behind the standing side, broken off elsewhere.
    const a2 = second.at[i];
    const b2 = second.at[j];
    const in2 = lerp(second.inward[i], second.inward[j], 0.5);
    const broken = up[i]
      ? tops[arcades - 1]
      : tops[Math.max(0, arcades - 2)] + (tops[arcades - 1] - tops[Math.max(0, arcades - 2)]) * rnd(i, 3);
    let y0 = 0;
    for (let s = 0; s < arcades && y0 < broken - 0.5; s++) {
      const y1 = Math.min(tops[s], broken);
      if (y1 - y0 > (tops[s] - y0) * 0.75) arcadeBay(out, a2, b2, in2, depth * 0.8, y0, y1, pierW);
      else slab(out, a2, lerp(a2, b2, pierW / Math.hypot(b2.x - a2.x, b2.y - a2.y)), in2, depth * 0.8, y0, y1);
      y0 = y1;
    }
    // The third ring: two storeys of arcade under the seating.
    const a3 = third.at[i];
    const b3 = third.at[j];
    const in3 = lerp(third.inward[i], third.inward[j], 0.5);
    arcadeBay(out, a3, b3, in3, depth * 0.7, 0, tops[0], pierW);
    if (arcades > 1) slab(out, a3, b3, in3, depth * 0.7, tops[0], tops[0] + (tops[1] - tops[0]) * (0.4 + 0.5 * rnd(i, 4)), false);
  }

  // The cavea: what carried the seating, from the third ring down to the arena.
  const ARENA = 0.47;
  const seatTop = arcades > 1 ? tops[1] * 0.95 : tops[0];
  const podium = Math.min(4, h * 0.09);
  const inner = (k: number) =>
    ring(
      poly.map((p) => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k })),
      bays,
      0,
    );
  const rings = [0.8, 0.7, 0.6, 0.53];
  for (let r = 0; r < rings.length; r++) {
    const rg = inner(rings[r]);
    const top = podium + (seatTop - podium) * ((rings[r] - ARENA) / (0.86 - ARENA));
    for (let i = 0; i < bays; i++) {
      const j = (i + 1) % bays;
      const broken = top * (0.6 + 0.4 * rnd(i, 10 + r));
      slab(out, rg.at[i], rg.at[j], lerp(rg.inward[i], rg.inward[j], 0.5), 1.2 * scale, 0, broken, false);
    }
  }
  // Spokes: walls running in from the third ring to the arena, every other bay.
  const outerSeat = inner(0.86);
  const arenaRing = inner(ARENA);
  for (let i = 0; i < bays; i += 2) {
    const from = outerSeat.at[i];
    const to = arenaRing.at[i];
    const side = { x: -(to.y - from.y), y: to.x - from.x };
    const sl = Math.hypot(side.x, side.y) || 1;
    const across = { x: side.x / sl, y: side.y / sl };
    const steps = 5;
    for (let k = 0; k < steps; k++) {
      const p0 = lerp(from, to, k / steps);
      const p1 = lerp(from, to, (k + 1) / steps);
      slab(out, p0, p1, across, 1.1 * scale, 0, seatTop - ((seatTop - podium) * (k + 0.5)) / steps);
    }
  }
  // One sector of seating rebuilt over them, on the standing side: steps down to the podium.
  const SEATS = 7;
  for (let k = 0; k < SEATS; k++) {
    const s0 = 0.86 - ((0.86 - ARENA) * k) / SEATS;
    const s1 = 0.86 - ((0.86 - ARENA) * (k + 1)) / SEATS;
    const y = seatTop - ((seatTop - podium) * (k + 1)) / SEATS;
    const r0 = inner(s0);
    const r1 = inner(s1);
    for (let i = 0; i < bays; i++) {
      const m = lerp(r0.at[i], r0.at[(i + 1) % bays], 0.5);
      if (!standing(m.x - cx, m.y - cy) || Math.abs(Math.atan2(-(m.y - cy), m.x - cx) - Math.PI / 2) > 0.5) continue;
      const j = (i + 1) % bays;
      const v = (p: P): V3 => [p.x, y, p.y];
      quad(out, v(r0.at[i]), v(r0.at[j]), v(r1.at[j]), v(r1.at[i]), [0, 1, 0]);
      const stepFront = (p: P, yy: number): V3 => [p.x, yy, p.y];
      quad(
        out,
        stepFront(r1.at[i], y),
        stepFront(r1.at[j], y),
        stepFront(r1.at[j], y - (seatTop - podium) / SEATS),
        stepFront(r1.at[i], y - (seatTop - podium) / SEATS),
        [r1.inward[i].x, 0, r1.inward[i].y],
      );
    }
  }

  // The arena's podium wall, and the hypogeum it once floored over.
  for (let i = 0; i < bays; i++) {
    const j = (i + 1) % bays;
    slab(out, arenaRing.at[i], arenaRing.at[j], lerp(arenaRing.inward[i], arenaRing.inward[j], 0.5), 0.8, 0, podium, false);
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of arenaRing.at) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const ax = (maxX - minX) / 2;
  const ay = (maxY - minY) / 2;
  const deep = podium * 0.85;
  // Walls along the long axis, inside the arena's ellipse; the middle one is the corridor's.
  for (const off of [-0.66, -0.42, -0.18, -0.06, 0.06, 0.18, 0.42, 0.66]) {
    const y = cy + off * ay;
    const reach = ax * Math.sqrt(Math.max(0, 1 - off * off)) * 0.92;
    slab(out, { x: cx - reach, y }, { x: cx + reach, y }, { x: 0, y: 1 }, 0.7, 0, deep, true);
  }
  // Cross walls every few metres, short of the middle corridor.
  for (let x = -0.85; x <= 0.85; x += 0.17) {
    const reach = ay * Math.sqrt(Math.max(0, 1 - x * x)) * 0.9;
    slab(out, { x: cx + x * ax, y: cy - reach }, { x: cx + x * ax, y: cy - 0.08 * ay }, { x: 1, y: 0 }, 0.6, 0, deep * 0.9, true);
    slab(out, { x: cx + x * ax, y: cy + 0.08 * ay }, { x: cx + x * ax, y: cy + reach }, { x: 1, y: 0 }, 0.6, 0, deep * 0.9, true);
  }
  // A stretch of floor relaid over the east end.
  const floorEdge = cx + ax * 0.55;
  const fl: P[] = [];
  for (let k = 0; k <= 12; k++) {
    const t = -Math.PI / 2 + (Math.PI * k) / 12;
    fl.push({ x: cx + Math.cos(t) * ax * 0.97, y: cy + Math.sin(t) * ay * 0.97 });
  }
  const v = (p: P): V3 => [p.x, deep + 0.05, p.y];
  for (let k = 0; k < fl.length - 1; k++) {
    const a = fl[k];
    const b = fl[k + 1];
    if (a.x < floorEdge && b.x < floorEdge) continue;
    const ea = { x: Math.max(floorEdge, a.x), y: a.y };
    const eb = { x: Math.max(floorEdge, b.x), y: b.y };
    quad(out, v({ x: floorEdge, y: ea.y }), v(ea), v(eb), v({ x: floorEdge, y: eb.y }), [0, 1, 0]);
  }
}
