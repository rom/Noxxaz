// Player settings, kept in localStorage.

import { N_, t } from './i18n.js';

export const ACTIONS = [
  { id: 'left', name: N_('Steer left') },
  { id: 'right', name: N_('Steer right') },
  { id: 'up', name: N_('Climb') },
  { id: 'down', name: N_('Dive') },
  { id: 'fire', name: N_('Fire') },
  { id: 'pause', name: N_('Pause') },
  { id: 'music', name: N_('Music on/off') },
];

export const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  fire: ['Space', 'KeyJ'],
  pause: ['KeyP', 'Escape'],
  music: ['KeyM'],
};

const KEY = 'noxxaz.settings.v1';

export function defaults(server = {}) {
  return {
    name: '',
    difficulty: server.defaultDifficulty || 'normal',
    theme: server.defaultTheme || 'auto',
    shipColor: 'cyan',
    quality: server.quality || 'auto',
    music: server.music !== false,
    sounds: server.sounds !== false,
    musicVolume: 0.6,
    sfxVolume: 0.8,
    invert: false,
    autofire: false,
    aimLine: true,
    altPost: true,
    spaceGrid: true,
    shake: true,
    hudScale: 1,
    touch: 'auto',
    lang: '', // en | sv | '' = as the browser
    keys: JSON.parse(JSON.stringify(DEFAULT_KEYS)),
  };
}

export function load(server) {
  const d = defaults(server);
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') {
      for (const k of Object.keys(d)) if (k in s && typeof s[k] === typeof d[k]) d[k] = s[k];
      if (s.keys && typeof s.keys === 'object') {
        for (const a of Object.keys(DEFAULT_KEYS)) if (Array.isArray(s.keys[a])) d.keys[a] = s.keys[a].filter((x) => typeof x === 'string').slice(0, 2);
      }
    }
  } catch { /* private mode or corrupt: defaults */ }
  return d;
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

const PKEY = 'noxxaz.progress.v1';
// progress: highest unlocked level per difficulty
export function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(PKEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
}
export function saveProgress(p) {
  try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch { /* ignore */ }
}

// keyLabel turns a KeyboardEvent.code into something readable.
export function keyLabel(code) {
  if (!code) return '—';
  const m = /^Key([A-Z])$/.exec(code) || /^Digit([0-9])$/.exec(code);
  if (m) return m[1];
  const names = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: t('Space'), Escape: 'Esc', Enter: 'Enter',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt', Tab: 'Tab', Backspace: 'Bksp' };
  return names[code] || code.replace(/^Numpad/, 'Num ');
}
