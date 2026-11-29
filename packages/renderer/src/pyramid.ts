/**
 * An Egyptian pyramid, drawn after the Great Pyramid of Giza as it stands.
 *
 * It was four smooth faces to a point in one flat colour: from the game's camera, a
 * cardboard tent (a playtest report: improve the wonders, the Great Pyramid of Giza for
 * example). The casing that made it smooth was stripped centuries ago, so it is drawn as
 * it stands now:
 *
 * - Courses: steps of bare core masonry, thinner towards the top and drawn about twice the
 *   real 1.5 m, so they still read as steps from the camera; each a little uneven.
 * - Worn arrises: every course has its corners broken back by a different amount, and now
 *   and then by a lot, so the four ridges run ragged.
 * - The top is gone: the last 6% of the height went with the capstone, leaving a small
 *   platform with a few loose blocks and a mast marking where the apex was.
 * - The north face has its entrance, a dark doorway under a gable of leaning slabs, and
 *   below it the hole robbers forced in.
 * - Round the foot, a skirt of sand and spoil and blocks fallen off the faces, more of
 *   them below the corners.
 *
 * A small pyramid (under 35 m: a queen's pyramid, a glass roof drawn as one) keeps the
 * smooth faces; this is for the great ones.
 */

import { latticeFrame } from "@afterfall/world";

export interface Out {
  pos: number[];
  nrm: number[];
  uv: number[];
}

type P = { x: number; y: number };
type V3 = [number, number, number];

/** How much taller the pyramid was with its capstone: Khufu's 146.6 m against 138.5. */
const LOST_APEX = 1.06;
/** Below this height a pyramid is drawn smooth. */
export const COURSED_FROM = 35;

/** A stable hash of two integers to [0, 1). */
function rnd(i: number, k: number): number {
  let t = (Math.imul(i + 1, 374761393) + Math.imul(k + 1, 668265263)) >>> 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177) >>> 0;
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

/** One flat quad or triangle, wound to face along `hint`. UV in metres over three. */
function face(out: Out, pts: V3[], hint: V3): void {
  const [a, b, c] = pts;
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = n.map((v) => v / l);
  let order = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
    n = n.map((v) => -v);
    order = pts.length === 4 ? [0, 2, 1, 0, 3, 2] : [0, 2, 1];
  }
  const flat = Math.abs(n[1]) > 0.7;
  for (const k of order) {
    const p = pts[k];
    out.pos.push(p[0], p[1], p[2]);
    out.nrm.push(n[0], n[1], n[2]);
    out.uv.push(flat ? p[0] / 3 : (p[0] + p[2]) / 3, flat ? p[2] / 3 : p[1] / 3);
  }
}

/** A box turned by `angle`, standing from y0 to y1, its half sizes `hw` by `hd`. */
function box(out: Out, c: P, angle: number, hw: number, hd: number, y0: number, y1: number): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const at = (u: number, v: number, y: number): V3 => [c.x + ca * u - sa * v, y, c.y + sa * u + ca * v];
  const corners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  for (let i = 0; i < 4; i++) {
    const [u0, v0] = corners[i];
    const [u1, v1] = corners[(i + 1) % 4];
    const mu = (u0 + u1) / 2;
    const mv = (v0 + v1) / 2;
    face(out, [at(u0, v0, y0), at(u1, v1, y0), at(u1, v1, y1), at(u0, v0, y1)], [ca * mu - sa * mv, 0, sa * mu + ca * mv]);
  }
  face(
    out,
    corners.map(([u, v]) => at(u, v, y1)),
    [0, 1, 0],
  );
}

export function greatPyramid(poly: P[], h: number, out: Out, dark: Out): void {
  const f = latticeFrame(poly);
  const top = h * LOST_APEX;
  const scale = Math.min(1.2, Math.max(0.45, h / 139));
  // A point of the pyramid in its own frame: u along its long side, v across, from the centre.
  const at = (u: number, v: number, y: number): V3 => [f.centre.x + f.u.x * u + f.v.x * v, y, f.centre.y + f.u.y * u + f.v.y * v];
  const dir = (u: number, v: number): V3 => [f.u.x * u + f.v.x * v, 0, f.u.y * u + f.v.y * v];
  const shrink = (y: number) => Math.max(0, 1 - y / top);

  // The courses' heights, from about 2.6 m at the foot to 1.4 near the top.
  const levels = [0];
  for (let i = 0; levels[levels.length - 1] < h; i++) {
    const y = levels[levels.length - 1];
    levels.push(y + (2.6 - 1.2 * (y / h)) * (0.8 + 0.4 * rnd(i, 1)) * Math.max(0.6, scale));
  }
  levels[levels.length - 1] = h;

  // Each course's outline: the rectangle at its foot with every corner broken back.
  const CORNERS: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const outline = (i: number, y: number): [number, number][] => {
    const a = f.a * shrink(y);
    const b = f.b * shrink(y);
    const pts: [number, number][] = [];
    for (let c = 0; c < 4; c++) {
      const [su, sv] = CORNERS[c];
      const big = rnd(i, 10 + c) < 0.1;
      const wear = Math.min(Math.min(a, b) * 0.3, (0.4 + rnd(i, 20 + c) * 2.2 + (big ? 3 + rnd(i, 30 + c) * 3 : 0)) * scale);
      // In from the corner along the edge before it, then along the edge after it.
      const alongV = c % 2 === 0;
      const p1: [number, number] = alongV ? [su * a, sv * (b - wear)] : [su * (a - wear), sv * b];
      const p2: [number, number] = alongV ? [su * (a - wear), sv * b] : [su * a, sv * (b - wear)];
      pts.push(p1, p2);
    }
    return pts;
  };

  let below: [number, number][] | null = null;
  for (let i = 0; i < levels.length - 1; i++) {
    const y0 = levels[i];
    const y1 = levels[i + 1];
    const ring = outline(i, y0);
    // The tread of the course below, from its front back to this course's foot.
    if (below) {
      for (let k = 0; k < ring.length; k++) {
        const j = (k + 1) % ring.length;
        face(out, [at(...below[k], y0), at(...below[j], y0), at(...ring[j], y0), at(...ring[k], y0)], [0, 1, 0]);
      }
    }
    // The course's front.
    for (let k = 0; k < ring.length; k++) {
      const j = (k + 1) % ring.length;
      const [u0, v0] = ring[k];
      const [u1, v1] = ring[j];
      face(out, [at(u0, v0, y0), at(u1, v1, y0), at(u1, v1, y1), at(u0, v0, y1)], dir((u0 + u1) / 2, (v0 + v1) / 2));
    }
    below = ring;
  }
  // The platform where the capstone was.
  if (below) {
    const ring = below;
    for (let k = 0; k < ring.length; k++) {
      const j = (k + 1) % ring.length;
      face(out, [at(0, 0, h), at(...ring[k], h), at(...ring[j], h)], [0, 1, 0]);
    }
    const a = f.a * shrink(h);
    // A few loose blocks on it, and the mast that marks the lost apex.
    for (let k = 0; k < 3; k++) {
      const s = (0.8 + rnd(k, 40) * 0.8) * scale;
      box(
        out,
        { x: at((rnd(k, 41) - 0.5) * a, (rnd(k, 42) - 0.5) * a, 0)[0], y: at((rnd(k, 41) - 0.5) * a, (rnd(k, 42) - 0.5) * a, 0)[2] },
        rnd(k, 43) * 3,
        s,
        s * 0.7,
        h,
        h + s,
      );
    }
    const mast = 0.15 * scale;
    const c = at(0, 0, 0);
    box(out, { x: c[0], y: c[2] }, 0, mast, mast, h, top + 1);
  }

  // The entrance, on the face that looks most nearly north (map -y).
  const faces: { n: P; half: number; side: P; span: number; su: number; sv: number }[] = [
    { n: f.u, half: f.a, side: f.v, span: f.b, su: 1, sv: 0 },
    { n: { x: -f.u.x, y: -f.u.y }, half: f.a, side: f.v, span: f.b, su: -1, sv: 0 },
    { n: f.v, half: f.b, side: f.u, span: f.a, su: 0, sv: 1 },
    { n: { x: -f.v.x, y: -f.v.y }, half: f.b, side: f.u, span: f.a, su: 0, sv: -1 },
  ];
  const north = faces.reduce((m, q) => (q.n.y < m.n.y ? q : m));
  const doorway = (y: number, offset: number, w: number, tall: number, gable: boolean) => {
    // On the front of the course at that height, a hand's breadth proud of it.
    const d = north.half * shrink(y) + 0.06;
    const p = (s: number, yy: number, out = 0): V3 => {
      const u = north.su * (d + out) + (north.sv !== 0 ? s : 0);
      const v = north.sv * (d + out) + (north.su !== 0 ? s : 0);
      return at(u, v, yy);
    };
    const n: V3 = [north.n.x, 0, north.n.y];
    face(dark, [p(offset - w / 2, y), p(offset + w / 2, y), p(offset + w / 2, y + tall), p(offset - w / 2, y + tall)], n);
    if (!gable) return;
    // The gable: two great slabs leaning together over the doorway, standing out from the face.
    const g = w * 1.6;
    const apex = y + tall + g * 0.75;
    face(dark, [p(offset - w / 2, y + tall), p(offset + w / 2, y + tall), p(offset, y + tall + w * 0.45)], n);
    for (const s of [-1, 1]) {
      const foot = offset + s * g;
      const footY = y + tall - 0.3;
      face(out, [p(foot, footY, 1.2), p(offset, apex, 1.2), p(offset, apex, 0), p(foot, footY, 0)], [north.n.x, 1, north.n.y]);
      face(out, [p(foot, footY, 1.2), p(offset, apex, 1.2), p(offset, apex - 0.9 * scale, 1.2), p(foot + -s * 0.9 * scale, footY, 1.2)], n);
    }
  };
  // The original entrance 17 m up and 7 m east of the middle; the robbers' tunnel below it.
  const east = north.sv !== 0 ? Math.sign(f.u.x) || 1 : Math.sign(f.v.x) || 1;
  doorway(h * 0.122, east * 7 * scale, 2.4 * scale, 2.8 * scale, true);
  doorway(h * 0.05, east * 1.5 * scale, 3.2 * scale, 3.4 * scale, false);

  // Round the foot: a skirt of sand and spoil, uneven, and blocks fallen off the faces.
  const SEG = 14;
  for (const q of faces) {
    for (let k = 0; k < SEG; k++) {
      const s0 = -q.span + (2 * q.span * k) / SEG;
      const s1 = -q.span + (2 * q.span * (k + 1)) / SEG;
      const key = (q.su + 2) * 10 + (q.sv + 2);
      const hgt = (s: number, m: number) => (0.6 + rnd(key * 100 + m, 50) * 1.6) * scale * (1 + 0.8 * (Math.abs(s) / q.span) ** 4);
      const reach = (m: number) => (4 + rnd(key * 100 + m, 51) * 6) * scale;
      const p = (s: number, off: number, y: number): V3 => {
        const u = q.su * (q.half + off) + (q.sv !== 0 ? s : 0);
        const v = q.sv * (q.half + off) + (q.su !== 0 ? s : 0);
        return at(u, v, y);
      };
      face(out, [p(s0, reach(k), 0), p(s1, reach(k + 1), 0), p(s1, -0.5, hgt(s1, k + 1)), p(s0, -0.5, hgt(s0, k))], [q.n.x, 1, q.n.y]);
    }
    for (let k = 0; k < 16; k++) {
      // Biased towards the corners, where the faces gave most.
      const t = rnd(k, 60 + q.su * 3 + q.sv * 7);
      const s = Math.sign(t - 0.5) * Math.sqrt(Math.abs(t - 0.5) * 2) * q.span;
      const off = (1 + rnd(k, 61 + q.su * 3 + q.sv * 7) * 9) * scale;
      const u = q.su * (q.half + off) + (q.sv !== 0 ? s : 0);
      const v = q.sv * (q.half + off) + (q.su !== 0 ? s : 0);
      const c = at(u, v, 0);
      const size = (0.5 + rnd(k, 62 + q.su * 3 + q.sv * 7) * 0.9) * scale;
      box(out, { x: c[0], y: c[2] }, rnd(k, 63) * 3, size, size * 0.7, 0, size * 1.3);
    }
  }
}
