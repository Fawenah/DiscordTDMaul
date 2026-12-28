import { ENEMY_SPECIES, type EnemySpecies, type WaveInfo } from '@woodland/contracts';
import type { WaveDefinition } from './game.ts';

/** Per-player wave configuration bound, including local density checkpoints. */
export const MAX_WAVE_CREATURES = 600;

const wave = (
  theme: string,
  name: string,
  description: string,
  count: number,
  health: number,
  species: EnemySpecies = 'leafling',
  extra: Partial<WaveDefinition> = {},
): WaveDefinition => ({
  theme,
  name,
  description,
  count,
  health,
  species,
  speed: 4.5,
  spawnInterval: 0.5,
  reward: 20,
  ...extra,
});

/** Counts are per selected player; populations are shared across entrances. */
export const DEFAULT_WAVES: WaveDefinition[] = [
  wave('Meadow', 'First footsteps', 'Steady leaflings scout the glade.', 6, 22, 'leafling', {
    spawnInterval: 0.65,
  }),
  wave('Meadow', 'A sudden breeze', 'Fragile gale runners move much faster.', 9, 26, 'runner'),
  wave('Meadow', 'Crosswinds', 'Runners weave between steady leaflings.', 12, 30, 'leafling', {
    mix: [
      { species: 'leafling', count: 6 },
      { species: 'runner', count: 6 },
    ],
  }),
  wave(
    'Meadow',
    'Pebble parade',
    'Pebblebacks resist direct hits; fire bypasses armor.',
    12,
    24,
    'armored',
    { spawnInterval: 0.7 },
  ),
  wave(
    'Meadow',
    'The Meadow Warden',
    'An armored guardian leads a mixed escort.',
    10,
    36,
    'leafling',
    {
      mix: [
        { species: 'leafling', count: 5 },
        { species: 'armored', count: 5 },
      ],
      boss: { species: 'meadow-warden', health: 250, speed: 2.25, bounty: 20, leakDamage: 3 },
    },
  ),
  wave('Mosswood', 'Living moss', 'Mosslings recover health while alive.', 16, 70, 'regenerator'),
  wave(
    'Mosswood',
    'Running roots',
    'Runners rush ahead of regenerating mosslings.',
    18,
    82,
    'leafling',
    {
      mix: [
        { species: 'regenerator', count: 9 },
        { species: 'runner', count: 9 },
      ],
    },
  ),
  wave(
    'Mosswood',
    'Bark and bloom',
    'Armored and regenerating creatures travel together.',
    20,
    96,
    'leafling',
    {
      mix: [
        { species: 'armored', count: 10 },
        { species: 'regenerator', count: 10 },
      ],
    },
  ),
  wave(
    'Mosswood',
    'Overgrown trail',
    'Dense packs combine speed, armor and recovery.',
    24,
    112,
    'leafling',
    {
      spawnInterval: 0.3,
      mix: [
        { species: 'runner', count: 8 },
        { species: 'armored', count: 8 },
        { species: 'regenerator', count: 8 },
      ],
    },
  ),
  wave(
    'Mosswood',
    'The Moss Elder',
    'A recovering elder shelters a larger mixed escort.',
    22,
    130,
    'leafling',
    {
      spawnInterval: 0.35,
      mix: [
        { species: 'regenerator', count: 10 },
        { species: 'armored', count: 6 },
        { species: 'runner', count: 6 },
      ],
      boss: { species: 'moss-elder', health: 900, speed: 2.4, bounty: 35, leakDamage: 3 },
    },
  ),
  wave(
    'Emberfall',
    'Warm embers',
    'Emberlings resist slowing, but can still freeze.',
    24,
    185,
    'steadfast',
  ),
  wave(
    'Emberfall',
    'Windborne sparks',
    'Slow-resistant emberlings accompany swift runners.',
    26,
    215,
    'leafling',
    {
      mix: [
        { species: 'steadfast', count: 13 },
        { species: 'runner', count: 13 },
      ],
    },
  ),
  wave(
    'Emberfall',
    'Cinders in the moss',
    'A dense slow-resistant, regenerating swarm.',
    30,
    250,
    'leafling',
    {
      spawnInterval: 0.25,
      mix: [
        { species: 'steadfast', count: 15 },
        { species: 'regenerator', count: 15 },
      ],
    },
  ),
  wave(
    'Emberfall',
    'The gathering',
    'All five woodland species approach together.',
    35,
    290,
    'leafling',
    {
      spawnInterval: 0.3,
      mix: [
        { species: 'leafling', count: 7 },
        { species: 'runner', count: 7 },
        { species: 'armored', count: 7 },
        { species: 'regenerator', count: 7 },
        { species: 'steadfast', count: 7 },
      ],
    },
  ),
  wave(
    'Emberfall',
    'The Ember Ancient',
    'The final guardian combines armor, recovery and slow resistance.',
    30,
    335,
    'leafling',
    {
      spawnInterval: 0.3,
      mix: [
        { species: 'leafling', count: 6 },
        { species: 'runner', count: 6 },
        { species: 'armored', count: 6 },
        { species: 'regenerator', count: 6 },
        { species: 'steadfast', count: 6 },
      ],
      boss: { species: 'ember-ancient', health: 2000, speed: 2.5, bounty: 50, leakDamage: 3 },
    },
  ),
];

/** Scale from immutable per-player definitions, never from connected controllers or spawn count. */
export function scaleWave(w: WaveDefinition, players: number): WaveDefinition {
  return {
    ...w,
    count: w.count * players,
    mix: w.mix?.map((entry) => ({ ...entry, count: entry.count * players })),
    boss: w.boss ? { ...w.boss, health: w.boss.health * players } : undefined,
  };
}

export function validateWaveMetadata(w: WaveDefinition) {
  const species = (value: unknown) =>
    value === undefined || ENEMY_SPECIES.includes(value as EnemySpecies);
  for (const [key, limit] of [
    ['name', 80],
    ['theme', 40],
    ['description', 240],
  ] as const)
    if (
      w[key] !== undefined &&
      (typeof w[key] !== 'string' || !w[key]!.trim() || w[key]!.length > limit)
    )
      throw new Error('Invalid wave metadata.');
  if (!species(w.species) || !species(w.boss?.species)) throw new Error('Invalid enemy species.');
  if (
    w.mix !== undefined &&
    (!Array.isArray(w.mix) ||
      w.mix.length < 1 ||
      w.mix.length > ENEMY_SPECIES.length ||
      w.mix.some(
        (entry) =>
          !entry ||
          !ENEMY_SPECIES.includes(entry.species) ||
          !Number.isInteger(entry.count) ||
          entry.count < 1 ||
          entry.count > MAX_WAVE_CREATURES,
      ) ||
      new Set(w.mix.map((entry) => entry.species)).size !== w.mix.length ||
      w.mix.reduce((sum, entry) => sum + entry.count, 0) !== w.count)
  )
    throw new Error('Invalid wave mixture.');
}

/** Round-robin mixture entries so a mixed wave never becomes consecutive single-species packs. */
export function waveSchedule(w: WaveDefinition): EnemySpecies[] {
  const entries = (w.mix ?? [{ species: w.species ?? 'leafling', count: w.count }]).map(
    (entry) => ({ ...entry }),
  );
  const schedule: EnemySpecies[] = [];
  while (schedule.length < w.count)
    for (const entry of entries)
      if (entry.count > 0) {
        schedule.push(entry.species);
        entry.count--;
      }
  return schedule;
}

export function waveInfo(w: WaveDefinition, number: number): WaveInfo {
  return {
    name: w.name ?? `Wave ${number}`,
    theme: w.theme ?? 'Woodland',
    description: w.description ?? 'Defend the village.',
    creatures: w.mix ?? [{ species: w.species ?? 'leafling', count: w.count }],
    boss: w.boss ? (w.boss.species ?? 'leafling') : null,
  };
}
