// The simulation: ship, shots, enemies, collisions, fuel, scoring.
// It knows nothing about the DOM, canvas or audio: it reports what
// happened as events (this.events) that the renderer, the audio and the UI
// pick up every frame. That keeps it testable under Node.

import { buildLevel, W, ZMAX, WALL_H, SHIP, KINDS, clamp, floorAt, segmentAt } from './world.js';
import { level as levelInfo, LEVEL_COUNT } from './levels.js';

export const STEP = 1 / 120;
const SHOT_SPEED = 42;
const FUEL_MAX = 100;

export class Game {
  // opts: {level, diff, lives, score, autopilot}
  constructor(opts) {
    this.diff = opts.diff;
    this.lives = opts.lives ?? 3;
    this.score = opts.score ?? 0;
    this.autopilot = !!opts.autopilot;
    this.stats = { kills: 0, shots: 0, hits: 0, deaths: 0, levels: 0 };
    this.nextExtra = 30000;
    this.events = [];
    this.time = 0;
    this.loadLevel(opts.level || 1);
  }

  loadLevel(n) {
    this.levelN = n;
    this.lv = levelInfo(n);
    this.world = buildLevel(this.lv, this.diff);
    this.buckets = bucketize(this.world.solids);
    this.camY = 0;
    this.speed = 0;
    this.baseSpeed = 7.2 * this.diff.speed * (1 + 0.14 * this.lv.heat);
    this.ship = { x: W / 2, y: 0, z: 2.6, vx: 0, vz: 0, bank: 0, pitch: 0, alive: true, inv: 2, flame: 0 };
    this.fuel = FUEL_MAX;
    this.shots = [];
    this.bullets = [];
    this.cool = 0;
    this.state = 'play'; // play | dead | clear | over
    this.stateT = 0;
    this.checkpoint = 0;
    this.boss = this.world.ents.find((e) => e.type === 'boss') || null;
    this.bossActive = false;
    this.lowFuelT = 0;
    this.levelTime = 0;
    this.levelDeaths = this.stats.deaths;
    this.seg = this.world.segs[0];
    this.aimDist = 30;
    this.locks = [];
    this.events.push({ t: 'level', n, name: this.lv.name, world: this.lv.world.name, tip: this.lv.tip });
  }

  emit(t, o = {}) {
    o.t = t;
    this.events.push(o);
  }

  get lastLevel() { return this.levelN >= LEVEL_COUNT; }

  // update advances the game by dt seconds. input: {x, z, fire} with x
  // and z in [-1, 1] (z > 0 climbs).
  update(dt, input) {
    let left = Math.min(dt, 0.1);
    while (left > 1e-6) {
      const h = Math.min(STEP, left);
      this.step(h, this.autopilot ? this.pilot() : input);
      left -= h;
    }
  }

  step(dt, input) {
    this.time += dt;
    this.stateT += dt;
    const s = this.ship;
    const st = this.state;
    if (st === 'over') return;

    // --- scrolling ---
    let target = this.baseSpeed;
    if (this.boss && this.boss.alive && this.world.bossStop !== null && this.camY >= this.world.bossStop - 9) {
      target = this.camY >= this.world.bossStop ? 0 : this.baseSpeed * 0.4;
      if (!this.bossActive) {
        this.bossActive = true;
        this.emit('boss', { name: this.boss.name });
      }
    }
    if (st === 'dead') target = this.baseSpeed * 0.25;
    if (st === 'clear') target = this.baseSpeed * 1.8;
    this.speed += (target - this.speed) * Math.min(1, dt * (st === 'play' ? 2.5 : 1.5));
    this.camY += this.speed * dt;
    s.y = this.camY;
    const seg = segmentAt(this.world, s.y);
    if (seg !== this.seg) {
      this.seg = seg;
      this.emit('segment', { kind: seg.kind });
    }
    for (const c of this.world.checkpoints) if (c <= s.y - 1 && c > this.checkpoint) this.checkpoint = c;

    if (st === 'play') {
      this.levelTime += dt;
      this.moveShip(dt, input);
      this.fuel -= dt * 2.1 * this.diff.fuelDrain * (this.bossActive ? 0.35 : 1);
      if (this.fuel <= 25) {
        this.lowFuelT -= dt;
        if (this.lowFuelT <= 0) {
          this.lowFuelT = this.fuel < 10 ? 0.45 : 0.9;
          this.emit('lowfuel', { level: this.fuel });
        }
      }
      if (this.fuel <= 0) {
        this.fuel = 0;
        this.kill('fuel');
      }
      this.cool -= dt;
      if (input.fire && this.cool <= 0 && this.shots.length < 5) {
        this.cool = 0.15;
        this.shots.push({ x: s.x, y: s.y + 1, z: s.z + 0.12, life: 0 });
        this.stats.shots++;
        this.emit('shot', { x: s.x, y: s.y + 1, z: s.z });
      }
      if (s.inv > 0) {
        s.inv -= dt;
        // never become solid again inside a wall or a field
        if (s.inv <= 0 && this.insideObstacle()) s.inv = 0.05;
      }
      if (s.y >= this.world.exitY) this.finishLevel();
    } else if (st === 'dead') {
      if (this.stateT > 2.4) this.respawn();
    } else if (st === 'clear') {
      s.z += (3.5 - s.z) * dt * 1.5;
      s.x += (W / 2 - s.x) * dt * 1.5;
      s.pitch = 0.25;
    }
    s.flame += dt;

    this.updateShots(dt);
    this.updateEnts(dt);
    this.updateBullets(dt);
    if (st === 'play') this.collide();
    this.computeAim();
  }

  moveShip(dt, input) {
    const s = this.ship;
    const ix = clamp(input.x || 0, -1, 1);
    const iz = clamp(input.z || 0, -1, 1);
    const k = Math.min(1, dt * 9);
    s.vx += (ix * 8.5 - s.vx) * k;
    s.vz += (iz * 6.5 - s.vz) * k;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    if (s.x < SHIP.xmin) { s.x = SHIP.xmin; s.vx = 0; }
    if (s.x > SHIP.xmax) { s.x = SHIP.xmax; s.vx = 0; }
    if (s.z < SHIP.zmin) { s.z = SHIP.zmin; s.vz = 0; }
    if (s.z > SHIP.zmax) { s.z = SHIP.zmax; s.vz = 0; }
    s.bank += (s.vx / 8.5 * 0.55 - s.bank) * Math.min(1, dt * 8);
    s.pitch += (s.vz / 6.5 * 0.3 - s.pitch) * Math.min(1, dt * 8);
  }

  updateShots(dt) {
    const shots = this.shots;
    for (let i = shots.length - 1; i >= 0; i--) {
      const p = shots[i];
      const ny = p.y + (SHOT_SPEED + this.speed) * dt;
      p.life += dt;
      let hit = false;
      // swept test against everything between p.y and ny
      const solid = this.solidHit(p.x, p.y, ny, p.z, 0.12);
      let best = solid ? solid.y : Infinity;
      let target = null;
      for (const f of this.world.fields) {
        if (!f.on || p.x < f.x0 || p.x > f.x1 || p.z < f.z0 || p.z > f.z1) continue;
        if (f.y1 >= p.y && f.y0 <= ny && f.y0 < best) { best = Math.max(p.y, f.y0); target = { field: f }; }
      }
      for (const e of this.world.ents) {
        if (!e.alive || e.type === 'boss' || e.y < p.y - 3 || e.y > ny + 3) continue;
        const hw = e.w / 2 + 0.18;
        const hd = e.d / 2;
        if (Math.abs(p.x - e.x) > hw || p.z < e.z - 0.2 || p.z > e.z + e.h + 0.15) continue;
        const ey = e.y - hd;
        if (e.y + hd >= p.y && ey <= ny && Math.max(p.y, ey) < best) { best = Math.max(p.y, ey); target = { ent: e }; }
      }
      if (this.boss && this.boss.alive && this.bossActive) {
        const b = this.boss;
        const by = b.y - b.d / 2;
        if (b.y + b.d / 2 >= p.y && by <= ny && Math.abs(p.x - b.x) < b.w / 2 && p.z > b.z && p.z < b.z + b.h && by < best) {
          best = Math.max(p.y, by);
          target = { boss: b };
        }
      }
      if (best < Infinity) {
        hit = true;
        p.y = best;
        if (target && target.ent) this.damage(target.ent, p);
        else if (target && target.boss) this.hitBoss(target.boss, p);
        else this.emit('spark', { x: p.x, y: best, z: p.z, field: !!(target && target.field) });
      } else {
        p.y = ny;
      }
      if (hit || p.y > this.camY + 34 || p.life > 2) shots.splice(i, 1);
    }
  }

  damage(e, p) {
    this.stats.hits++;
    e.hp--;
    e.flash = 0.12;
    if (e.hp > 0) {
      this.emit('hit', { x: p.x, y: p.y, z: p.z, type: e.type });
      return;
    }
    this.destroy(e);
  }

  destroy(e, silent = false) {
    e.alive = false;
    this.stats.kills++;
    const pts = Math.round(e.score * this.diff.score);
    this.addScore(pts);
    if (!silent) this.emit('explode', { x: e.x, y: e.y, z: e.z + e.h / 2, size: Math.max(e.w, e.h), type: e.type, pts });
    if (e.type === 'tank') {
      this.fuel = Math.min(FUEL_MAX, this.fuel + 32);
      this.emit('fuel', { x: e.x, y: e.y, z: e.z });
    } else if (e.type === 'gen') {
      for (const f of this.world.fields) if (f.id === e.fieldId) f.on = false;
      this.emit('fieldoff', { x: e.x, y: e.y });
    } else if (e.type === 'silo') {
      e.armed = false;
    }
  }

  hitBoss(b, p) {
    const coreZ = b.z + b.h * 0.58;
    const onCore = Math.abs(p.x - b.x) < 0.95 && Math.abs(p.z - coreZ) < 0.8;
    if (!onCore) {
      this.emit('spark', { x: p.x, y: p.y, z: p.z, armor: true });
      return;
    }
    this.stats.hits++;
    b.hp--;
    b.flash = 0.15;
    this.emit('bosshit', { x: p.x, y: p.y, z: p.z, hp: b.hp, max: b.maxHp });
    if (b.hp <= 0) {
      b.alive = false;
      this.stats.kills++;
      const pts = Math.round(b.score * this.diff.score);
      this.addScore(pts);
      this.bullets.length = 0;
      for (const e of this.world.ents) if (e.type === 'hmissile' && e.alive) e.alive = false;
      this.emit('bossdown', { x: b.x, y: b.y, z: b.z + b.h / 2, pts });
      this.ship.inv = Math.max(this.ship.inv, 3);
    }
  }

  addScore(pts) {
    this.score += pts;
    while (this.score >= this.nextExtra) {
      this.nextExtra += 30000 + Math.round(10000 * this.diff.score);
      if (this.lives < 9) {
        this.lives++;
        this.emit('extra', {});
      }
    }
  }

  updateEnts(dt) {
    const s = this.ship;
    if ((this.pruneT = (this.pruneT || 0) + dt) > 2) {
      this.pruneT = 0;
      this.world.ents = this.world.ents.filter((e) => e.alive || e.wreck !== undefined || e.y > s.y - 20 && !(e.type === 'missile' || e.type === 'hmissile'));
    }
    const d = this.diff;
    const ents = this.world.ents;
    const playing = this.state === 'play';
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (!e.alive) continue;
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      const dy = e.y - s.y;
      if (dy > 42 || dy < -14) {
        if (dy < -14 && (e.type === 'fighter' || e.type === 'drone' || e.type === 'hmissile' || e.type === 'missile')) e.alive = false;
        continue;
      }
      switch (e.type) {
        case 'turret': {
          const want = Math.atan2(s.x - e.x, s.y + 4 - e.y);
          e.yaw += angDiff(want, e.yaw) * Math.min(1, dt * 3);
          e.cool -= dt;
          if (playing && e.cool <= 0 && dy > 1.5 && dy < 26) {
            e.cool = (2.7 / d.fire) * (0.7 + Math.random() * 0.6);
            this.fireAt(e.x, e.y, e.z + 0.85, 9.5 * d.bulletSpeed, 'shell');
          }
          break;
        }
        case 'silo':
          if (e.armed !== false && playing && dy < 7 + this.speed * 0.9 && dy > -1 && Math.abs(e.x - s.x) < 5) {
            e.armed = false;
            const m = this.addEnt('missile', e.x, e.y, 0.1);
            m.vz = (3.8 + this.lv.heat * 1.6) * Math.sqrt(d.bulletSpeed);
            this.emit('launch', { x: e.x, y: e.y });
          }
          break;
        case 'missile':
          e.z += e.vz * dt;
          e.x += Math.sin(e.t * 9) * 0.004;
          if (e.z > ZMAX + 3) e.alive = false;
          break;
        case 'fighter': {
          if (dy > 34) break;
          if (!e.homeX) e.homeX = e.x;
          e.y -= (3.5 + 3 * this.lv.heat) * d.speed * dt;
          e.x = clamp(e.homeX + Math.sin(e.t * e.weave + e.phase) * 1.6, 0.6, W - 0.6);
          e.z += clamp(s.z - e.z, -1, 1) * 0.35 * d.aim * dt;
          e.bank = Math.cos(e.t * e.weave + e.phase) * 0.5;
          e.cool -= dt;
          if (playing && e.cool <= 0 && dy > 5 && dy < 24) {
            e.cool = (3.2 / d.fire) * (0.7 + Math.random() * 0.6);
            this.fireAt(e.x, e.y - 0.8, e.z, 11 * d.bulletSpeed, 'laser');
          }
          break;
        }
        case 'drone': {
          if (dy > 30) break;
          const sp = 2.2 * d.speed;
          e.x += clamp(s.x - e.x, -1, 1) * sp * dt;
          e.z += clamp(s.z - e.z, -1, 1) * sp * 0.8 * dt;
          e.y -= 1.5 * dt;
          e.cool -= dt;
          if (playing && e.cool <= 0 && dy > 6 && dy < 20) {
            e.cool = (4.5 / d.fire) * (0.7 + Math.random() * 0.6);
            this.fireAt(e.x, e.y, e.z + 0.5, 8 * d.bulletSpeed, 'shell');
          }
          break;
        }
        case 'mine':
          e.dz = Math.sin(e.t * 1.6 + e.bob) * 0.25;
          break;
        case 'rock':
          e.x += e.vx * dt;
          if (e.x < 0.5 || e.x > W - 0.5) e.vx = -e.vx;
          e.spinA = (e.spinA || 0) + e.spin * dt;
          break;
        case 'hmissile': {
          const sp = 6.5 * d.bulletSpeed;
          const tx = s.x - e.x;
          const ty = s.y - e.y;
          const tz = s.z - e.z;
          const l = Math.hypot(tx, ty, tz) || 1;
          const turn = Math.min(1, dt * 1.6 * d.aim);
          e.vx += (tx / l * sp - e.vx) * turn;
          e.vy += (ty / l * sp - e.vy) * turn;
          e.vz += (tz / l * sp - e.vz) * turn;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.z += e.vz * dt;
          e.yaw = Math.atan2(e.vx, e.vy);
          if (e.t > 7) { e.alive = false; this.emit('spark', { x: e.x, y: e.y, z: e.z }); }
          break;
        }
        case 'boss':
          this.updateBoss(e, dt);
          break;
        case 'radar':
          e.yaw += dt * 1.2;
          break;
      }
    }
  }

  updateBoss(b, dt) {
    if (!this.bossActive) return;
    const d = this.diff;
    const s = this.ship;
    const rage = b.hp < b.maxHp * 0.5 ? 1 : 0;
    const sp = 0.45 + 0.1 * this.lv.worldIndex + rage * 0.2;
    b.x = W / 2 + Math.sin(b.t * sp) * 3.6;
    b.z = 0.4 + (Math.sin(b.t * sp * 1.7) + 1) * (0.5 + 0.12 * this.lv.worldIndex);
    b.yaw = Math.sin(b.t * sp) * 0.15;
    if (this.state !== 'play' || this.camY < this.world.bossStop - 1) return;
    b.cool -= dt;
    if (b.cool <= 0) {
      b.phase = (b.phase + 1) % 3;
      b.cool = (2.4 - rage * 0.6) / Math.sqrt(d.fire);
      if (b.phase === 1 || b.phase === 2) {
        const n = 3 + Math.round(d.fire) + rage;
        for (let i = 0; i < n; i++) {
          const a = (i - (n - 1) / 2) * 0.22;
          const sp2 = 8.5 * d.bulletSpeed;
          const dx = s.x - b.x;
          const dz = s.z - (b.z + b.h * 0.7);
          const dyy = s.y - b.y;
          const l = Math.hypot(dx, dyy, dz) || 1;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const vx = (dx * ca - dyy * sa) / l;
          const vy = (dx * sa + dyy * ca) / l;
          this.bullets.push({ x: b.x, y: b.y - 1.2, z: b.z + b.h * 0.7, vx: vx * sp2, vy: vy * sp2, vz: dz / l * sp2, life: 0, kind: 'orb' });
        }
        this.emit('bossfire', {});
      } else {
        const n = 2 + rage + (d.fire > 1.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const m = this.addEnt('hmissile', b.x + (i - (n - 1) / 2) * 2.2, b.y - 1, b.z + b.h * 0.85);
          m.vx = (i - (n - 1) / 2) * 2;
          m.vy = -2;
          m.vz = 3;
          m.hp = 1;
        }
        this.emit('launch', { x: b.x, y: b.y, boss: true });
      }
    }
  }

  addEnt(type, x, y, z) {
    const k = KINDS[type];
    const e = { type, x, y, z, w: k.w, d: k.d, h: k.h, hp: k.hp, maxHp: k.hp, score: k.score, ground: false, alive: true, t: 0, cool: 1, yaw: 0, vx: 0, vy: 0, vz: 0 };
    this.world.ents.push(e);
    return e;
  }

  fireAt(x, y, z, speed, kind) {
    const s = this.ship;
    // lead the target: iterate the time of flight twice
    let tx = s.x;
    let ty = s.y;
    let tz = s.z;
    const a = this.diff.aim;
    for (let i = 0; i < 2; i++) {
      const t = Math.hypot(tx - x, ty - y, tz - z) / speed;
      tx = s.x + s.vx * t * a;
      ty = s.y + this.speed * t * Math.min(1, a + 0.25);
      tz = s.z + s.vz * t * a;
    }
    const l = Math.hypot(tx - x, ty - y, tz - z) || 1;
    this.bullets.push({ x, y, z, vx: (tx - x) / l * speed, vy: (ty - y) / l * speed, vz: (tz - z) / l * speed, life: 0, kind });
    this.emit('efire', { x, y, z, kind });
  }

  updateBullets(dt) {
    const b = this.bullets;
    for (let i = b.length - 1; i >= 0; i--) {
      const p = b[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life += dt;
      let dead = p.life > 6 || p.z < 0 || p.z > WALL_H + 2 || p.y < this.camY - 10;
      if (!dead && this.solidHit(p.x, p.y, p.y, p.z, 0.1)) {
        dead = true;
        this.emit('spark', { x: p.x, y: p.y, z: p.z, enemy: true });
      }
      if (dead) b.splice(i, 1);
    }
  }

  // collide checks the ship against everything that kills it.
  collide() {
    const s = this.ship;
    const x0 = s.x - SHIP.w / 2;
    const x1 = s.x + SHIP.w / 2;
    const y0 = s.y - SHIP.d / 2;
    const y1 = s.y + SHIP.d / 2;
    const z0 = s.z - SHIP.h / 2;
    const z1 = s.z + SHIP.h / 2;
    const over = (a) => a.x0 < x1 && a.x1 > x0 && a.y0 < y1 && a.y1 > y0 && a.z0 < z1 && a.z1 > z0;
    // after a respawn the ship is a ghost: nothing hits it
    if (s.inv > 0) return;
    for (let yy = Math.floor(y0); yy <= Math.floor(y1); yy++) {
      const list = this.buckets.get(yy);
      if (!list) continue;
      for (const o of list) if (over(o)) return this.kill('wall', o);
    }
    for (const f of this.world.fields) if (f.on && over(f)) return this.kill('field', f);
    for (const e of this.world.ents) {
      if (!e.alive || Math.abs(e.y - s.y) > 4) continue;
      const ez = e.z + (e.dz || 0);
      if (e.type === 'boss') {
        if (over({ x0: e.x - e.w / 2, x1: e.x + e.w / 2, y0: e.y - e.d / 2, y1: e.y + e.d / 2, z0: e.z, z1: e.z + e.h })) return this.kill('boss');
        continue;
      }
      const shrink = 0.8;
      if (over({ x0: e.x - e.w / 2 * shrink, x1: e.x + e.w / 2 * shrink, y0: e.y - e.d / 2 * shrink, y1: e.y + e.d / 2 * shrink, z0: ez, z1: ez + e.h * shrink })) {
        this.destroy(e);
        return this.kill('crash');
      }
    }
    for (const p of this.bullets) {
      if (Math.abs(p.x - s.x) < SHIP.w / 2 + 0.1 && Math.abs(p.y - s.y) < SHIP.d / 2 + 0.1 && Math.abs(p.z - s.z) < SHIP.h / 2 + 0.15) {
        p.life = 99;
        return this.kill('shot');
      }
    }
  }

  // solidHit returns the first solid crossed by a point moving from y0 to
  // y1 at (x, z), as {y}, or null.
  solidHit(x, y0, y1, z, r) {
    let best = null;
    for (let yy = Math.floor(y0); yy <= Math.floor(y1); yy++) {
      const list = this.buckets.get(yy);
      if (!list) continue;
      for (const o of list) {
        if (x + r < o.x0 || x - r > o.x1 || z + r < o.z0 || z - r > o.z1) continue;
        if (o.y1 < y0 || o.y0 > y1) continue;
        const hy = Math.max(y0, o.y0);
        if (!best || hy < best.y) best = { y: hy, o };
      }
      if (best) return best;
    }
    return best;
  }

  computeAim() {
    const s = this.ship;
    const hit = this.solidHit(s.x, s.y + 1, s.y + 30, s.z + 0.12, 0.05);
    let d = hit ? hit.y - s.y : 30;
    for (const f of this.world.fields) {
      if (f.on && s.x > f.x0 && s.x < f.x1 && s.z > f.z0 && s.z < f.z1 && f.y0 > s.y && f.y0 - s.y < d) d = f.y0 - s.y;
    }
    this.aimDist = d;
    this.aimBlocked = d < 30;
    const locks = [];
    for (const e of this.world.ents) {
      if (!e.alive || e.type === 'silo' && e.armed === false) continue;
      const dy = e.y - s.y;
      if (dy < 1 || dy > d) continue;
      const ez = e.z + (e.dz || 0);
      if (e.type === 'boss') {
        const cz = e.z + e.h * 0.58;
        if (Math.abs(s.x - e.x) < 0.95 && Math.abs(s.z - cz) < 0.8) locks.push(e);
        continue;
      }
      if (Math.abs(s.x - e.x) < e.w / 2 + 0.18 && s.z > ez - 0.2 && s.z < ez + e.h + 0.15) locks.push(e);
    }
    this.locks = locks;
  }

  // insideObstacle reports whether the ship overlaps a wall or a live field.
  insideObstacle() {
    const s = this.ship;
    const x0 = s.x - SHIP.w / 2, x1 = s.x + SHIP.w / 2;
    const y0 = s.y - SHIP.d / 2, y1 = s.y + SHIP.d / 2;
    const z0 = s.z - SHIP.h / 2, z1 = s.z + SHIP.h / 2;
    const over = (a) => a.x0 < x1 && a.x1 > x0 && a.y0 < y1 && a.y1 > y0 && a.z0 < z1 && a.z1 > z0;
    for (let yy = Math.floor(y0); yy <= Math.floor(y1); yy++) {
      const list = this.buckets.get(yy);
      if (list && list.some(over)) return true;
    }
    return this.world.fields.some((f) => f.on && over(f));
  }

  kill(cause, what) {
    const s = this.ship;
    if (this.state !== 'play') return;
    if (s.inv > 0 && cause !== 'fuel') return;
    this.state = 'dead';
    this.stateT = 0;
    s.alive = false;
    this.lives--;
    this.stats.deaths++;
    this.shots.length = 0;
    this.emit('die', { x: s.x, y: s.y, z: s.z, cause, what });
  }

  respawn() {
    if (this.lives <= 0) {
      this.state = 'over';
      this.emit('gameover', {});
      return;
    }
    const s = this.ship;
    this.camY = this.checkpoint;
    s.y = this.camY;
    s.x = W / 2;
    s.z = floorAt(this.world, s.y) ? 2.6 : 4;
    // line up with the opening of the next wall or field, so a crash is
    // never followed by another one straight away
    const h = this.world.hints.find((o) => o.y > s.y && o.y < s.y + 30);
    if (h && h.wins.length) {
      let best = null;
      let bd = Infinity;
      for (const w of h.wins) {
        const cx = (w.x0 + w.x1) / 2;
        const cz = (w.z0 + w.z1) / 2;
        const d = Math.abs(cx - s.x) + Math.abs(cz - s.z);
        if (d < bd) { bd = d; best = { x: cx, z: cz }; }
      }
      s.x = clamp(best.x, SHIP.xmin, SHIP.xmax);
      s.z = clamp(best.z, SHIP.zmin, SHIP.zmax);
    }
    s.vx = s.vz = 0;
    s.alive = true;
    s.inv = 2.6;
    this.bullets.length = 0;
    this.fuel = Math.max(this.fuel, 65);
    // enemies that already flew past the checkpoint are gone; rewind the
    // silos so that they fire again
    for (const e of this.world.ents) {
      if (e.type === 'silo' && e.alive && e.y > s.y) e.armed = true;
      if (e.type === 'missile' || e.type === 'hmissile') e.alive = false;
    }
    this.speed = this.baseSpeed * 0.5;
    this.state = 'play';
    this.stateT = 0;
    this.emit('respawn', {});
  }

  finishLevel() {
    this.state = 'clear';
    this.stateT = 0;
    const fuelBonus = Math.round(this.fuel) * 20;
    const perfect = this.levelDeaths === this.stats.deaths ? 2500 : 0;
    const bonus = Math.round((fuelBonus + 1000 + this.levelN * 250 + perfect) * this.diff.score);
    this.addScore(bonus);
    this.stats.levels++;
    this.emit('clear', { bonus, fuel: Math.round(this.fuel), perfect: perfect > 0, last: this.lastLevel });
  }

  // pilot drives the ship for the attract mode demo (and the level
  // passability test).
  pilot() {
    const s = this.ship;
    let tx = W / 2;
    let tz = 3;
    const hs = this.world.hints;
    let i = hs.findIndex((h) => h.y + 1.6 > s.y - 0.8);
    const cur = i >= 0 && hs[i].y < s.y + 18 ? hs[i] : null;
    const nxt = cur && hs[i + 1] && hs[i + 1].y < s.y + 14 ? hs[i + 1] : null;
    const pick = (h, px, pz) => {
      let best = null;
      let bd = Infinity;
      for (const w of h.wins) {
        const x0 = w.x0 + 0.85;
        const x1 = w.x1 - 0.85;
        const z0 = w.z0 + 0.6;
        const z1 = Math.min(w.z1, ZMAX) - 0.6;
        if (x0 > x1 || z0 > z1) continue;
        const cx = clamp(px, x0, x1);
        const cz = clamp(pz, z0, z1);
        const dd = Math.abs(cx - px) + Math.abs(cz - pz) * 1.2;
        if (dd < bd) { bd = dd; best = { x0, x1, z0, z1, x: (cx + (x0 + x1) / 2) / 2, z: (cz + (z0 + z1) / 2) / 2 }; }
      }
      return best;
    };
    if (cur) {
      const w = pick(cur, s.x, s.z);
      if (w) {
        tx = w.x;
        tz = w.z;
        if (nxt) {
          const w2 = pick(nxt, w.x, w.z);
          if (w2) { tx = clamp(w2.x, w.x0, w.x1); tz = clamp(w2.z, w.z0, w.z1); }
        }
      }
    } else {
      let e = null;
      for (const o of this.world.ents) {
        if (!o.alive || o.y < s.y + 3 || o.y > s.y + 22) continue;
        if (!e || o.y < e.y) e = o;
      }
      if (e) {
        tx = e.x;
        tz = e.type === 'boss' ? e.z + e.h * 0.58 : Math.max(0.6, e.z + (e.dz || 0) + e.h / 2);
      }
    }
    for (const b of this.bullets) {
      if (b.y > s.y - 1 && b.y < s.y + 4 && Math.abs(b.x - s.x) < 1.2 && Math.abs(b.z - s.z) < 1.2) tz += b.z > s.z ? -2 : 2;
    }
    return { x: clamp((tx - s.x) * 1.6, -1, 1), z: clamp((tz - s.z) * 1.6, -1, 1), fire: true };
  }

  // hint returns the next obstacle window ahead (for the altimeter).
  nextHint() {
    const y = this.ship.y;
    return this.world.hints.find((h) => h.y > y - 0.5 && h.y < y + 28) || null;
  }

  result(completed = false) {
    return {
      score: this.score,
      level: this.levelN,
      kills: this.stats.kills,
      accuracy: this.stats.shots ? Math.round((100 * this.stats.hits) / this.stats.shots) : 0,
      completed,
    };
  }
}

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// bucketize indexes solids by the integer y cells they cover.
export function bucketize(solids) {
  const m = new Map();
  for (const o of solids) {
    for (let y = Math.floor(o.y0); y <= Math.floor(o.y1); y++) {
      let l = m.get(y);
      if (!l) m.set(y, (l = []));
      l.push(o);
    }
  }
  return m;
}
