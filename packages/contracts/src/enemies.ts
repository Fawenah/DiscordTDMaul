export const ENEMY_SPECIES = [
  'leafling',
  'runner',
  'armored',
  'regenerator',
  'steadfast',
  'meadow-warden',
  'moss-elder',
  'ember-ancient',
] as const;
export type EnemySpecies = (typeof ENEMY_SPECIES)[number];

export interface EnemyDefinition {
  name: string;
  description: string;
  healthMultiplier: number;
  speedMultiplier: number;
  /** Resistance to direct tower hits; burning and ground fire bypass it. */
  armorPercent: number;
  /** Fraction of maximum health recovered per second while alive. */
  regenerationPercent: number;
  /** Fraction of ordinary slow strength resisted. Freezes still stop movement. */
  slowResistance: number;
}
const plain = {
  healthMultiplier: 1,
  speedMultiplier: 1,
  armorPercent: 0,
  regenerationPercent: 0,
  slowResistance: 0,
};
export const ENEMY_DEFINITIONS: Readonly<Record<EnemySpecies, Readonly<EnemyDefinition>>> = {
  leafling: { ...plain, name: 'Leafling', description: 'A steady woodland walker.' },
  runner: {
    ...plain,
    name: 'Gale runner',
    description: 'Fast and fragile: 45% faster, 30% less health.',
    healthMultiplier: 0.7,
    speedMultiplier: 1.45,
  },
  armored: {
    ...plain,
    name: 'Pebbleback',
    description: '30% protection from direct hits. Fire bypasses its shell.',
    healthMultiplier: 1.35,
    speedMultiplier: 0.8,
    armorPercent: 0.3,
  },
  regenerator: {
    ...plain,
    name: 'Mossling',
    description: 'Recovers 2% of maximum health each second.',
    healthMultiplier: 1.1,
    speedMultiplier: 0.9,
    regenerationPercent: 0.02,
  },
  steadfast: {
    ...plain,
    name: 'Emberling',
    description: 'Resists 65% of ordinary slowing. Freezes still work.',
    speedMultiplier: 1.1,
    slowResistance: 0.65,
  },
  'meadow-warden': {
    ...plain,
    name: 'Meadow Warden',
    description: 'Boss: 25% direct-hit protection. Fire bypasses its bark.',
    armorPercent: 0.25,
  },
  'moss-elder': {
    ...plain,
    name: 'Moss Elder',
    description: 'Boss: recovers 1% of maximum health per second.',
    regenerationPercent: 0.01,
  },
  'ember-ancient': {
    ...plain,
    name: 'Ember Ancient',
    description:
      'Final boss: 20% direct-hit protection, 0.5% regeneration and 50% slow resistance.',
    armorPercent: 0.2,
    regenerationPercent: 0.005,
    slowResistance: 0.5,
  },
};

export interface WaveInfo {
  name: string;
  theme: string;
  description: string;
  creatures: { species: EnemySpecies; count: number }[];
  boss: EnemySpecies | null;
}
