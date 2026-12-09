// Level layout generation. Turns a level description (levels.js) and a
// difficulty into the static geometry and the entities of one run.
//
// Coordinates: x is lateral (0 = far side of the fortress floor, W = near
// side), y is the flight direction, z is altitude (0 = floor).

import { rng } from './rng.js';

export const W = 12; // width of the fortress floor
export const ZMAX = 8; // altitude ceiling of the ship
export const WALL_H = 8.7; // a wall this high cannot be flown over
export const SHIP = { xmin: 0.7, xmax: W - 0.7, zmin: 0.35, zmax: 7.6, w: 0.9, d: 1.5, h: 0.45 };

// Ground and air entity templates: size (w lateral, d forward, h height),
// hit points, score and whether the entity sits on the floor.
export const KINDS = {
  turret: { w: 1.2, d: 1.2, h: 1.05, hp: 2, score: 200, ground: true },
  tank: { w: 1.15, d: 1.15, h: 1.6, hp: 1, score: 300, ground: true },
  radar: { w: 1.6, d: 1.6, h: 2.3, hp: 3, score: 1000, ground: true },
  silo: { w: 1.3, d: 1.3, h: 0.35, hp: 2, score: 150, ground: true },
  plane: { w: 2.0, d: 2.0, h: 0.75, hp: 2, score: 500, ground: true },
  gen: { w: 1.1, d: 1.1, h: 2.4, hp: 3, score: 800, ground: true },
  fighter: { w: 1.7, d: 1.6, h: 0.6, hp: 1, score: 400 },
  drone: { w: 1.1, d: 1.1, h: 1.1, hp: 2, score: 300 },
  mine: { w: 0.95, d: 0.95, h: 0.95, hp: 1, score: 100 },
  rock: { w: 2, d: 2, h: 2, hp: 3, score: 150 },
  missile: { w: 0.45, d: 0.45, h: 1.3, hp: 1, score: 100 },
  hmissile: { w: 0.6, d: 0.9, h: 0.6, hp: 1, score: 150 },
  boss: { w: 4.6, d: 3, h: 6.2, hp: 30, score: 10000 },
};

// buildLevel lays out a level. diff is an entry of DIFFICULTIES.
export function buildLevel(lv, diff) {
  const r = rng(lv.seed);
  const heat = lv.heat;
  const out = {
    level: lv,
    floors: [], // {y0, y1}
    solids: [], // {x0,x1,y0,y1,z0,z1, kind}
    fields: [], // {id, x0,x1,y0,y1,z0,z1, on}
    ents: [], // entities, see spawn()
    decals: [], // {kind, x0,x1,y0,y1}
    hints: [], // {y, wins:[{x0,x1,z0,z1}]} safe windows through obstacles
    checkpoints: [],
    segs: [], // {kind, y0, y1}
    bossStop: null,
    length: 0,
  };
  let fieldId = 0;
  const gapMul = diff.gap;
  const dens = Math.min(1.6, (0.55 + 0.55 * heat) * diff.density);

  const spawn = (type, x, y, z = 0, extra = {}) => {
    const k = KINDS[type];
    const e = { type, x, y, z, w: k.w, d: k.d, h: k.h, hp: Math.max(1, Math.round(k.hp * (type === 'boss' ? diff.boss : diff.hp))),
      maxHp: 0, score: k.score, ground: !!k.ground, alive: true, t: r() * 10, cool: 0.5 + r() * 2, yaw: 0, ...extra };
    e.maxHp = e.hp;
    out.ents.push(e);
    return e;
  };
  const box = (x0, x1, y0, y1, z0, z1, kind = 'wall') => {
    out.solids.push({ x0, x1, y0, y1, z0, z1, kind });
  };
  const hint = (y, wins) => out.hints.push({ y, wins });

  // ground target placement inside [y0,y1), avoiding the given x/y spots
  const scatter = (y0, y1, n, table) => {
    const used = [];
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = r.range(1.3, W - 1.3);
        const y = r.range(y0 + 1, y1 - 1);
        if (used.some((u) => Math.abs(u.x - x) < 2.2 && Math.abs(u.y - y) < 2.2)) continue;
        used.push({ x, y });
        spawn(r.weighted(table), x, y);
        break;
      }
    }
  };

  const gapSize = () => ({
    w: clamp(3.6 * gapMul * (1 - 0.28 * heat), 2.5, 9),
    h: clamp(2.9 * gapMul * (1 - 0.22 * heat), 2.1, 6.5),
  });

  // wall with an opening; returns the window
  const wall = (y, opts = {}) => {
    const g = gapSize();
    const gw = opts.gw || g.w;
    const gh = opts.gh || g.h;
    const gx = opts.gx ?? r.range(0.4 + gw / 2, W - 0.4 - gw / 2);
    const gz0 = opts.gz0 ?? (r.chance(0.45) ? 0 : r.range(0.4, ZMAX - 0.3 - gh));
    const gz1 = gz0 + gh;
    const top = opts.top || (r.chance(0.25 + 0.2 * (1 - heat)) ? r.range(4.6, 6) : WALL_H);
    const y0 = y;
    const y1 = y + 1;
    const a = gx - gw / 2;
    const b = gx + gw / 2;
    box(-0.9, a, y0, y1, 0, top);
    box(b, W + 0.9, y0, y1, 0, top);
    if (gz0 > 0.05) box(a, b, y0, y1, 0, gz0, 'wall');
    if (gz1 < top) box(a, b, y0, y1, gz1, top, 'lintel');
    const wins = [{ x0: a, x1: b, z0: gz0, z1: Math.min(gz1, top) }];
    if (top < ZMAX) wins.push({ x0: 0, x1: W, z0: top, z1: ZMAX + 0.5 });
    // a force field across the lower or upper part of the opening
    if (!opts.noField && gh > 3.3 && r.chance(0.15 + 0.35 * heat)) {
      const low = r.chance(0.5);
      const fz0 = low ? gz0 : gz0 + gh * 0.6;
      const fz1 = low ? gz0 + gh * 0.4 : gz1;
      out.fields.push({ id: fieldId++, x0: a, x1: b, y0: y0 + 0.35, y1: y1 - 0.35, z0: fz0, z1: fz1, on: true });
      wins[0] = { x0: a, x1: b, z0: low ? fz1 : gz0, z1: low ? gz1 : fz0 };
    }
    hint(y0, wins);
    return { y1 };
  };

  // full width force field between two pylons
  const fence = (y) => {
    const kind = r.pick(heat < 0.2 ? ['low', 'high'] : ['low', 'high', 'mid', 'mid']);
    const th = clamp((3.2 + heat * 1.6) / Math.sqrt(gapMul), 2.4, 5.2);
    let z0;
    let z1;
    if (kind === 'low') { z0 = 0; z1 = th; } else if (kind === 'high') { z0 = ZMAX - th + 0.4; z1 = WALL_H; } else { z0 = r.range(2, 3); z1 = z0 + th * 0.8; }
    box(-1.4, -0.3, y - 0.4, y + 0.6, 0, WALL_H, 'pylon');
    box(W + 0.3, W + 1.4, y - 0.4, y + 0.6, 0, WALL_H, 'pylon');
    const id = fieldId++;
    out.fields.push({ id, x0: -0.3, x1: W + 0.3, y0: y, y1: y + 0.25, z0, z1, on: true });
    const wins = [];
    if (z0 > 1) wins.push({ x0: 0, x1: W, z0: 0, z1: z0 });
    if (z1 < ZMAX) wins.push({ x0: 0, x1: W, z0: z1, z1: ZMAX + 0.5 });
    hint(y, wins);
    // a generator in front switches the field off when destroyed
    if (r.chance(0.35 + 0.3 * heat)) spawn('gen', r.range(2, W - 2), y - r.range(6, 9), 0, { fieldId: id });
  };

  const chunk = {
    open(y) {
      const len = r.int(9, 13);
      out.checkpoints.push(y);
      scatter(y, y + len, Math.round(r.range(1.5, 3.5) * dens), { turret: 3, tank: 3, radar: 1, plane: 1, silo: 1 });
      return len;
    },
    wall(y) {
      const len = 10;
      wall(y + 4);
      scatter(y + 6, y + len, Math.round(r.range(0, 1.6) * dens), { turret: 2, tank: 2 });
      return len;
    },
    lowwall(y) {
      const h = clamp(r.range(1.6, 2.6) + heat * 1.4, 1.5, 4.2);
      const yy = y + 4;
      box(-0.9, W + 0.9, yy, yy + 1.2, 0, h, 'low');
      hint(yy, [{ x0: 0, x1: W, z0: h, z1: ZMAX + 0.5 }]);
      scatter(y + 6.5, y + 11, Math.round(r.range(1, 2.4) * dens), { turret: 3, tank: 2 });
      return 11;
    },
    fence(y) {
      fence(y + 9);
      scatter(y + 1, y + 6, Math.round(r.range(0.5, 1.5) * dens), { tank: 2, turret: 1 });
      return 12;
    },
    depot(y) {
      const len = 12;
      const cx = r.range(3, W - 3);
      const cy = y + 6;
      const n = r.int(3, 4);
      for (let i = 0; i < n; i++) spawn('tank', clamp(cx + (i % 2 ? 1.5 : -1.5), 1.3, W - 1.3), cy + (i - n / 2) * 1.6);
      spawn('turret', cx > W / 2 ? cx - 4 : cx + 4, cy - 1);
      if (dens > 0.9) spawn('turret', cx > W / 2 ? cx - 4 : cx + 4, cy + 3);
      return len;
    },
    silos(y) {
      const len = 14;
      const rows = r.int(2, 3);
      for (let i = 0; i < rows; i++) {
        const xs = r.pick([[3, 9], [2, 6, 10], [4, 8], [3, 6, 9]]);
        for (const x of xs) if (r.chance(0.6 + 0.3 * heat)) spawn('silo', x + r.range(-0.6, 0.6), y + 3 + i * 4);
      }
      out.decals.push({ kind: 'hazard', x0: 0.6, x1: W - 0.6, y0: y + 1.5, y1: y + len - 1.5 });
      return len;
    },
    airfield(y) {
      const len = 16;
      const rx = r.range(4.5, 7.5);
      out.decals.push({ kind: 'runway', x0: rx - 1.4, x1: rx + 1.4, y0: y + 1, y1: y + len - 1 });
      const side = rx > W / 2 ? -1 : 1;
      for (let i = 0; i < 3; i++) if (r.chance(0.8)) spawn('plane', rx + side * 3.2, y + 3 + i * 4, 0, { yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
      spawn('turret', rx - side * 3.4, y + len - 3);
      return len;
    },
    radar(y) {
      const len = 12;
      const x = r.range(3, W - 3);
      spawn('radar', x, y + 6);
      spawn('turret', clamp(x - 3, 1.3, W - 1.3), y + 4);
      spawn('turret', clamp(x + 3, 1.3, W - 1.3), y + 8);
      return len;
    },
    maze(y) {
      const left = r.chance(0.5);
      const g = gapSize();
      wall(y + 6, { gx: left ? 0.6 + g.w / 2 : W - 0.6 - g.w / 2, gz0: r.chance(0.5) ? 0 : 3.5, top: WALL_H, noField: heat < 0.5 });
      wall(y + 18, { gx: left ? W - 0.6 - g.w / 2 : 0.6 + g.w / 2, gz0: r.chance(0.5) ? 0.2 : ZMAX - g.h - 0.3, top: WALL_H, noField: true });
      return 23;
    },
    pillars(y) {
      const n = r.int(3, 4);
      const len = n * 4.5 + 4;
      for (let i = 0; i < n; i++) {
        const x = r.range(1.5, W - 1.5);
        const yy = y + 2 + (i * (len - 4)) / n;
        const h = r.chance(0.6) ? WALL_H : r.range(3, 5.5);
        box(x - 0.7, x + 0.7, yy, yy + 1.4, 0, h, 'pillar');
        const wins = [];
        if (x - 0.7 > 1.4) wins.push({ x0: 0, x1: x - 0.8, z0: 0, z1: ZMAX + 0.5 });
        if (x + 0.7 < W - 1.4) wins.push({ x0: x + 0.8, x1: W, z0: 0, z1: ZMAX + 0.5 });
        if (h < ZMAX) wins.push({ x0: 0, x1: W, z0: h, z1: ZMAX + 0.5 });
        hint(yy, wins);
      }
      scatter(y + 1, y + len, Math.round(r.range(0.5, 1.5) * dens), { tank: 2, turret: 1 });
      return len;
    },
  };

  const spaceChunk = {
    squad(y) {
      const n = r.int(3, 4 + Math.round(heat * 2));
      const z = r.range(1.2, ZMAX - 1);
      const x = r.range(3, W - 3);
      const shape = r.pick(['line', 'vee', 'column', 'stair']);
      for (let i = 0; i < n; i++) {
        const k = i - (n - 1) / 2;
        let ex = x + k * 1.9;
        let ey = y + 10;
        let ez = z;
        if (shape === 'vee') ey += Math.abs(k) * 2;
        if (shape === 'column') { ex = x + Math.sin(i) * 0.5; ey += i * 3; }
        if (shape === 'stair') ez = clamp(z + k * 0.9, 0.8, ZMAX - 0.5);
        spawn('fighter', clamp(ex, 0.8, W - 0.8), ey, ez, { home: ez, phase: i * 0.7, weave: r.range(0.6, 1.8) });
      }
      return 16;
    },
    mines(y) {
      const n = Math.round(r.range(5, 8) * dens);
      for (let i = 0; i < n; i++) spawn('mine', r.range(0.8, W - 0.8), y + r.range(2, 14), r.range(0.5, ZMAX - 0.5), { bob: r.range(0, 6) });
      return 16;
    },
    rocks(y) {
      const n = Math.round(r.range(3, 6) * dens);
      for (let i = 0; i < n; i++) {
        const s = r.range(1.4, 2.4);
        spawn('rock', r.range(1, W - 1), y + r.range(2, 14), r.range(0.4, ZMAX - 1.5), { w: s, d: s, h: s, spin: r.range(-1.5, 1.5), seed: r.int(1, 1e6), vx: r.range(-0.8, 0.8) });
      }
      return 16;
    },
    drones(y) {
      const n = r.int(2, 3 + Math.round(heat * 2));
      for (let i = 0; i < n; i++) spawn('drone', r.range(1, W - 1), y + 6 + i * 3, r.range(1, ZMAX - 1));
      return 14;
    },
  };

  let y = 0;
  const w = lv.world;
  for (let si = 0; si < lv.plan.length; si++) {
    const [kind, len] = lv.plan[si];
    const y0 = y;
    const y1 = y + len;
    out.segs.push({ kind, y0, y1 });
    out.checkpoints.push(y0 + 2);
    if (kind === 'F') {
      out.floors.push({ y0, y1 });
      ramparts(y0, y1);
      // entrance gate
      wall(y0 + 10, { gw: clamp(5.5 * gapMul, 4, 10), gh: clamp(4 * gapMul, 3, 6.5), gz0: 0.3, top: WALL_H, noField: true });
      let cy = y0 + 17;
      let last = '';
      while (cy < y1 - 52) {
        let c = r.weighted(w.weights);
        if (c === last && c !== 'open') c = 'open';
        if (si === 0 && lv.index === 0 && cy < y0 + 40) c = cy < y0 + 26 ? 'open' : 'wall';
        last = c;
        cy += chunk[c](cy);
        if (c !== 'open' && r.chance(0.45)) cy += chunk.open(cy);
      }
      while (cy < y1 - 29) cy += chunk.open(cy);
      out.checkpoints.push(y1 - 14);
      scatter(y1 - 14, y1 - 3, Math.round(1.5 * dens), { tank: 2, turret: 1 });
    } else if (kind === 'S') {
      let cy = y0 + 14;
      while (cy < y1 - 14) {
        cy += spaceChunk[r.weighted(w.space)](cy);
        out.checkpoints.push(cy);
      }
    } else if (kind === 'B') {
      out.floors.push({ y0, y1 });
      ramparts(y0, y1);
      out.decals.push({ kind: 'arena', x0: 0.5, x1: W - 0.5, y0: y0 + 6, y1: y1 - 6 });
      out.bossStop = y0 + 12;
      spawn('boss', W / 2, y0 + 12 + 17, 0.6, { phase: 0, armor: true, name: lv.bossName, variant: lv.worldIndex });
    }
    y = y1;
  }
  // exit gate and landing pad on the last floor
  const last = out.segs[out.segs.length - 1];
  if (last.kind !== 'F' && last.kind !== 'B') {
    out.floors.push({ y0: y, y1: y + 24 });
    ramparts(y, y + 24);
    out.segs.push({ kind: 'F', y0: y, y1: y + 24 });
    y += 24;
  }
  out.decals.push({ kind: 'pad', x0: 3, x1: W - 3, y0: y - 9, y1: y - 3 });
  out.exitY = y - 6;
  out.length = y;
  out.ents.sort((a, b) => a.y - b.y);
  out.checkpoints.sort((a, b) => a - b);
  out.hints.sort((a, b) => a.y - b.y);
  return out;

  function ramparts(y0, y1) {
    for (let yy = y0; yy < y1 - 1; yy += 4) {
      const e = Math.min(y1, yy + 3);
      box(-0.9, -0.15, yy, e, 0, 1.1, 'rampart');
      box(W + 0.15, W + 0.9, yy, e, 0, 1.1, 'rampart');
    }
  }
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// floorAt reports whether y lies over a fortress floor.
export function floorAt(world, y) {
  for (const f of world.floors) if (y >= f.y0 && y < f.y1) return true;
  return false;
}

// segmentAt returns the segment containing y.
export function segmentAt(world, y) {
  for (const s of world.segs) if (y >= s.y0 && y < s.y1) return s;
  return world.segs[world.segs.length - 1];
}
