// Worlds and the 24 levels of the campaign.
//
// A level is a list of segments: F (fortress, a floating floor with walls,
// force fields and ground targets), S (open space with fighters, mines and
// rocks) and B (the boss arena at the end of every world). The world gives
// the colours, the music and which hazards are common.

import { N_ } from './i18n.js';

export const WORLDS = [
  {
    id: 'iron', name: N_('Iron Citadel'),
    pal: {
      sky0: '#02040c', sky1: '#0b1630', neb: [60, 110, 220], star: '#cfe2ff',
      floor: '#3b4a63', floor2: '#33405a', seam: '#1c2638', light: '#5fd4ff', slab: '#141c2b',
      wall: '#56688a', wallTop: '#9aabc9', trim: '#ffb02e', field: '#58e6ff',
      metal: '#8a99b4', dark: '#2a3447', enemy: '#e24b4b', enemy2: '#ffcf4a', accent: '#ffb02e', glow: '#7fe8ff',
    },
    music: { root: 45, mode: 'minor', tempo: 124, lead: 'square', flavor: 0 },
    weights: { open: 4, wall: 4, lowwall: 2, fence: 2, depot: 2, silos: 1, airfield: 2, radar: 2, maze: 1, pillars: 1 },
    space: { squad: 4, mines: 1, rocks: 2, drones: 1 },
  },
  {
    id: 'ember', name: N_('Ember Foundry'),
    pal: {
      sky0: '#0c0302', sky1: '#2a0b05', neb: [240, 90, 30], star: '#ffd9b0',
      floor: '#4b3a33', floor2: '#40312b', seam: '#221713', light: '#ff7a2f', slab: '#1d120e',
      wall: '#8c6a58', wallTop: '#c79a7c', trim: '#ff5a1f', field: '#ffb347',
      metal: '#a08a7c', dark: '#3a2b24', enemy: '#ffd34a', enemy2: '#ff4f2f', accent: '#ff7a2f', glow: '#ffb070',
    },
    music: { root: 43, mode: 'phrygian', tempo: 132, lead: 'sawtooth', flavor: 1 },
    weights: { open: 3, wall: 4, lowwall: 3, fence: 2, depot: 2, silos: 4, airfield: 1, radar: 1, maze: 2, pillars: 2 },
    space: { squad: 3, mines: 2, rocks: 4, drones: 1 },
  },
  {
    id: 'glacier', name: N_('Glacier Bastion'),
    pal: {
      sky0: '#02070c', sky1: '#0d2a3a', neb: [120, 220, 255], star: '#e8fbff',
      floor: '#6d8ea3', floor2: '#5f7f94', seam: '#2b4252', light: '#c4f4ff', slab: '#1e3240',
      wall: '#9fc1d6', wallTop: '#e2f5ff', trim: '#4fd6ff', field: '#a6f0ff',
      metal: '#b9d2e2', dark: '#3c5466', enemy: '#ff5d8f', enemy2: '#7a5cff', accent: '#4fd6ff', glow: '#cdf6ff',
    },
    music: { root: 47, mode: 'dorian', tempo: 118, lead: 'triangle', flavor: 2 },
    weights: { open: 3, wall: 3, lowwall: 2, fence: 5, depot: 2, silos: 1, airfield: 2, radar: 2, maze: 2, pillars: 3 },
    space: { squad: 3, mines: 4, rocks: 2, drones: 2 },
  },
  {
    id: 'verdant', name: N_('Verdant Hive'),
    pal: {
      sky0: '#020a05', sky1: '#0a2614', neb: [90, 240, 140], star: '#d8ffe4',
      floor: '#3e5a44', floor2: '#36503c', seam: '#1a2a1e', light: '#9dff6a', slab: '#132017',
      wall: '#6f9a72', wallTop: '#b4e0a8', trim: '#d8ff4a', field: '#9dff6a',
      metal: '#8fb59a', dark: '#2a3d2e', enemy: '#ff5fc8', enemy2: '#ffe14d', accent: '#d8ff4a', glow: '#b8ff8a',
    },
    music: { root: 41, mode: 'minor', tempo: 128, lead: 'square', flavor: 3 },
    weights: { open: 3, wall: 3, lowwall: 2, fence: 3, depot: 3, silos: 2, airfield: 1, radar: 2, maze: 3, pillars: 3 },
    space: { squad: 3, mines: 2, rocks: 1, drones: 5 },
  },
  {
    id: 'neon', name: N_('Neon Grid'),
    pal: {
      sky0: '#07010f', sky1: '#24063d', neb: [255, 60, 200], star: '#ffd6fb',
      floor: '#271a44', floor2: '#21163b', seam: '#ff3fd0', light: '#3ff6ff', slab: '#120a22',
      wall: '#4b3a8a', wallTop: '#8f7dff', trim: '#3ff6ff', field: '#ff4fe0',
      metal: '#8d86c9', dark: '#251b47', enemy: '#3ff6ff', enemy2: '#fff04a', accent: '#ff3fd0', glow: '#ff9cf0',
    },
    music: { root: 44, mode: 'harmonic', tempo: 138, lead: 'sawtooth', flavor: 4 },
    weights: { open: 3, wall: 4, lowwall: 2, fence: 5, depot: 2, silos: 2, airfield: 2, radar: 1, maze: 3, pillars: 2 },
    space: { squad: 5, mines: 2, rocks: 1, drones: 3 },
  },
  {
    id: 'void', name: N_('Void Throne'),
    pal: {
      sky0: '#030006', sky1: '#140422', neb: [150, 70, 255], star: '#eadcff',
      floor: '#2d2838', floor2: '#26222f', seam: '#120f18', light: '#b26bff', slab: '#0d0a12',
      wall: '#5d5470', wallTop: '#a294c0', trim: '#ff3b5c', field: '#c98bff',
      metal: '#8f86a3', dark: '#231e2c', enemy: '#ff3b5c', enemy2: '#b26bff', accent: '#ff3b5c', glow: '#d6a8ff',
    },
    music: { root: 40, mode: 'phrygian', tempo: 142, lead: 'square', flavor: 5 },
    weights: { open: 2, wall: 4, lowwall: 2, fence: 4, depot: 2, silos: 3, airfield: 2, radar: 2, maze: 4, pillars: 3 },
    space: { squad: 4, mines: 3, rocks: 3, drones: 4 },
  },
];

const NAMES = [
  // Iron Citadel
  [N_('First Approach'), N_('Fly low, read the walls, shoot the fuel tanks to keep flying.')],
  [N_('Gunline'), N_('Turrets lead their shots. Change altitude to slip them.')],
  [N_('Barrier Run'), N_('Force fields leave a lane above or below. The altimeter shows where.')],
  [N_('The Iron Colossus'), N_('The robot guards the citadel. Only its glowing core can be hurt.')],
  // Ember Foundry
  [N_('Slag Fields'), N_('Silos launch missiles straight up when you pass over them.')],
  [N_('Crucible'), N_('The foundry walls run tight. Pick your gap early.')],
  [N_('Forge Lanes'), N_('Shoot the field generators to switch their barriers off.')],
  [N_('The Molten Warden'), N_('Its homing missiles can be shot down.')],
  // Glacier Bastion
  [N_('Whiteout'), N_('Ice fences stack up: thread the lanes.')],
  [N_('Frost Battery'), N_('Turret nests guard the fuel depots.')],
  [N_('Cold Shoulder'), N_('Pillars of ice everywhere. Weave.')],
  [N_('The Glacier King'), N_('A colossus of ice and steel.')],
  // Verdant Hive
  [N_('Overgrowth'), N_('Drones home in on you. Match their height to shoot them.')],
  [N_('Spore Garden'), N_('The hive has grown walls of its own.')],
  [N_('Pollen Storm'), N_('Mines drift at every altitude in open space.')],
  [N_('The Hive Mother'), N_('The hive guardian moves faster than the others.')],
  // Neon Grid
  [N_('Signal Lost'), N_('Neon fields flicker across every lane.')],
  [N_('Data Highway'), N_('Squadrons fly in tight formations.')],
  [N_('Overclock'), N_('Everything at once, faster.')],
  [N_('The Grid Tyrant'), N_('It fires in bursts. Hold your altitude.')],
  // Void Throne
  [N_('Event Horizon'), N_('The last fortress. No more lessons.')],
  [N_('Dark Matter'), N_('Walls, fields, silos and rocks.')],
  [N_('Null Space'), N_('Fuel is scarce. Shoot every tank you see.')],
  [N_('The Noxxaz Throne'), N_('Destroy the Noxxaz Colossus and end the war.')],
];

export const LEVEL_COUNT = NAMES.length;

export const BOSS_NAMES = [N_('Iron Colossus'), N_('Molten Warden'), N_('Glacier King'), N_('Hive Mother'), N_('Grid Tyrant'), N_('Noxxaz Colossus')];

// level returns the description of level n (1-based).
export function level(n) {
  const i = Math.max(0, Math.min(LEVEL_COUNT - 1, n - 1));
  const w = Math.floor(i / 4);
  const k = i % 4;
  const grow = 1 + w * 0.06;
  let plan;
  switch (k) {
    case 0: plan = [['F', 200], ['S', 130], ['F', 200]]; break;
    case 1: plan = [['F', 220], ['S', 150], ['F', 210]]; break;
    case 2: plan = [['F', 230], ['S', 160], ['F', 230]]; break;
    default: plan = [['F', 200], ['S', 140], ['F', 170], ['B', 60]]; break;
  }
  if (i === 0) plan = [['F', 190], ['S', 120], ['F', 180]];
  plan = plan.map(([kind, len]) => [kind, Math.round(kind === 'B' ? len : len * grow)]);
  return {
    n: i + 1,
    index: i,
    world: WORLDS[w],
    worldIndex: w,
    name: NAMES[i][0],
    tip: NAMES[i][1],
    boss: k === 3,
    bossName: BOSS_NAMES[w],
    plan,
    // 0 at level 1, 1 at level 24: how hard the layout is
    heat: i / (LEVEL_COUNT - 1),
    seed: 9001 + i * 7919,
  };
}
