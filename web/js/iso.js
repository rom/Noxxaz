// The isometric view: projection of world coordinates to the screen, and
// the depth ordering of everything that is drawn.
//
// World axes: x lateral, y forward (flight direction), z up. On screen the
// forward axis F points up and to the right, the lateral axis L down and to
// the right, and z straight up. The angles adapt to the shape of the
// screen: wide screens get the classic 2:1 look, tall phone screens turn
// the forward axis upwards so that more of the course ahead is visible.

import { W } from './world.js';

export class View {
  constructor() {
    this.w = 1;
    this.h = 1;
    this.S = 40;
    this.Lx = 0.866; this.Ly = 0.5;
    this.Fx = 0.866; this.Fy = -0.5;
    this.Zh = 1;
    this.ax = 0; this.ay = 0;
    this.camY = 0;
    this.v = [0.57, -0.57, 0.57];
  }

  // resize sets the projection for a viewport of w x h CSS pixels.
  // bottomPad keeps the near part of the course clear of the bottom edge
  // (the touch controls sit there).
  resize(w, h, hudTop = 0, bottomPad = 0) {
    this.w = w;
    this.h = h;
    const aspect = w / h;
    const t = Math.max(0, Math.min(1, (aspect - 0.55) / (1.35 - 0.55)));
    const fa = (62 - 32 * t) * Math.PI / 180; // forward axis angle above the horizontal
    const la = (18 + 10 * t) * Math.PI / 180; // lateral axis angle below the horizontal
    this.Fx = Math.cos(fa); this.Fy = -Math.sin(fa);
    this.Lx = Math.cos(la); this.Ly = Math.sin(la);
    this.Zh = 0.95;
    // fit the near part of the course: x in [-0.5, W+0.5], y in [-4, 7],
    // z in [0, 8.6]
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const x of [-0.5, W + 0.5]) for (const y of [-3, 11 + (1 - t) * 7]) for (const z of [0, 8.6]) {
      const sx = this.Lx * x + this.Fx * y;
      const sy = this.Ly * x + this.Fy * y - this.Zh * z;
      minx = Math.min(minx, sx); maxx = Math.max(maxx, sx);
      miny = Math.min(miny, sy); maxy = Math.max(maxy, sy);
    }
    const availH = h - hudTop - bottomPad;
    this.S = Math.min((w * 0.97) / (maxx - minx), (availH * 0.95) / (maxy - miny));
    // left edge of the fit box at the left margin, its bottom at the bottom
    this.ax = (w - (maxx - minx) * this.S) * 0.12 - minx * this.S;
    if (aspect < 1) this.ax = (w - (maxx - minx) * this.S) / 2 - minx * this.S;
    this.ay = h - h * 0.02 - bottomPad - maxy * this.S;
    const a = this.Fx, b = -this.Lx, c = (this.Ly * this.Fx - this.Fy * this.Lx) / this.Zh;
    const l = Math.hypot(a, b, c);
    this.v = [a / l, b / l, c / l];
  }

  sx(x, y) { return this.ax + (this.Lx * x + this.Fx * (y - this.camY)) * this.S; }
  sy(x, y, z) { return this.ay + (this.Ly * x + this.Fy * (y - this.camY) - this.Zh * z) * this.S; }

  // depth grows towards the viewer
  depth(x, y, z) { return this.v[0] * x + this.v[1] * y + this.v[2] * z; }

  // rect computes the screen bounds of a world box into o.
  rect(o) {
    const S = this.S;
    const cy = this.camY;
    o.rx0 = this.ax + (this.Lx * o.x0 + this.Fx * (o.y0 - cy)) * S;
    o.rx1 = this.ax + (this.Lx * o.x1 + this.Fx * (o.y1 - cy)) * S;
    o.ry0 = this.ay + (this.Ly * o.x0 + this.Fy * (o.y1 - cy) - this.Zh * o.z1) * S;
    o.ry1 = this.ay + (this.Ly * o.x1 + this.Fy * (o.y0 - cy) - this.Zh * o.z0) * S;
    return o;
  }

  // yRange returns the forward range [y0, y1] that can appear on screen.
  yRange() {
    const S = this.S;
    let hi = -Infinity;
    let lo = Infinity;
    for (const x of [-1.5, W + 1.5]) {
      const right = ((this.w - this.ax) / S - this.Lx * x) / this.Fx;
      const top = ((0 - this.ay) / S - this.Ly * x) / this.Fy;
      hi = Math.max(hi, Math.min(right, top));
      const left = ((0 - this.ax) / S - this.Lx * x) / this.Fx;
      const bottom = ((this.h - this.ay) / S - this.Ly * x + this.Zh * 9) / this.Fy;
      lo = Math.min(lo, Math.max(left, bottom));
    }
    return [this.camY + Math.max(lo - 2, -14), this.camY + Math.min(hi + 2, 80)];
  }
}

// behind reports whether box a must be drawn before box b (a is farther
// from the viewer). Valid for boxes whose screen rectangles overlap: then
// every separating axis gives the same answer.
export function behind(a, b) {
  if (a.x1 <= b.x0) return true; // b is nearer along +x
  if (b.x1 <= a.x0) return false;
  if (a.y0 >= b.y1) return true; // a is farther along +y
  if (b.y0 >= a.y1) return false;
  if (a.z1 <= b.z0) return true; // b is on top
  if (b.z1 <= a.z0) return false;
  // intersecting boxes: compare the centres along the view direction
  return (a.x0 + a.x1) - (a.y0 + a.y1) + (a.z0 + a.z1) < (b.x0 + b.x1) - (b.y0 + b.y1) + (b.z0 + b.z1);
}

// depthSort orders items (boxes with screen rects, see View.rect) back to
// front with a topological sort over the "is behind" relation of
// overlapping pairs.
export function depthSort(items) {
  const n = items.length;
  // sort by a rough key first: the result is stable and cycles resolve
  // sensibly
  for (const it of items) it.key = it.x0 + it.x1 - it.y0 - it.y1 + it.z0 + it.z1;
  items.sort((a, b) => a.key - b.key);
  const deps = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = items[i];
    a.idx = i;
    a.mark = 0;
    deps[i] = null;
  }
  for (let i = 0; i < n; i++) {
    const a = items[i];
    for (let j = i + 1; j < n; j++) {
      const b = items[j];
      if (a.rx1 <= b.rx0 || b.rx1 <= a.rx0 || a.ry1 <= b.ry0 || b.ry1 <= a.ry0) continue;
      if (behind(a, b)) (deps[j] || (deps[j] = [])).push(a);
      else (deps[i] || (deps[i] = [])).push(b);
    }
  }
  const out = [];
  const visit = (it) => {
    if (it.mark === 2) return;
    if (it.mark === 1) return; // cycle: break it here
    it.mark = 1;
    const d = deps[it.idx];
    if (d) for (const x of d) visit(x);
    it.mark = 2;
    out.push(it);
  };
  for (let i = 0; i < n; i++) visit(items[i]);
  return out;
}
