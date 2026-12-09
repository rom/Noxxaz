// Noxxaz: start-up, screens, the game loop and the glue between the
// simulation (game.js), the renderer, the audio and the DOM.

import { Game } from './game.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Music } from './music.js';
import { api } from './api.js';
import { inArcade, framed, exitToArcade } from './arcade.js';
import { DIFFICULTIES, difficulty, startLives } from './difficulty.js';
import { WORLDS, LEVEL_COUNT, level as levelInfo } from './levels.js';
import { THEMES, SHIP_COLORS, theme, shipColor, palette } from './themes.js';
import * as S from './settings.js';
import { ZMAX } from './world.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const app = $('#app');
const canvas = $('#view');

let cfg = {
  title: 'Noxxaz', version: 'dev', difficulties: DIFFICULTIES.map((d) => d.id), defaultDifficulty: 'normal', defaultTheme: 'auto',
  unlockAll: false, music: true, sounds: true, quality: 'auto', attractMode: true, levels: LEVEL_COUNT, perTable: 10, startLives: 3,
};
let settings;
let progress;
let renderer;
let input;
const audio = new Audio();
const music = new Music(audio);

let mode = 'title'; // title | menu | play | paused | over
let game = null; // the player's game
let demo = null; // attract mode game
let token = null;
let stack = []; // open screens
let lastT = 0;
let hiScore = 0;
let pending = []; // timers to clear when a game ends
let musicKey = '';

// ------------------------------------------------------------------ boot

async function boot() {
  if (inArcade) app.classList.add('in-arcade');
  try {
    const c = await api.config();
    if (c) cfg = { ...cfg, ...c };
  } catch { /* offline or static hosting: defaults */ }
  document.title = cfg.title;
  $('#version').textContent = cfg.version ? 'v' + cfg.version : '';
  settings = S.load(cfg);
  progress = S.loadProgress();
  renderer = new Renderer(canvas);
  input = new Input(settings);
  applySettings();
  onResize();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
  setupMenus();
  setupInput();
  input.bindTouch($('.t-stick-zone'), $('.t-stick'), $('.t-knob'), $('.t-fire'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mode === 'play') pause();
      audio.suspend();
    } else audio.resume();
  });
  // the first gesture unlocks audio
  const unlock = () => {
    audio.unlock();
    applyAudio();
    if (!music.timer) playMusicFor();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  showScreen('title');
  updateTitle();
  newDemo();
  app.classList.remove('booting');
  if (framed) try { window.focus(); } catch { /* ignore */ }
  requestAnimationFrame(loop);
}

function onResize() {
  renderer.hudTop = 0;
  renderer.resize();
  updateTouch();
}

function updateTouch() {
  const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const show = settings.touch === 'on' || (settings.touch === 'auto' && coarse);
  const on = show && mode === 'play';
  $('#touch').classList.toggle('hidden', !on);
  // lift the course above the thumbs so the stick never covers the ship
  let pad = 0;
  if (on) {
    const h = window.innerHeight;
    const top = $('#touch .t-stick').getBoundingClientRect().top;
    pad = Math.max(0, Math.min(h * (h > window.innerWidth ? 0.24 : 0.2), h - top - h * 0.02 + 6));
  }
  if (Math.abs(pad - renderer.bottomPad) > 1) { renderer.bottomPad = pad; renderer.resize(); }
}

// ------------------------------------------------------------------ settings

function applySettings() {
  const t = theme(settings.theme);
  const r = document.documentElement.style;
  const ui = t.ui || (game ? themeUiFromWorld(game.lv.world) : themeUiFromWorld(WORLDS[0]));
  r.setProperty('--a', ui.a);
  r.setProperty('--b', ui.b);
  r.setProperty('--hud', String(settings.hudScale));
  renderer.opts.aimLine = settings.aimLine;
  renderer.opts.altPost = settings.altPost;
  renderer.opts.spaceGrid = settings.spaceGrid;
  renderer.opts.shake = settings.shake;
  if (renderer.quality !== settings.quality) renderer.setQuality(settings.quality);
  setPalette();
  applyAudio();
  updateTouch();
  $('#btn-music').classList.toggle('off', !settings.music);
}

function themeUiFromWorld(w) {
  return { a: w.pal.glow, b: w.pal.accent };
}

function setPalette() {
  const g = game || demo;
  const w = g ? g.lv.world : WORLDS[0];
  renderer.setPalette(palette(settings.theme, w), shipColor(settings.shipColor));
  if (!theme(settings.theme).ui) {
    const ui = themeUiFromWorld(w);
    document.documentElement.style.setProperty('--a', ui.a);
    document.documentElement.style.setProperty('--b', ui.b);
  }
}

function applyAudio() {
  audio.sfxOn = settings.sounds;
  audio.musicOn = settings.music;
  audio.sfxVol = settings.sfxVolume;
  audio.musicVol = settings.musicVolume;
  audio.apply();
}

function saveSettings() {
  S.save(settings);
  applySettings();
}

// ------------------------------------------------------------------ music

function playMusicFor() {
  if (!audio.ctx) return;
  let key;
  let song;
  let intensity;
  if (game && (mode === 'play' || mode === 'paused')) {
    key = 'L' + game.levelN;
    if (key !== musicKey) song = music.compose(game.lv.seed, game.lv.world.music, game.lv.index % 4);
    intensity = game.seg.kind === 'S' ? 2 : game.seg.kind === 'B' || game.bossActive ? 3 : 1;
  } else {
    key = 'title';
    if (key !== musicKey) song = music.compose(4242, { ...WORLDS[0].music, tempo: 104 }, 0);
    intensity = 0;
  }
  if (song) {
    music.play(song, intensity);
    musicKey = key;
  } else music.setIntensity(intensity);
}

// ------------------------------------------------------------------ screens

function showScreen(id) {
  for (const s of $$('.screen')) s.classList.add('hidden');
  const el = $('#' + id);
  el.classList.remove('hidden');
  stack = stack.filter((x) => x !== id);
  stack.push(id);
  if (id === 'title') stack = ['title'];
  requestAnimationFrame(() => {
    const f = focusables(el)[0];
    if (f && !(id === 'over' && !$('#name-form').classList.contains('hidden'))) f.focus({ preventScroll: true });
  });
}

function back() {
  audio.play('back');
  const cur = stack.pop();
  if (cur === 'pause') { resume(); return; }
  const prev = stack[stack.length - 1] || (mode === 'paused' ? 'pause' : 'title');
  if (cur === 'title' && !prev) return;
  showScreen(prev);
  if (prev === 'title') updateTitle();
}

function hideScreens() {
  for (const s of $$('.screen')) s.classList.add('hidden');
  stack = [];
}

function focusables(root) {
  return $$('button:not([disabled]), [data-nav], select, input, .lvl:not(.locked)', root)
    .filter((e) => e.offsetParent !== null && !e.closest('.hidden'));
}

function updateTitle() {
  $('#title-diff').textContent = difficulty(settings.difficulty).name;
  const k = settings.keys;
  $('#title-hint').textContent = `${S.keyLabel(k.left[0])}${S.keyLabel(k.right[0])} steer · ${S.keyLabel(k.up[0])}${S.keyLabel(k.down[0])} climb / dive · ${S.keyLabel(k.fire[0])} fire · ${S.keyLabel(k.pause[0])} pause`;
}

function cycleDifficulty(dir) {
  const i = DIFFICULTIES.findIndex((d) => d.id === settings.difficulty);
  settings.difficulty = DIFFICULTIES[(i + dir + DIFFICULTIES.length) % DIFFICULTIES.length].id;
  S.save(settings);
  updateTitle();
  audio.play('move');
  toast(difficulty(settings.difficulty).blurb);
}

let toastT = 0;
function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

function maxUnlocked() {
  if (cfg.unlockAll) return LEVEL_COUNT;
  return Math.max(1, Math.min(LEVEL_COUNT, progress.max || 1));
}

function buildLevelGrid() {
  const g = $('#level-grid');
  g.innerHTML = '';
  const max = maxUnlocked();
  $('#levels-sub').textContent = `${difficulty(settings.difficulty).name} · ${max} of ${LEVEL_COUNT} unlocked`;
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const lv = levelInfo(n);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lvl' + (lv.boss ? ' boss' : '') + (n > max ? ' locked' : '');
    b.style.setProperty('--wc', lv.world.pal.wall + 'aa');
    b.innerHTML = `<span class="n">${n}</span><span class="nm"></span>`;
    b.querySelector('.nm').textContent = lv.name;
    b.title = `${lv.world.name}: ${lv.name}`;
    if (n > max) b.disabled = true;
    b.addEventListener('click', () => startGame(n));
    g.appendChild(b);
  }
}

async function showScores(diff = settings.difficulty) {
  const tabs = $('#score-tabs');
  tabs.innerHTML = '';
  for (const d of DIFFICULTIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (d.id === diff ? ' active' : '');
    b.textContent = d.name;
    b.addEventListener('click', () => { audio.play('move'); showScores(d.id); });
    tabs.appendChild(b);
  }
  const body = $('#score-body');
  body.innerHTML = '<tr><td colspan="6" class="empty">Loading…</td></tr>';
  try {
    const r = await api.scores(diff);
    fillScores(body, r.scores || [], -1, true);
  } catch {
    body.innerHTML = '<tr><td colspan="6" class="empty">The score table is not available.</td></tr>';
  }
}

function fillScores(body, list, me, full) {
  body.innerHTML = '';
  if (!list.length) {
    body.innerHTML = `<tr><td colspan="6" class="empty">No scores yet. Be the first!</td></tr>`;
    return;
  }
  list.forEach((e, i) => {
    const tr = document.createElement('tr');
    if (i === me) tr.className = 'me';
    const cells = [String(i + 1), e.name, e.score.toLocaleString(), (e.completed ? '★ ' : '') + e.level];
    if (full) cells.push(e.accuracy ? e.accuracy + '%' : '', e.date ? new Date(e.date).toLocaleDateString() : '');
    cells.forEach((c, k) => {
      const td = document.createElement('td');
      td.textContent = c;
      if (k >= 2) td.className = 'r' + (k >= 4 ? ' hide-s' : '');
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function buildSettings() {
  // key bindings
  const b = $('#bindings');
  b.innerHTML = '';
  for (const a of S.ACTIONS) {
    const l = document.createElement('div');
    l.textContent = a.name;
    b.appendChild(l);
    for (let slot = 0; slot < 2; slot++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bind';
      btn.textContent = S.keyLabel(settings.keys[a.id][slot]);
      btn.addEventListener('click', () => {
        btn.classList.add('wait');
        btn.textContent = 'Press a key';
        input.capture = (code) => {
          btn.classList.remove('wait');
          if (code !== 'Escape' || a.id === 'pause') {
            if (code === 'Backspace' || code === 'Delete') {
              settings.keys[a.id].splice(slot, 1);
            } else {
              for (const o of S.ACTIONS) settings.keys[o.id] = settings.keys[o.id].filter((c) => c !== code || o.id === a.id);
              const k = settings.keys[a.id];
              k[slot] = code;
              settings.keys[a.id] = k.filter(Boolean);
            }
            saveSettings();
          }
          buildSettings();
          updateTitle();
          setTimeout(() => b.querySelectorAll('.bind')[S.ACTIONS.indexOf(a) * 2 + slot]?.focus(), 0);
        };
      });
      b.appendChild(btn);
    }
  }
  // themes and ship colours
  const ts = $('#set-theme');
  ts.innerHTML = THEMES.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  const sw = $('#ship-colors');
  sw.innerHTML = '';
  for (const c of SHIP_COLORS) {
    const s = document.createElement('button');
    s.type = 'button';
    s.className = 'swatch' + (settings.shipColor === c.id ? ' on' : '');
    s.style.background = c.hull;
    s.style.color = c.hull;
    s.title = c.name;
    s.setAttribute('aria-label', c.name);
    s.addEventListener('click', () => { settings.shipColor = c.id; saveSettings(); buildSettings(); audio.play('select'); });
    sw.appendChild(s);
  }
  for (const el of $$('[data-set]')) {
    const k = el.dataset.set;
    if (el.type === 'checkbox') el.checked = !!settings[k];
    else el.value = String(settings[k]);
  }
}

function buildHelp() {
  const ul = $('#help-keys');
  ul.innerHTML = '';
  for (const a of S.ACTIONS) {
    const li = document.createElement('li');
    li.innerHTML = '<span></span><kbd></kbd>';
    li.firstChild.textContent = a.name;
    li.lastChild.textContent = settings.keys[a.id].map(S.keyLabel).join(' / ');
    ul.appendChild(li);
  }
}

function setupMenus() {
  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    audio.unlock();
    if (act !== 'difficulty') audio.play('select');
    switch (act) {
      case 'play': startGame(1); break;
      case 'levels': buildLevelGrid(); showScreen('levels'); break;
      case 'difficulty': cycleDifficulty(e.offsetX < el.clientWidth / 3 ? -1 : 1); break;
      case 'scores': showScores(); showScreen('scores'); break;
      case 'settings': buildSettings(); showScreen('settings'); break;
      case 'help': buildHelp(); showScreen('help'); break;
      case 'arcade': leaveToArcade(); break;
      case 'back': back(); break;
      case 'resume': resume(); break;
      case 'restart': restartLevel(); break;
      case 'quit': quitToTitle(); break;
      case 'again': startGame(game ? game.startLevel : 1); break;
      case 'reset-keys': settings.keys = JSON.parse(JSON.stringify(S.DEFAULT_KEYS)); saveSettings(); buildSettings(); updateTitle(); break;
    }
  });
  for (const el of $$('[data-set]')) {
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      const k = el.dataset.set;
      if (el.type === 'checkbox') settings[k] = el.checked;
      else if (el.type === 'range') settings[k] = Number(el.value);
      else settings[k] = el.value;
      saveSettings();
    });
  }
  $$('#set-tabs .tab').forEach((t) => t.addEventListener('click', () => {
    $$('#set-tabs .tab').forEach((x) => x.classList.toggle('active', x === t));
    $$('.set-page').forEach((p) => p.classList.toggle('hidden', p.dataset.page !== t.dataset.tab));
    audio.play('move');
  }));
  $('#btn-pause').addEventListener('click', () => (mode === 'play' ? pause() : mode === 'paused' ? resume() : null));
  $('#btn-music').addEventListener('click', toggleMusic);
  $('#name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitScore($('#name-input').value);
  });
}

function toggleMusic() {
  settings.music = !settings.music;
  saveSettings();
  toast(settings.music ? 'Music on' : 'Music off', 1000);
}

function setupInput() {
  input.on('pause', () => {
    if (input.capture) return;
    if (mode === 'play') pause();
    else if (mode === 'paused' && stack[stack.length - 1] === 'pause') resume();
  });
  input.on('music', () => { if (!input.capture && document.activeElement?.tagName !== 'INPUT') toggleMusic(); });
  input.on('key', (e) => {
    if (input.capture) return;
    if (e.code === 'KeyF' && !framed && document.activeElement?.tagName !== 'INPUT') toggleFullscreen();
    if (mode === 'play') return;
    const nav = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Escape: 'back', Backspace: 'back' }[e.code];
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' && document.activeElement.type === 'text') return;
    if (tag === 'INPUT' && document.activeElement.id === 'name-input') return;
    if (nav) {
      if (nav === 'back' && input.bound('pause', e.code) && mode === 'paused') return; // handled by pause
      e.preventDefault();
      menuNav(nav);
    }
  });
  input.on('nav', (d) => {
    if (mode === 'play') return;
    if (d === 'ok') {
      const a = document.activeElement;
      if (a && a !== document.body) a.click();
      return;
    }
    menuNav(d);
  });
}

function menuNav(d) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (d === 'back') {
    if (top === 'title') return;
    if (top === 'over') return;
    back();
    return;
  }
  const el = $('#' + top);
  const list = focusables(el);
  if (!list.length) return;
  const a = document.activeElement;
  let i = list.indexOf(a);
  if ((d === 'left' || d === 'right') && a) {
    const dir = d === 'left' ? -1 : 1;
    if (a.dataset.act === 'difficulty') { cycleDifficulty(dir); return; }
    if (a.tagName === 'SELECT') {
      a.selectedIndex = (a.selectedIndex + dir + a.options.length) % a.options.length;
      a.dispatchEvent(new Event('change'));
      audio.play('move');
      return;
    }
    if (a.type === 'range') {
      a.value = String(Number(a.value) + dir * Number(a.step || 0.1));
      a.dispatchEvent(new Event('input'));
      return;
    }
    if (a.classList.contains('tab') || a.classList.contains('swatch')) {
      const sibs = focusables(a.parentElement);
      const k = sibs.indexOf(a);
      const n = sibs[(k + dir + sibs.length) % sibs.length];
      n.focus();
      n.click();
      return;
    }
    if (a.classList.contains('lvl')) {
      i += dir;
    } else return;
  } else if (d === 'up' || d === 'down') {
    if (a && a.classList.contains('lvl')) {
      const cols = Math.max(1, Math.round(a.parentElement.clientWidth / (a.offsetWidth + 6)));
      const all = $$('.lvl', a.parentElement);
      const k = all.indexOf(a) + (d === 'up' ? -cols : cols);
      if (k >= 0 && k < all.length && !all[k].disabled) { all[k].focus(); audio.play('move'); return; }
      if (k < all.length && k >= 0) return;
    }
    i += d === 'up' ? -1 : 1;
  }
  i = (i + list.length) % list.length;
  list[i].focus({ preventScroll: false });
  audio.play('move');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function leaveToArcade() {
  if (game && (mode === 'play' || mode === 'paused')) endGame(false, true, true);
  music.stop();
  exitToArcade();
}

// ------------------------------------------------------------------ game flow

function newDemo() {
  if (!cfg.attractMode) { demo = null; return; }
  const n = 1 + Math.floor(Math.random() * Math.min(LEVEL_COUNT, 12));
  demo = new Game({ level: n, diff: difficulty('easy'), lives: 99, autopilot: true });
  demo.events.length = 0;
  setPalette();
}

async function startGame(n) {
  audio.unlock();
  clearPending();
  const d = difficulty(settings.difficulty);
  game = new Game({ level: n, diff: d, lives: startLives(d, cfg.startLives) });
  game.startLevel = n;
  demo = null;
  mode = 'play';
  input.playing = true;
  input.reset();
  hideScreens();
  $('#hud').classList.remove('hidden');
  $('#altimeter').classList.remove('hidden');
  $('#boss-bar').classList.add('hidden');
  buildProgressMarks();
  setPalette();
  updateTouch();
  musicKey = '';
  playMusicFor();
  hiScore = 0;
  token = null;
  try {
    const r = await api.round(d.id, n);
    token = r.token;
  } catch { token = null; }
  api.scores(d.id).then((r) => {
    const l = r.scores || [];
    hiScore = l.length ? l[0].score : 0;
  }).catch(() => {});
}

function buildProgressMarks() {
  const bar = $('.progress');
  $$('.seg', bar).forEach((x) => x.remove());
  const w = game.world;
  for (const s of w.segs.slice(1)) {
    const m = document.createElement('span');
    m.className = 'seg';
    m.style.left = (100 * s.y0) / w.length + '%';
    bar.appendChild(m);
  }
}

function pause() {
  if (mode !== 'play') return;
  mode = 'paused';
  input.playing = false;
  input.reset();
  showScreen('pause');
  audio.music && audio.music.gain.setTargetAtTime(settings.music ? settings.musicVolume * 0.15 : 0, audio.ctx.currentTime, 0.1);
  updateTouch();
}

function resume() {
  if (mode !== 'paused') return;
  hideScreens();
  mode = 'play';
  input.playing = true;
  input.reset();
  applyAudio();
  updateTouch();
  lastT = performance.now();
}

function restartLevel() {
  if (!game) return;
  const n = game.levelN;
  const d = game.diff;
  const g = new Game({ level: n, diff: d, lives: game.lives > 0 ? Math.max(game.lives, 1) : startLives(d, cfg.startLives), score: 0 });
  g.startLevel = n;
  game = g;
  clearPending();
  hideScreens();
  mode = 'play';
  input.playing = true;
  $('#boss-bar').classList.add('hidden');
  buildProgressMarks();
  musicKey = '';
  playMusicFor();
  applyAudio();
  updateTouch();
  // a restarted level is a new round for the score table
  api.round(d.id, n).then((r) => { token = r.token; }).catch(() => { token = null; });
}

function quitToTitle() {
  if (game && (mode === 'play' || mode === 'paused')) endGame(false, true);
  clearPending();
  game = null;
  mode = 'title';
  input.playing = false;
  $('#hud').classList.add('hidden');
  $('#altimeter').classList.add('hidden');
  $('#boss-bar').classList.add('hidden');
  $('#banner').classList.add('hidden');
  updateTouch();
  applyAudio();
  newDemo();
  musicKey = '';
  playMusicFor();
  showScreen('title');
  updateTitle();
}

function clearPending() {
  for (const t of pending) clearTimeout(t);
  pending = [];
}

function later(ms, f) {
  pending.push(setTimeout(f, ms));
}

// endGame finishes a run. silent: the player quit; the score is still
// reported so that it is not lost, except inside the arcade launcher when
// the player stays in the game: the launcher reads every submitted score as
// "round over" and returns to its lobby.
function endGame(completed, silent = false, leaving = false) {
  if (!game || game.ended) return;
  game.ended = true;
  const res = game.result(completed);
  res.difficulty = game.diff.id;
  if (silent) {
    if (res.score > 0 && token && (leaving || !framed)) api.submit({ name: settings.name || 'Pilot', ...res, token }).catch(() => {});
    return;
  }
  mode = 'over';
  input.playing = false;
  updateTouch();
  $('#over-title').textContent = completed ? 'Victory!' : 'Game over';
  const st = $('#over-stats');
  st.innerHTML = '';
  for (const [k, v] of [['Score', res.score.toLocaleString()], ['Level', res.level], ['Kills', res.kills], ['Accuracy', res.accuracy + '%'], ['Difficulty', game.diff.name]]) {
    const d = document.createElement('div');
    d.className = 'stat';
    d.innerHTML = '<div class="k"></div><div class="v"></div>';
    d.firstChild.textContent = k;
    d.lastChild.textContent = String(v);
    st.appendChild(d);
  }
  $('#over-msg').textContent = '';
  $('#over-table').classList.add('hidden');
  $('#name-form').classList.add('hidden');
  game.final = res;
  showScreen('over');
  if (completed) audio.play('clear'); else audio.play('gameover');
  if (res.score <= 0 || !token) {
    if (!token && res.score > 0) $('#over-msg').textContent = 'The score server could not be reached; this score is not recorded.';
    return;
  }
  api.scores(res.difficulty).then((r) => {
    const l = r.scores || [];
    const q = l.length < cfg.perTable || res.score > l[l.length - 1].score;
    if (q) {
      $('#name-form').classList.remove('hidden');
      const inp = $('#name-input');
      inp.value = settings.name || '';
      setTimeout(() => { inp.focus(); inp.select(); }, 50);
    } else {
      $('#over-msg').textContent = 'Not quite a Top 10 score this time.';
      submitScore(settings.name || 'Pilot', true);
    }
  }).catch(() => submitScore(settings.name || 'Pilot', true));
}

async function submitScore(name, quiet = false) {
  if (!game || !game.final || game.submitted) return;
  const clean = name.trim().replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 16) || 'Pilot';
  game.submitted = true;
  if (!quiet) {
    settings.name = clean;
    S.save(settings);
  }
  try {
    const r = await api.submit({ name: clean, ...game.final, token });
    if (!quiet) {
      $('#name-form').classList.add('hidden');
      $('#over-msg').textContent = r.accepted ? `Rank ${r.rank} on ${difficulty(game.final.difficulty).name}!` : 'Not quite a Top 10 score this time.';
      fillScores($('#over-body'), r.scores || [], r.rank - 1, false);
      $('#over-table').classList.remove('hidden');
      const f = focusables($('#over'))[0];
      if (f) f.focus();
    }
  } catch (e) {
    if (!quiet) {
      $('#over-msg').textContent = 'The score could not be saved: ' + e.message;
      $('#name-form').classList.add('hidden');
    }
  }
}

// ------------------------------------------------------------------ events

function status(msg, ms = 1500, warn = false) {
  const s = $('#status');
  s.textContent = msg;
  s.classList.toggle('warn', warn);
  s.classList.add('show');
  clearTimeout(status.t);
  status.t = setTimeout(() => s.classList.remove('show'), ms);
}

function banner(kicker, title, sub = '', tip = '', ms = 3200) {
  const b = $('#banner');
  $('#banner-kicker').textContent = kicker;
  $('#banner-title').textContent = title;
  $('#banner-sub').textContent = sub;
  $('#banner-tip').textContent = tip;
  b.classList.remove('hidden');
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  clearTimeout(banner.t);
  banner.t = setTimeout(() => b.classList.add('hidden'), ms);
}

function pan(x) { return (x / 12) * 1.4 - 0.7; }

function handleEvents(g, live) {
  for (const ev of g.events) {
    renderer.event(ev, g);
    if (!live) continue;
    switch (ev.t) {
      case 'level':
        setPalette();
        banner(`Level ${ev.n} · ${ev.world}`, ev.name, difficulty(g.diff.id).name, ev.tip, 3600);
        musicKey = '';
        playMusicFor();
        break;
      case 'segment':
        playMusicFor();
        if (ev.kind === 'S') status('OPEN SPACE', 1400);
        else if (ev.kind === 'F') status('FORTRESS', 1400);
        break;
      case 'shot': audio.play('shot', pan(ev.x)); break;
      case 'efire': audio.play(ev.kind === 'laser' ? 'laser' : 'efire', pan(ev.x)); break;
      case 'hit': audio.play('hit', pan(ev.x)); break;
      case 'spark': audio.play(ev.armor ? 'armor' : ev.field ? 'fieldhit' : 'spark', pan(ev.x)); break;
      case 'explode': audio.play('explode', pan(ev.x), ev.size > 1.5 ? 1.5 : 1); input.rumble(0.3, 100); break;
      case 'fuel': audio.play('fuel'); break;
      case 'lowfuel':
        audio.play('lowfuel');
        status(ev.level < 10 ? 'FUEL CRITICAL' : 'LOW FUEL', 800, true);
        break;
      case 'launch': audio.play('launch', pan(ev.x)); if (!ev.boss) status('MISSILE!', 700, true); break;
      case 'fieldoff': audio.play('fieldoff'); status('BARRIER DOWN', 1200); break;
      case 'extra': audio.play('extra'); status('EXTRA SHIP', 1500); break;
      case 'die':
        audio.play('die');
        input.rumble(1, 450);
        if (ev.cause === 'fuel') status('OUT OF FUEL', 1600, true);
        break;
      case 'respawn': audio.play('respawn'); break;
      case 'boss':
        audio.play('boss');
        status('WARNING', 2400, true);
        $('#boss-name').textContent = ev.name.toUpperCase();
        $('#boss-bar').classList.remove('hidden');
        $('#boss-fill').style.width = '100%';
        playMusicFor();
        break;
      case 'bosshit':
        audio.play('bosshit', pan(ev.x));
        $('#boss-fill').style.width = (100 * Math.max(0, ev.hp)) / ev.max + '%';
        break;
      case 'bossfire': audio.play('bossfire'); break;
      case 'bossdown':
        audio.play('big');
        input.rumble(1, 900);
        later(1600, () => $('#boss-bar').classList.add('hidden'));
        status('COLOSSUS DESTROYED', 2500);
        music.setIntensity(1);
        break;
      case 'clear': {
        audio.play('clear');
        const next = g.levelN + 1;
        progress.max = Math.max(progress.max || 1, Math.min(LEVEL_COUNT, next));
        S.saveProgress(progress);
        banner('Level clear', g.lv.name, `Bonus ${ev.bonus.toLocaleString()}${ev.perfect ? ' · Flawless' : ''}`, `Fuel left ${ev.fuel}%`, 3400);
        later(3600, () => {
          if (!game || game !== g) return;
          if (ev.last) endGame(true);
          else g.loadLevel(next);
        });
        break;
      }
      case 'gameover':
        later(800, () => { if (game === g) endGame(false); });
        break;
    }
  }
  g.events.length = 0;
}

// ------------------------------------------------------------------ HUD

const hudCache = {};
function setText(id, v) {
  if (hudCache[id] === v) return;
  hudCache[id] = v;
  document.getElementById(id).textContent = v;
}

function updateHud(g) {
  setText('hud-score', g.score.toLocaleString());
  setText('hud-hi', Math.max(hiScore, g.score).toLocaleString());
  setText('hud-level', `Level ${g.levelN} · ${g.lv.name}`);
  const lives = Math.max(0, g.lives - (g.state === 'dead' ? 0 : 1));
  if (hudCache.lives !== lives) {
    hudCache.lives = lives;
    $('#hud-lives').innerHTML = '<i></i>'.repeat(Math.min(lives, 9));
  }
  const f = Math.max(0, Math.round(g.fuel));
  if (hudCache.fuel !== f) {
    hudCache.fuel = f;
    $('#hud-fuel').style.width = f + '%';
    $('.fuel').classList.toggle('low', f <= 25);
  }
  const p = Math.min(100, (100 * g.camY) / g.world.length).toFixed(1);
  if (hudCache.prog !== p) {
    hudCache.prog = p;
    $('#hud-progress').style.width = p + '%';
    $('#hud-progress-ship').style.left = p + '%';
  }
  // altimeter
  const s = g.ship;
  const z = Math.round((s.z / ZMAX) * 1000) / 10;
  if (hudCache.alt !== z) {
    hudCache.alt = z;
    $('#alt-ship').style.bottom = z + '%';
    setText('alt-value', (s.z * 100).toFixed(0));
  }
  const h = g.nextHint();
  const key = h ? h.y + ':' + h.wins.length : '';
  if (hudCache.hint !== key) {
    hudCache.hint = key;
    const box = $('#alt-wins');
    box.innerHTML = '';
    if (h) {
      for (const w of h.wins) {
        const d = document.createElement('div');
        d.className = 'alt-win';
        const z0 = Math.max(0, w.z0) / ZMAX;
        const z1 = Math.min(ZMAX, w.z1) / ZMAX;
        d.style.bottom = z0 * 100 + '%';
        d.style.height = Math.max(1, (z1 - z0) * 100) + '%';
        box.appendChild(d);
      }
    }
  }
  let danger = false;
  if (h && h.y - s.y < 10) danger = !h.wins.some((w) => s.z > w.z0 + 0.2 && s.z < w.z1 - 0.2);
  if (hudCache.danger !== danger) {
    hudCache.danger = danger;
    $('#alt-ship').classList.toggle('danger', danger);
  }
}

// ------------------------------------------------------------------ loop

function loop(t) {
  const dt = Math.min(0.05, Math.max(0, (t - (lastT || t)) / 1000));
  lastT = t;
  input.poll();
  let g = null;
  if (game && (mode === 'play' || mode === 'paused' || mode === 'over')) {
    g = game;
    if (mode === 'play') g.update(dt, input.state());
    handleEvents(g, true);
    updateHud(g);
  } else if (demo) {
    g = demo;
    demo.update(dt, {});
    handleEvents(demo, false);
    if (demo.state === 'over' || (demo.state === 'clear' && demo.stateT > 3)) newDemo();
  }
  renderer.frame(g, mode === 'paused' ? 0 : dt);
  requestAnimationFrame(loop);
}

if (new URLSearchParams(location.search).has('debug')) {
  window.nox = { get game() { return game; }, startGame, get renderer() { return renderer; } };
}

boot();
