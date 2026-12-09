// Low-poly meshes: building them and drawing them through the isometric
// view with flat shading. A mesh is a list of faces; each face has its
// vertices, a normal pointing out of the model, a colour role (resolved
// against the palette when drawn) and flags: e = emissive (not shaded),
// ds = double sided.

export class MeshBuilder {
  constructor() {
    this.faces = [];
  }

  // poly adds a face. center (optional) is a point inside the part; the
  // face is flipped if its normal points towards it.
  poly(pts, role, center, flags = {}) {
    const v = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => { v[i * 3] = p[0]; v[i * 3 + 1] = p[1]; v[i * 3 + 2] = p[2]; });
    let n = newell(v);
    if (center) {
      const c = centroid(v);
      if ((c[0] - center[0]) * n[0] + (c[1] - center[1]) * n[1] + (c[2] - center[2]) * n[2] < 0) {
        const r = new Float32Array(v.length);
        const k = pts.length;
        for (let i = 0; i < k; i++) { r[i * 3] = v[(k - 1 - i) * 3]; r[i * 3 + 1] = v[(k - 1 - i) * 3 + 1]; r[i * 3 + 2] = v[(k - 1 - i) * 3 + 2]; }
        v.set(r);
        n = [-n[0], -n[1], -n[2]];
      }
    }
    this.faces.push({ v, n, role, e: !!flags.e, ds: !!flags.ds });
    return this;
  }

  box(x0, y0, z0, x1, y1, z1, role, flags = {}) {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const r = flags.roles || {};
    const P = (x, y, z) => [x, y, z];
    this.poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], r.top || role, c, flags);
    if (!flags.noBottom) this.poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], r.bottom || role, c, flags);
    this.poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], r.back || role, c, flags);
    this.poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], r.front || role, c, flags);
    this.poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], r.left || role, c, flags);
    this.poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], r.right || role, c, flags);
    return this;
  }

  // cyl adds a vertical frustum around (cx, cy) from z0 (radius r0) to z1
  // (radius r1) with n sides and caps.
  cyl(cx, cy, z0, z1, r0, r1, n, role, flags = {}) {
    const c = [cx, cy, (z0 + z1) / 2];
    const a0 = flags.rot || Math.PI / n;
    const ring = (z, r) => Array.from({ length: n }, (_, i) => {
      const a = a0 + (i / n) * Math.PI * 2;
      return [cx + Math.sin(a) * r, cy + Math.cos(a) * r, z];
    });
    const lo = ring(z0, r0);
    const hi = ring(z1, r1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const pts = r1 > 0.0001 ? [lo[i], lo[j], hi[j], hi[i]] : [lo[i], lo[j], hi[i]];
      this.poly(pts, flags.side ? flags.side(i) : role, c, flags);
    }
    if (r1 > 0.0001 && !flags.noTop) this.poly(hi, flags.top || role, c, flags);
    if (!flags.noBottom) this.poly(lo, flags.bottom || role, c, flags);
    return this;
  }

  // loft joins rings of points (same count) along a path; rings[i] is a
  // list of [x, y, z]. The ends are closed (a single point ring makes a
  // cone tip).
  loft(rings, role, center, flags = {}) {
    for (let k = 0; k + 1 < rings.length; k++) {
      const a = rings[k];
      const b = rings[k + 1];
      const n = Math.max(a.length, b.length);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const pts = [];
        if (a.length === 1) pts.push(a[0], b[j], b[i]);
        else if (b.length === 1) pts.push(a[i], a[j], b[0]);
        else pts.push(a[i], a[j], b[j], b[i]);
        this.poly(pts, flags.roleAt ? flags.roleAt(k, i) : role, center, flags);
      }
    }
    if (!flags.open) {
      if (rings[0].length > 2) this.poly(rings[0], flags.capRole || role, center, flags);
      const l = rings[rings.length - 1];
      if (l.length > 2) this.poly(l, flags.capRole || role, center, flags);
    }
    return this;
  }

  // ico adds a (possibly distorted) icosahedron.
  ico(cx, cy, cz, r, role, noise = null, flags = {}) {
    const t = (1 + Math.sqrt(5)) / 2;
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map((p, i) => {
        const l = Math.hypot(...p);
        const k = (noise ? noise(i) : 1) * r / l;
        return [cx + p[0] * k, cy + p[1] * k, cz + p[2] * k];
      });
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    F.forEach((f, i) => this.poly(f.map((k) => V[k]), typeof role === 'function' ? role(i) : role, [cx, cy, cz], flags));
    return this;
  }

  build() {
    let r = 0;
    for (const f of this.faces) for (let i = 0; i < f.v.length; i += 3) r = Math.max(r, Math.hypot(f.v[i], f.v[i + 1], f.v[i + 2]));
    return { faces: this.faces, r };
  }
}

function newell(v) {
  let x = 0, y = 0, z = 0;
  const n = v.length / 3;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = v[i * 3], ay = v[i * 3 + 1], az = v[i * 3 + 2];
    const bx = v[j * 3], by = v[j * 3 + 1], bz = v[j * 3 + 2];
    x += (ay - by) * (az + bz);
    y += (az - bz) * (ax + bx);
    z += (ax - bx) * (ay + by);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function centroid(v) {
  const n = v.length / 3;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) { x += v[i * 3]; y += v[i * 3 + 1]; z += v[i * 3 + 2]; }
  return [x / n, y / n, z / n];
}

// --- colours ----------------------------------------------------------------

const rgbCache = new Map();
export function rgb(hex) {
  let c = rgbCache.get(hex);
  if (c) return c;
  if (Array.isArray(hex)) return hex;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, c);
  return c;
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const shadeCache = new Map();
// shade returns a css colour for colour c (rgb array) at brightness k
// (quantised so that strings are reused).
export function shade(c, k) {
  const q = Math.max(0, Math.min(63, Math.round(k * 32)));
  const key = (c[0] << 16 | c[1] << 8 | c[2]) * 64 + q;
  let s = shadeCache.get(key);
  if (!s) {
    const f = q / 32;
    const r = Math.min(255, Math.round(c[0] * f + Math.max(0, f - 1) * 90));
    const g = Math.min(255, Math.round(c[1] * f + Math.max(0, f - 1) * 90));
    const b = Math.min(255, Math.round(c[2] * f + Math.max(0, f - 1) * 90));
    s = `rgb(${r},${g},${b})`;
    if (shadeCache.size > 20000) shadeCache.clear();
    shadeCache.set(key, s);
  }
  return s;
}

// light direction (from the surface towards the light)
export const LIGHT = (() => {
  const v = [0.3, -0.62, 0.9];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();
export const AMBIENT = 0.38;
export const DIFFUSE = 0.78;

// --- drawing ------------------------------------------------------------------

const scratch = [];
let scratchN = 0;
function slot() {
  if (scratchN >= scratch.length) scratch.push({ pts: new Float32Array(24), n: 0, d: 0, col: '', e: false });
  return scratch[scratchN++];
}

// drawMesh draws mesh m at world position (x, y, z).
// o: {yaw, pitch, roll, scale, flash, alpha, color(role) -> rgb, stroke}
export function drawMesh(ctx, view, m, x, y, z, o) {
  const s = o.scale || 1;
  const cyw = Math.cos(o.yaw || 0), syw = Math.sin(o.yaw || 0);
  const cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0);
  const cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0);
  // R = Rz(yaw) * Rx(pitch) * Ry(roll)
  // Ry(roll): x' = x cr + z sr; z' = -x sr + z cr
  // Rx(pitch): y' = y cp - z sp; z' = y sp + z cp
  // Rz(yaw): x' = x cyw + y syw; y' = -x syw + y cyw
  const R = mat(cyw, syw, cp, sp, cr, sr);
  const v = view.v;
  const S = view.S;
  const ax = view.ax, ay = view.ay;
  const Lx = view.Lx, Ly = view.Ly, Fx = view.Fx, Fy = view.Fy, Zh = view.Zh;
  const cy0 = view.camY;
  const flash = o.flash || 0;
  scratchN = 0;
  const faces = m.faces;
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    let nx = R[0] * f.n[0] + R[1] * f.n[1] + R[2] * f.n[2];
    let ny = R[3] * f.n[0] + R[4] * f.n[1] + R[5] * f.n[2];
    let nz = R[6] * f.n[0] + R[7] * f.n[1] + R[8] * f.n[2];
    let vis = nx * v[0] + ny * v[1] + nz * v[2];
    if (vis <= 0) {
      if (!f.ds) continue;
      nx = -nx; ny = -ny; nz = -nz; vis = -vis;
    }
    const sl = slot();
    const fv = f.v;
    const k = fv.length / 3;
    if (sl.pts.length < k * 2) sl.pts = new Float32Array(k * 2);
    let dsum = 0;
    for (let i = 0; i < k; i++) {
      const lx = fv[i * 3] * s, ly = fv[i * 3 + 1] * s, lz = fv[i * 3 + 2] * s;
      const wx = x + R[0] * lx + R[1] * ly + R[2] * lz;
      const wy = y + R[3] * lx + R[4] * ly + R[5] * lz;
      const wz = z + R[6] * lx + R[7] * ly + R[8] * lz;
      sl.pts[i * 2] = ax + (Lx * wx + Fx * (wy - cy0)) * S;
      sl.pts[i * 2 + 1] = ay + (Ly * wx + Fy * (wy - cy0) - Zh * wz) * S;
      dsum += wx * v[0] + wy * v[1] + wz * v[2];
    }
    sl.n = k;
    sl.d = dsum / k;
    let c = o.color(f.role);
    let b;
    if (f.e) b = 1.05;
    else {
      const l = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      b = AMBIENT + DIFFUSE * Math.max(0, l) + 0.12 * Math.max(0, nz);
    }
    if (flash > 0) { c = mix(c, [255, 255, 255], Math.min(1, flash)); b = Math.max(b, 1); }
    sl.col = shade(c, b);
    sl.e = f.e;
  }
  const list = scratch.slice(0, scratchN).sort((a, b) => a.d - b.d);
  if (o.alpha !== undefined && o.alpha < 1) ctx.globalAlpha = o.alpha;
  const stroke = o.stroke !== false;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.75;
  for (const sl of list) {
    ctx.beginPath();
    ctx.moveTo(sl.pts[0], sl.pts[1]);
    for (let i = 1; i < sl.n; i++) ctx.lineTo(sl.pts[i * 2], sl.pts[i * 2 + 1]);
    ctx.closePath();
    ctx.fillStyle = sl.col;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = sl.col;
      ctx.stroke();
    }
  }
  if (o.alpha !== undefined && o.alpha < 1) ctx.globalAlpha = 1;
}

function mat(cyw, syw, cp, sp, cr, sr) {
  // roll (about y)
  const A = [cr, 0, sr, 0, 1, 0, -sr, 0, cr];
  // pitch (about x)
  const B = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  // yaw (about z)
  const C = [cyw, syw, 0, -syw, cyw, 0, 0, 0, 1];
  return mul(C, mul(B, A));
}

function mul(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
