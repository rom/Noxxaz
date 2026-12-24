// Colour themes. "auto" uses the palette of each world; the others
// override the world colours with one look for the whole campaign. Every
// theme also sets the accent colours of the menus.

import { N_ } from './i18n.js';
import { WORLDS } from './levels.js';

const base = WORLDS[0].pal;

export const THEMES = [
  { id: 'auto', name: N_('World colours'), ui: null, pal: null },
  {
    id: 'classic', name: N_('Classic arcade'), ui: { a: '#ffd23f', b: '#3fa7ff', bg: '#000000' },
    pal: { ...base, sky0: '#000000', sky1: '#000308', neb: [40, 60, 120], floor: '#4a4f5c', floor2: '#40454f', seam: '#23262d', light: '#ffd23f', slab: '#14161b',
      wall: '#3f6fd8', wallTop: '#8fb2ff', trim: '#ffd23f', field: '#ffffff', metal: '#9aa0ad', dark: '#30343c', enemy: '#e8402f', enemy2: '#ffd23f', accent: '#ffd23f', glow: '#ffffff' },
  },
  {
    id: 'neon', name: N_('Neon night'), ui: { a: '#ff3fd0', b: '#3ff6ff', bg: '#07010f' },
    pal: { ...WORLDS[4].pal },
  },
  {
    id: 'sunset', name: N_('Outrun sunset'), ui: { a: '#ff8a3d', b: '#ff3f8e', bg: '#120612' },
    pal: { ...base, sky0: '#140320', sky1: '#5a1446', neb: [255, 120, 80], star: '#ffe0c8', floor: '#3a2340', floor2: '#331e38', seam: '#ff6a3d', light: '#ffcf4a', slab: '#1a0d1d',
      wall: '#7d3a6e', wallTop: '#ff9a6a', trim: '#ffcf4a', field: '#ff5f8f', metal: '#b48aa8', dark: '#2e1a30', enemy: '#3ff6ff', enemy2: '#ffcf4a', accent: '#ff8a3d', glow: '#ffd6a0' },
  },
  {
    id: 'arctic', name: N_('Arctic'), ui: { a: '#7fe8ff', b: '#ffffff', bg: '#04101a' },
    pal: { ...WORLDS[2].pal },
  },
  {
    id: 'crimson', name: N_('Crimson'), ui: { a: '#ff3b3b', b: '#ffb02e', bg: '#0c0204' },
    pal: { ...base, sky0: '#080102', sky1: '#2a0508', neb: [220, 30, 40], star: '#ffd0d0', floor: '#3c2a2c', floor2: '#342426', seam: '#1a0e10', light: '#ff3b3b', slab: '#160a0b',
      wall: '#7a3036', wallTop: '#d07078', trim: '#ffb02e', field: '#ff5050', metal: '#a08488', dark: '#2a1a1c', enemy: '#ffb02e', enemy2: '#ffffff', accent: '#ff3b3b', glow: '#ffb0b0' },
  },
  {
    id: 'mono', name: N_('Monochrome'), ui: { a: '#e8e8e8', b: '#9cff6a', bg: '#000000' },
    pal: { ...base, sky0: '#000000', sky1: '#0c0c0c', neb: [120, 120, 120], star: '#ffffff', floor: '#3a3a3a', floor2: '#333333', seam: '#1c1c1c', light: '#9cff6a', slab: '#111111',
      wall: '#7a7a7a', wallTop: '#c8c8c8', trim: '#9cff6a', field: '#9cff6a', metal: '#a0a0a0', dark: '#2c2c2c', enemy: '#e8e8e8', enemy2: '#9cff6a', accent: '#9cff6a', glow: '#ffffff' },
  },
  {
    id: 'contrast', name: N_('High contrast'), ui: { a: '#ffff00', b: '#00ffff', bg: '#000000' },
    pal: { ...base, sky0: '#000000', sky1: '#000000', neb: [0, 0, 0], star: '#ffffff', floor: '#2a2a2a', floor2: '#242424', seam: '#ffffff', light: '#ffff00', slab: '#000000',
      wall: '#0050ff', wallTop: '#ffffff', trim: '#ffff00', field: '#ff00ff', metal: '#c0c0c0', dark: '#101010', enemy: '#ff2020', enemy2: '#ffff00', accent: '#ffff00', glow: '#ffffff' },
  },
];

export function theme(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export const SHIP_COLORS = [
  { id: 'cyan', name: N_('Cyan'), hull: '#4fc8ff', hull2: '#2a6f9e', laser: '#7ff8ff' },
  { id: 'gold', name: N_('Gold'), hull: '#ffd04a', hull2: '#a8791e', laser: '#fff07a' },
  { id: 'red', name: N_('Red'), hull: '#ff5a4a', hull2: '#9e2d24', laser: '#ff9a7a' },
  { id: 'green', name: N_('Green'), hull: '#6aff8a', hull2: '#2e8f47', laser: '#b8ff9a' },
  { id: 'violet', name: N_('Violet'), hull: '#b88aff', hull2: '#5e3ea8', laser: '#e0b8ff' },
  { id: 'white', name: N_('White'), hull: '#e8eef8', hull2: '#7f8a9e', laser: '#ffffff' },
];

export function shipColor(id) {
  return SHIP_COLORS.find((c) => c.id === id) || SHIP_COLORS[0];
}

// palette returns the colours to draw a level of world w with.
export function palette(themeId, world) {
  const t = theme(themeId);
  return t.pal ? t.pal : world.pal;
}
