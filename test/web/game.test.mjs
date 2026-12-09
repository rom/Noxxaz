// Tests of the browser game logic. Run with: node --test test/web/
import test from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../../web/js/game.js';
import { buildLevel, W, ZMAX, SHIP } from '../../web/js/world.js';
import { level, LEVEL_COUNT, WORLDS } from '../../web/js/levels.js';
import { DIFFICULTIES, difficulty, startLives } from '../../web/js/difficulty.js';
import { behind, depthSort, View } from '../../web/js/iso.js';
import { Music } from '../../web/js/music.js';

test('there are at least 20 levels, each with a name, a world and a plan', () => {
  assert.ok(LEVEL_COUNT >= 20);
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const lv = level(n);
    assert.equal(lv.n, n);
    assert.ok(lv.name && lv.tip);
    assert.ok(WORLDS.includes(lv.world));
    assert.ok(lv.plan.length >= 3);
  }
  // a boss closes every world
  for (let w = 0; w < WORLDS.length; w++) assert.ok(level(w * 4 + 4).boss);
});

test('six difficulty tiers from super easy to insane', () => {
  assert.deepEqual(DIFFICULTIES.map((d) => d.id), ['super-easy', 'easy', 'normal', 'hard', 'super-hard', 'insane']);
  for (let i = 1; i < DIFFICULTIES.length; i++) {
    const a = DIFFICULTIES[i - 1];
    const b = DIFFICULTIES[i];
    assert.ok(b.speed >= a.speed && b.fire >= a.fire && b.gap <= a.gap && b.score >= a.score, b.id);
  }
  assert.equal(difficulty('nope').id, 'normal');
  assert.equal(startLives(difficulty('insane'), 1), 1);
  assert.equal(startLives(difficulty('super-easy'), 3), 5);
});

test('levels are laid out deterministically', () => {
  const a = buildLevel(level(7), difficulty('normal'));
  const b = buildLevel(level(7), difficulty('normal'));
  assert.equal(JSON.stringify(a.solids), JSON.stringify(b.solids));
  assert.equal(a.ents.length, b.ents.length);
});

test('every wall and field leaves a window the ship fits through', () => {
  for (const d of DIFFICULTIES) {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const w = buildLevel(level(n), d);
      for (const h of w.hints) {
        const ok = h.wins.some((win) => win.x1 - win.x0 > SHIP.w + 0.3 && Math.min(win.z1, ZMAX) - Math.max(win.z0, SHIP.zmin - 0.2) > SHIP.h + 0.3);
        assert.ok(ok, `${d.id} level ${n} obstacle at y=${h.y.toFixed(1)}`);
      }
      // ground targets stand on the floor, inside the fortress
      for (const e of w.ents) {
        if (!e.ground) continue;
        assert.ok(e.x > 0 && e.x < W, `ground target outside the floor (${e.type})`);
        assert.ok(w.floors.some((f) => e.y >= f.y0 && e.y < f.y1), `${e.type} off the floor in level ${n}`);
      }
      assert.ok(w.exitY > 0 && w.exitY < w.length);
    }
  }
});

test('the autopilot finishes early levels on normal', () => {
  for (const n of [1, 2, 4, 9]) {
    const g = new Game({ level: n, diff: difficulty('normal'), lives: 99, autopilot: true });
    let t = 0;
    while (g.state !== 'clear' && g.state !== 'over' && t < 300) {
      g.update(1 / 30, {});
      g.events.length = 0;
      t += 1 / 30;
    }
    assert.equal(g.state, 'clear', `level ${n} not finished (deaths ${g.stats.deaths})`);
    assert.ok(g.stats.deaths < 20, `level ${n}: ${g.stats.deaths} deaths`);
    assert.ok(g.score > 0);
  }
});

test('flying into a wall costs a life, then the ship respawns', () => {
  const g = new Game({ level: 1, diff: difficulty('normal'), lives: 3 });
  const gate = g.world.hints[0];
  // fly straight at the wall next to the opening
  const win = gate.wins[0];
  g.ship.x = win.x0 > 3 ? 1 : W - 1;
  g.ship.z = 2;
  let died = false;
  for (let i = 0; i < 2000 && !died; i++) {
    g.update(1 / 60, { x: 0, z: 0, fire: false });
    if (g.events.some((e) => e.t === 'die')) died = true;
    g.events.length = 0;
  }
  assert.ok(died);
  assert.equal(g.lives, 2);
  g.events.length = 0;
  for (let i = 0; i < 170; i++) g.update(1 / 60, {});
  assert.ok(g.events.some((e) => e.t === 'respawn'));
  assert.equal(g.ship.inv > 2, true);
});

test('a respawn never runs straight into a wall or a field', () => {
  for (const id of ['normal', 'insane']) {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const probe = new Game({ level: n, diff: difficulty(id), lives: 9 });
      for (const c of probe.world.checkpoints) {
        if (probe.world.bossStop !== null && c > probe.world.bossStop - 12) continue;
        const g = new Game({ level: n, diff: difficulty(id), lives: 9 });
        g.checkpoint = c;
        g.respawn();
        g.events.length = 0;
        // lined up with the next opening
        const h = g.world.hints.find((o) => o.y > g.ship.y && o.y < g.ship.y + 30);
        if (h) {
          assert.ok(h.wins.some((w) => g.ship.x >= w.x0 && g.ship.x <= w.x1 && g.ship.z >= w.z0 && g.ship.z <= w.z1),
            `${id} level ${n}: respawn at checkpoint ${c} is not in an opening`);
        }
        // hands off the controls: nothing may kill the ship while it is
        // invulnerable
        for (let i = 0; i < 150; i++) g.update(1 / 60, { x: 0, z: 0, fire: false });
        const die = g.events.find((e) => e.t === 'die');
        assert.ok(!die, `${id} level ${n}: died at checkpoint ${c} (${die && die.cause})`);
      }
    }
  }
});

test('the ship is a ghost while invulnerable and never turns solid inside a wall', () => {
  const g = new Game({ level: 1, diff: difficulty('normal'), lives: 3 });
  const wall = g.world.solids.find((o) => o.kind === 'wall' && o.x1 - o.x0 > 2 && o.z0 < 1);
  g.camY = g.ship.y = wall.y0 - 0.2;
  g.ship.x = (wall.x0 + wall.x1) / 2;
  g.ship.z = 0.5;
  g.ship.inv = 0.5;
  for (let i = 0; i < 30; i++) g.update(1 / 60, { x: 0, z: 0, fire: false });
  assert.equal(g.state, 'play');
  if (g.insideObstacle()) assert.ok(g.ship.inv > 0);
});

test('shooting a fuel tank refuels and scores', () => {
  const g = new Game({ level: 1, diff: difficulty('normal'), lives: 3 });
  const tank = g.world.ents.find((e) => e.type === 'tank');
  g.camY = tank.y - 10;
  g.ship.x = tank.x;
  g.ship.z = 0.9;
  g.fuel = 40;
  g.ship.inv = 0;
  g.world.solids.length = 0;
  g.buckets = new Map();
  for (let i = 0; i < 240 && tank.alive; i++) g.update(1 / 60, { x: 0, z: 0, fire: true });
  assert.equal(tank.alive, false);
  assert.ok(g.fuel > 60);
  assert.ok(g.score >= 300);
  assert.ok(g.events.some((e) => e.t === 'fuel'));
});

test('running out of fuel loses a life', () => {
  const g = new Game({ level: 1, diff: difficulty('normal'), lives: 2 });
  g.fuel = 0.01;
  g.update(0.05, {});
  assert.equal(g.state, 'dead');
  assert.ok(g.events.some((e) => e.t === 'die' && e.cause === 'fuel'));
});

test('the boss only takes damage in its core', () => {
  const g = new Game({ level: 4, diff: difficulty('normal'), lives: 3 });
  const b = g.boss;
  assert.ok(b);
  g.bossActive = true;
  const hp = b.hp;
  g.hitBoss(b, { x: b.x + 2, y: b.y, z: b.z + 1 });
  assert.equal(b.hp, hp);
  g.hitBoss(b, { x: b.x, y: b.y, z: b.z + b.h * 0.58 });
  assert.equal(b.hp, hp - 1);
});

test('extra ships are awarded for points', () => {
  const g = new Game({ level: 1, diff: difficulty('normal'), lives: 3 });
  g.addScore(31000);
  assert.equal(g.lives, 4);
});

test('scores stay within the server plausibility bound', () => {
  // the server accepts at most 1200 points per second plus 5000
  for (const d of [difficulty('normal'), difficulty('insane')]) {
    const g = new Game({ level: 1, diff: d, lives: 99, autopilot: true });
    let t = 0;
    while (g.state !== 'over' && t < 240) {
      g.update(1 / 30, {});
      g.events.length = 0;
      t += 1 / 30;
      if (g.state === 'clear' && g.stateT > 1) { if (g.lastLevel) break; g.loadLevel(g.levelN + 1); }
      assert.ok(g.score <= 1200 * t + 5000, `${d.id}: ${g.score} after ${t.toFixed(0)}s`);
    }
  }
});

test('depth order: nearer boxes are drawn later', () => {
  const box = (x0, x1, y0, y1, z0, z1) => ({ x0, x1, y0, y1, z0, z1 });
  // a wall ahead of the ship is behind it
  assert.ok(behind(box(0, 12, 10, 11, 0, 8), box(5, 6, 5, 6, 2, 3)));
  // the ship above a low wall it has passed is in front of it
  assert.ok(behind(box(0, 12, 4, 5, 0, 2), box(5, 6, 4.2, 5.2, 2.5, 3)));
  // the near side (+x) is in front
  assert.ok(behind(box(0, 1, 0, 1, 0, 1), box(2, 3, 0, 1, 0, 1)));
  const v = new View();
  v.resize(1280, 720);
  const items = [box(0, 12, 10, 11, 0, 8), box(5, 6, 5, 6, 2, 3), box(5, 6, 12, 13, 0, 1)].map((b) => v.rect(b));
  const order = depthSort(items.slice());
  assert.ok(order.indexOf(items[2]) < order.indexOf(items[0]), 'object behind the wall first');
  assert.ok(order.indexOf(items[0]) < order.indexOf(items[1]), 'wall before the ship');
});

test('the view keeps the fortress on screen for phones, tablets and TVs', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1920, 1080], [3840, 2160]]) {
    const v = new View();
    v.resize(w, h);
    for (const x of [0, W]) {
      const sx = v.sx(x, 0);
      const sy = v.sy(x, 0, 0);
      assert.ok(sx >= -1 && sx <= w + 1 && sy >= -1 && sy <= h + 1, `${w}x${h}: floor corner off screen`);
    }
    const [y0, y1] = v.yRange();
    assert.ok(y1 - y0 > 15, `${w}x${h}: only ${y1 - y0} units visible`);
  }
});

test('touch controls lift the course so the thumbs do not cover the ship', () => {
  const pad = 140;
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const v = new View();
    v.resize(w, h, 0, pad);
    for (const x of [0, W / 2, W]) {
      assert.ok(v.sy(x, 0, 0) <= h - pad, `${w}x${h}: ship at x=${x} under the controls`);
    }
  }
});

test('every level has its own tune', () => {
  const m = new Music({ ctx: null });
  const seen = new Set();
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const lv = level(n);
    const s = m.compose(lv.seed, lv.world.music, lv.index % 4);
    assert.ok(s.tempo > 90 && s.tempo < 170);
    seen.add(JSON.stringify([s.motif, s.prog, s.root, s.tempo]));
  }
  assert.equal(seen.size, LEVEL_COUNT);
});
