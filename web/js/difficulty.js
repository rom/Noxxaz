// The six difficulty tiers. Every value is a multiplier on the normal
// game except lives (added to the configured start lives) and gap (the
// size of wall openings).
export const DIFFICULTIES = [
  { id: 'super-easy', name: 'Super Easy', blurb: 'Wide gaps, lazy guns, fuel lasts forever.',
    speed: 0.78, fire: 0.35, bulletSpeed: 0.6, hp: 0.7, fuelDrain: 0.45, gap: 1.5, lives: 2, density: 0.6, score: 0.5, aim: 0.3, boss: 0.6 },
  { id: 'easy', name: 'Easy', blurb: 'A gentle first sortie.',
    speed: 0.88, fire: 0.6, bulletSpeed: 0.78, hp: 0.85, fuelDrain: 0.7, gap: 1.25, lives: 1, density: 0.8, score: 0.75, aim: 0.55, boss: 0.8 },
  { id: 'normal', name: 'Normal', blurb: 'The fortress as designed.',
    speed: 1, fire: 1, bulletSpeed: 1, hp: 1, fuelDrain: 1, gap: 1, lives: 0, density: 1, score: 1, aim: 0.75, boss: 1 },
  { id: 'hard', name: 'Hard', blurb: 'Faster, tighter, angrier.',
    speed: 1.12, fire: 1.35, bulletSpeed: 1.15, hp: 1.2, fuelDrain: 1.2, gap: 0.9, lives: 0, density: 1.15, score: 1.5, aim: 0.9, boss: 1.25 },
  { id: 'super-hard', name: 'Super Hard', blurb: 'For pilots who read altimeters in their sleep.',
    speed: 1.24, fire: 1.75, bulletSpeed: 1.3, hp: 1.45, fuelDrain: 1.4, gap: 0.82, lives: -1, density: 1.3, score: 2, aim: 1, boss: 1.5 },
  { id: 'insane', name: 'Insane', blurb: 'One ship. No mercy. Good luck.',
    speed: 1.38, fire: 2.3, bulletSpeed: 1.5, hp: 1.8, fuelDrain: 1.65, gap: 0.74, lives: -2, density: 1.5, score: 3, aim: 1.1, boss: 1.9 },
];

export function difficulty(id) {
  return DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[2];
}

// startLives returns the number of ships a run starts with.
export function startLives(d, configured = 3) {
  return Math.max(1, Math.min(9, configured + d.lives));
}
