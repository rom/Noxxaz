// The models of the game, built once from simple parts. Every model faces
// +y (its nose points along the flight direction); enemies are drawn with
// a yaw of pi to face the player. Units are world units; z = 0 is the
// base of the model.

import { MeshBuilder } from './mesh.js';
import { rng } from './rng.js';

const cache = new Map();
function once(key, f) {
  let m = cache.get(key);
  if (!m) cache.set(key, (m = f()));
  return m;
}

// the player's ship, centred on its own origin (z = 0 is its middle)
export function shipMesh() {
  return once('ship', () => {
    const b = new MeshBuilder();
    const C = [0, 0, 0];
    const ring = (y, w, h, zc = 0) => [[-w, y, zc], [-w * 0.6, y, zc + h], [w * 0.6, y, zc + h], [w, y, zc], [w * 0.6, y, zc - h * 0.8], [-w * 0.6, y, zc - h * 0.8]];
    b.loft([ring(-0.78, 0.24, 0.17), ring(-0.35, 0.3, 0.22), ring(0.25, 0.22, 0.18), ring(0.62, 0.11, 0.1, -0.02), [[0, 0.95, -0.04]]], 'hull', C,
      { roleAt: (k, i) => (i === 1 || i === 2 ? (k === 1 ? 'hull' : 'hull') : i >= 4 ? 'hull2' : 'hull') });
    // canopy
    b.loft([[[-0.13, -0.2, 0.19], [0, -0.22, 0.3], [0.13, -0.2, 0.19]], [[-0.1, 0.18, 0.16], [0, 0.18, 0.27], [0.1, 0.18, 0.16]], [[0, 0.45, 0.13]]], 'glass', [0, 0, 0.1]);
    // wings (thin slabs)
    for (const sx of [-1, 1]) {
      const wc = [sx * 0.45, -0.25, 0];
      b.poly([[sx * 0.2, 0.25, 0.02], [sx * 0.86, -0.5, -0.02], [sx * 0.86, -0.66, -0.02], [sx * 0.22, -0.62, 0.02]], 'hull', [wc[0], wc[1], -1]);
      b.poly([[sx * 0.2, 0.25, -0.05], [sx * 0.86, -0.5, -0.07], [sx * 0.86, -0.66, -0.07], [sx * 0.22, -0.62, -0.05]], 'hull2', [wc[0], wc[1], 1]);
      b.poly([[sx * 0.86, -0.5, -0.02], [sx * 0.86, -0.66, -0.02], [sx * 0.86, -0.66, -0.07], [sx * 0.86, -0.5, -0.07]], 'hull2', wc);
      b.poly([[sx * 0.86, -0.66, -0.02], [sx * 0.22, -0.62, 0.02], [sx * 0.22, -0.62, -0.05], [sx * 0.86, -0.66, -0.07]], 'dark', wc);
      // wing stripe
      b.poly([[sx * 0.5, -0.12, 0.012], [sx * 0.62, -0.28, 0.005], [sx * 0.62, -0.4, 0.005], [sx * 0.5, -0.27, 0.012]], 'accent', [sx * 0.55, -0.27, -1]);
      // wing tip cannon
      b.box(sx * 0.82, -0.62, -0.08, sx * 0.9, 0.05, 0.0, 'metal');
      // tail fin
      b.poly([[sx * 0.16, -0.45, 0.12], [sx * 0.28, -0.8, 0.5], [sx * 0.3, -0.92, 0.5], [sx * 0.2, -0.8, 0.12]], 'hull2', null, { ds: true });
      // engine pod
      b.box(sx * 0.1, -0.88, -0.16, sx * 0.3, -0.5, 0.06, 'dark', { roles: { back: 'engine' } });
    }
    return b.build();
  });
}

// enemy space fighter (forward swept wings), centred on its origin
export function fighterMesh() {
  return once('fighter', () => {
    const b = new MeshBuilder();
    const C = [0, 0, 0];
    const ring = (y, w, h) => [[-w, y, 0], [0, y, h], [w, y, 0], [0, y, -h * 0.7]];
    b.loft([ring(-0.7, 0.2, 0.2), ring(-0.1, 0.26, 0.26), ring(0.45, 0.14, 0.14), [[0, 0.85, 0]]], 'enemy', C, { roleAt: (k, i) => (i === 3 || i === 2 ? 'enemy' : 'enemy') });
    for (const sx of [-1, 1]) {
      b.poly([[sx * 0.2, -0.5, 0], [sx * 0.85, 0.05, 0], [sx * 0.95, -0.05, 0], [sx * 0.25, -0.75, 0]], 'enemy2', null, { ds: true });
      b.poly([[sx * 0.85, 0.05, 0], [sx * 0.95, 0.45, 0.02], [sx * 0.95, -0.05, 0]], 'dark', null, { ds: true });
      b.poly([[sx * 0.12, -0.55, 0.1], [sx * 0.15, -0.8, 0.42], [sx * 0.17, -0.7, 0.1]], 'enemy2', null, { ds: true });
      b.box(sx * 0.1, -0.78, -0.08, sx * 0.26, -0.6, 0.08, 'dark', { roles: { back: 'glow' } });
    }
    b.loft([[[-0.09, -0.1, 0.2], [0, -0.1, 0.3], [0.09, -0.1, 0.2]], [[0, 0.35, 0.12]]], 'glass', [0, 0, 0]);
    return b.build();
  });
}

export function droneMesh() {
  return once('drone', () => {
    const b = new MeshBuilder();
    const c = [0, 0, 0];
    const t = 0.5;
    const P = [[0, 0, t], [t, 0, 0], [0, t, 0], [-t, 0, 0], [0, -t, 0], [0, 0, -t]];
    const F = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]];
    F.forEach((f, i) => b.poly(f.map((k) => P[k]), i % 2 ? 'enemy' : 'enemy2', c));
    // ring
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const r0 = 0.6, r1 = 0.75;
      b.poly([[Math.sin(a0) * r0, Math.cos(a0) * r0, 0], [Math.sin(a1) * r0, Math.cos(a1) * r0, 0], [Math.sin(a1) * r1, Math.cos(a1) * r1, 0], [Math.sin(a0) * r1, Math.cos(a0) * r1, 0]], i % 2 ? 'dark' : 'metal', null, { ds: true });
    }
    b.box(-0.08, 0.38, -0.08, 0.08, 0.55, 0.08, 'glow', { e: true });
    return b.build();
  });
}

export function mineMesh() {
  return once('mine', () => {
    const b = new MeshBuilder();
    b.ico(0, 0, 0, 0.36, (i) => (i % 3 ? 'dark' : 'enemy'));
    const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [x, y, z] of d) {
      const tip = [x * 0.62, y * 0.62, z * 0.62];
      const s = 0.09;
      const u = x ? [0, s, 0] : [s, 0, 0];
      const w = z ? [0, s, 0] : [0, 0, s];
      const base = [x * 0.3, y * 0.3, z * 0.3];
      const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, bb]) => [base[0] + u[0] * a + w[0] * bb, base[1] + u[1] * a + w[1] * bb, base[2] + u[2] * a + w[2] * bb]);
      for (let i = 0; i < 4; i++) b.poly([q[i], q[(i + 1) % 4], tip], 'metal', base);
      b.box(tip[0] - 0.04, tip[1] - 0.04, tip[2] - 0.04, tip[0] + 0.04, tip[1] + 0.04, tip[2] + 0.04, 'glow', { e: true });
    }
    return b.build();
  });
}

export function rockMesh(seed) {
  return once('rock' + (seed % 8), () => {
    const r = rng(seed % 8 + 77);
    const b = new MeshBuilder();
    b.ico(0, 0, 0, 0.5, (i) => (i % 4 === 0 ? 'rock2' : 'rock'), () => r.range(0.72, 1.15));
    return b.build();
  });
}

export function turretBase() {
  return once('turretBase', () => {
    const b = new MeshBuilder();
    b.cyl(0, 0, 0, 0.42, 0.62, 0.52, 8, 'metal', { top: 'dark' });
    b.cyl(0, 0, 0.42, 0.5, 0.45, 0.42, 8, 'dark');
    return b.build();
  });
}

export function turretHead() {
  return once('turretHead', () => {
    const b = new MeshBuilder();
    b.box(-0.34, -0.36, 0.48, 0.34, 0.26, 0.86, 'enemy', { roles: { top: 'enemy' } });
    b.loft([[[-0.34, 0.26, 0.48], [0.34, 0.26, 0.48], [0.34, 0.26, 0.86], [-0.34, 0.26, 0.86]], [[-0.24, 0.42, 0.52], [0.24, 0.42, 0.52], [0.24, 0.42, 0.78], [-0.24, 0.42, 0.78]]], 'enemy', [0, 0.1, 0.67]);
    for (const sx of [-1, 1]) b.box(sx * 0.12 - 0.05, 0.4, 0.6, sx * 0.12 + 0.05, 0.98, 0.7, 'dark', { roles: { front: 'glow' } });
    b.box(-0.1, -0.2, 0.86, 0.1, 0.0, 0.98, 'glow', { e: true });
    return b.build();
  });
}

export function tankMesh() {
  return once('tank', () => {
    const b = new MeshBuilder();
    const n = 12;
    b.cyl(0, 0, 0, 0.12, 0.56, 0.56, n, 'dark');
    b.cyl(0, 0, 0.12, 0.42, 0.5, 0.5, n, 'tank', { noBottom: true, noTop: true, side: (i) => (i % 2 ? 'tank' : 'tank2') });
    b.cyl(0, 0, 0.42, 0.6, 0.5, 0.5, n, 'accent', { noBottom: true, noTop: true });
    b.cyl(0, 0, 0.6, 1.2, 0.5, 0.5, n, 'tank', { noBottom: true, noTop: true, side: (i) => (i % 2 ? 'tank' : 'tank2') });
    b.cyl(0, 0, 1.2, 1.38, 0.5, 0.36, n, 'tank2', { noBottom: true, noTop: true });
    b.cyl(0, 0, 1.38, 1.52, 0.36, 0.0, n, 'tank', { noBottom: true });
    b.box(-0.06, -0.06, 1.48, 0.06, 0.06, 1.62, 'glow', { e: true });
    return b.build();
  });
}

export function radarBase() {
  return once('radarBase', () => {
    const b = new MeshBuilder();
    b.box(-0.7, -0.7, 0, 0.7, 0.7, 0.45, 'metal', { roles: { top: 'dark' } });
    b.cyl(0, 0, 0.45, 1.5, 0.18, 0.12, 6, 'metal');
    b.box(-0.5, 0.7, 0.05, 0.5, 0.74, 0.35, 'accent');
    return b.build();
  });
}

export function radarDish() {
  return once('radarDish', () => {
    const b = new MeshBuilder();
    const n = 10;
    const ring = (r, d) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [Math.sin(a) * r, d, Math.cos(a) * r];
    });
    // dish facing +y, tilted up a little by the caller
    b.loft([[[0, -0.05, 0]], ring(0.45, 0.12), ring(0.85, 0.32)], 'dish', null, { ds: true, open: true });
    b.cyl(0, 0.1, -0.04, 0.04, 0.05, 0.05, 4, 'metal');
    b.box(-0.03, 0.1, -0.03, 0.03, 0.75, 0.03, 'metal');
    b.box(-0.07, 0.72, -0.07, 0.07, 0.86, 0.07, 'glow', { e: true });
    return b.build();
  });
}

export function siloMesh() {
  return once('silo', () => {
    const b = new MeshBuilder();
    b.cyl(0, 0, 0, 0.3, 0.66, 0.6, 6, 'metal', { top: 'hole', side: (i) => (i % 2 ? 'accent' : 'metal') });
    return b.build();
  });
}

export function missileMesh() {
  return once('missile', () => {
    const b = new MeshBuilder();
    b.cyl(0, 0, 0.1, 0.95, 0.13, 0.13, 6, 'tank', { side: (i) => (i % 2 ? 'tank' : 'tank2') });
    b.cyl(0, 0, 0.95, 1.3, 0.13, 0.0, 6, 'enemy', { noBottom: true });
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.poly([[x * 0.12, y * 0.12, 0.1], [x * 0.32, y * 0.32, 0.05], [x * 0.3, y * 0.3, 0.32], [x * 0.12, y * 0.12, 0.45]], 'enemy', null, { ds: true });
    b.box(-0.08, -0.08, 0, 0.08, 0.08, 0.1, 'glow', { e: true });
    return b.build();
  });
}

// a homing missile flying along +y, centred on its origin
export function hmissileMesh() {
  return once('hmissile', () => {
    const b = new MeshBuilder();
    const ring = (y, r) => [[-r, y, 0], [0, y, r], [r, y, 0], [0, y, -r]];
    b.loft([ring(-0.42, 0.12), ring(0.2, 0.13), [[0, 0.48, 0]]], 'tank', [0, 0, 0], { roleAt: (k) => (k === 1 ? 'enemy' : 'tank') });
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.poly([[x * 0.1, -0.2, z * 0.1], [x * 0.3, -0.45, z * 0.3], [x * 0.1, -0.45, z * 0.1]], 'enemy', null, { ds: true });
    b.box(-0.07, -0.5, -0.07, 0.07, -0.42, 0.07, 'glow', { e: true });
    return b.build();
  });
}

export function planeMesh() {
  return once('plane', () => {
    const b = new MeshBuilder();
    const ring = (y, w, h) => [[-w, y, 0.25], [0, y, 0.25 + h], [w, y, 0.25], [0, y, 0.25 - h * 0.6]];
    b.loft([ring(-0.95, 0.16, 0.16), ring(-0.2, 0.26, 0.24), ring(0.55, 0.16, 0.16), [[0, 1.0, 0.25]]], 'metal', [0, 0, 0.25]);
    for (const sx of [-1, 1]) {
      b.poly([[sx * 0.22, 0.25, 0.26], [sx * 1.0, -0.35, 0.24], [sx * 1.0, -0.6, 0.24], [sx * 0.22, -0.55, 0.26]], 'metal', null, { ds: true });
      b.poly([[sx * 0.15, -0.6, 0.35], [sx * 0.4, -0.95, 0.75], [sx * 0.45, -1.05, 0.75], [sx * 0.2, -0.95, 0.35]], 'dark', null, { ds: true });
      b.poly([[sx * 0.7, -0.38, 0.25], [sx * 0.95, -0.45, 0.25], [sx * 0.95, -0.55, 0.25], [sx * 0.7, -0.5, 0.25]], 'enemy', null, { ds: true });
      b.box(sx * 0.4 - 0.03, -0.1, 0, sx * 0.4 + 0.03, 0.0, 0.18, 'dark');
    }
    b.loft([[[-0.1, 0.05, 0.42], [0, 0.05, 0.52], [0.1, 0.05, 0.42]], [[0, 0.5, 0.36]]], 'glass', [0, 0.2, 0.3]);
    return b.build();
  });
}

export function genMesh() {
  return once('gen', () => {
    const b = new MeshBuilder();
    b.cyl(0, 0, 0, 0.35, 0.58, 0.5, 6, 'metal', { top: 'dark' });
    for (const [x, y] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) b.box(x - 0.07, y - 0.07, 0.35, x + 0.07, y + 0.07, 1.9, 'dark', { roles: { top: 'field' } });
    b.cyl(0, 0, 0.35, 1.6, 0.16, 0.12, 6, 'field', { side: (i) => (i % 2 ? 'field' : 'dark') });
    b.ico(0, 0, 2.0, 0.32, (i) => (i % 2 ? 'field' : 'glow'), null, { e: true });
    return b.build();
  });
}

// the boss: a walking fortress robot, base at z = 0, facing +y
export function bossMesh() {
  return once('boss', () => {
    const b = new MeshBuilder();
    // legs
    for (const sx of [-1, 1]) {
      b.box(sx * 1.55 - 0.55, -0.7, 0, sx * 1.55 + 0.55, 0.8, 0.35, 'dark');
      b.box(sx * 1.1 - 0.42, -0.4, 0.35, sx * 1.1 + 0.42, 0.45, 2.3, 'bmetal', { roles: { top: 'dark' } });
      b.box(sx * 1.1 - 0.5, -0.5, 1.1, sx * 1.1 + 0.5, 0.55, 1.45, 'bmain');
    }
    // pelvis and torso
    b.box(-1.45, -0.6, 2.2, 1.45, 0.6, 2.75, 'dark');
    b.loft([
      [[-1.5, -0.8, 2.75], [1.5, -0.8, 2.75], [1.5, 0.9, 2.75], [-1.5, 0.9, 2.75]],
      [[-1.9, -0.95, 4.2], [1.9, -0.95, 4.2], [1.9, 1.1, 4.2], [-1.9, 1.1, 4.2]],
      [[-1.6, -0.8, 5.0], [1.6, -0.8, 5.0], [1.6, 0.9, 5.0], [-1.6, 0.9, 5.0]],
    ], 'bmain', [0, 0, 3.9], { roleAt: (k, i) => (i === 1 ? 'bmain' : i === 3 ? 'bmetal' : k ? 'bmain' : 'bmetal') });
    // chest armour plates around the core
    for (const sx of [-1, 1]) b.box(sx * 1.2 - 0.38, 1.05, 2.9, sx * 1.2 + 0.38, 1.22, 4.4, 'bmetal', { roles: { front: 'accent' } });
    // core housing (the core itself is drawn as a glowing light)
    b.cyl(0, 1.05, 3.1, 4.1, 0.72, 0.72, 8, 'dark', { rot: 0 });
    // shoulders, arms and guns
    for (const sx of [-1, 1]) {
      b.box(sx * 2.05 - 0.6, -0.6, 4.1, sx * 2.05 + 0.6, 0.7, 5.0, 'bmain', { roles: { top: 'bmetal' } });
      b.box(sx * 2.15 - 0.36, -0.35, 2.4, sx * 2.15 + 0.36, 0.45, 4.1, 'bmetal');
      b.box(sx * 2.15 - 0.42, -0.3, 2.1, sx * 2.15 + 0.42, 1.0, 2.7, 'dark', { roles: { front: 'glow' } });
      b.box(sx * 2.15 - 0.12, 1.0, 2.25, sx * 2.15 + 0.12, 2.0, 2.5, 'dark', { roles: { front: 'glow' } });
      // missile pods on the shoulders
      b.box(sx * 2.05 - 0.45, -0.3, 5.0, sx * 2.05 + 0.45, 0.6, 5.45, 'dark', { roles: { front: 'accent' } });
    }
    // head with visor and horns
    b.box(-0.7, -0.5, 5.0, 0.7, 0.75, 5.75, 'bmetal', { roles: { front: 'bmain' } });
    b.box(-0.55, 0.75, 5.2, 0.55, 0.8, 5.45, 'glow', { e: true });
    for (const sx of [-1, 1]) b.poly([[sx * 0.55, 0.2, 5.75], [sx * 0.9, 0.0, 6.4], [sx * 0.7, -0.2, 5.75]], 'accent', null, { ds: true });
    return b.build();
  });
}
