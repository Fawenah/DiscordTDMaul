import type { TowerType } from '@woodland/contracts';
import type { SimulationOptions } from '@woodland/simulation';

export interface Scenario {
  description: string;
  simulation: SimulationOptions;
  towers: { towerType: TowerType; x: number; y: number }[];
  ready: 'offer' | 'lobby';
}
const mixedTowers: Scenario['towers'] = [
  { towerType: 'watchtower', x: 2, y: 12 },
  { towerType: 'watchtower', x: 3, y: 12 },
  { towerType: 'stone-lobber', x: 4, y: 14 },
  { towerType: 'dew-bell', x: 3, y: 14 },
  { towerType: 'wind-chime', x: 2, y: 14 },
];
const rewardSimulation: SimulationOptions = {
  seed: 42,
  startingGold: 1000,
  towerDamage: 100,
  towerRange: 100,
  waves: [
    { count: 1, health: 1, speed: 5, spawnInterval: 0.05, reward: 20 },
    { count: 4, health: 10000, speed: 1, spawnInterval: 5, reward: 20 },
  ],
};

// Recreate small authoritative checkpoints through ordinary game commands.
// These fixtures never enter the production room-creation payload or UI.
export const SCENARIOS = {
  cards: {
    description: 'Seeded three-card draft, mixed defenses, and a long following wave.',
    simulation: rewardSimulation,
    towers: mixedTowers,
    ready: 'offer',
  },
  boss: {
    description: 'Boss item/evolution draft, two Watchtowers, and mixed support towers.',
    simulation: {
      ...rewardSimulation,
      waves: [
        {
          ...rewardSimulation.waves![0],
          boss: { health: 1, speed: 5, bounty: 20 },
        },
        rewardSimulation.waves![1],
      ],
    },
    towers: mixedTowers,
    ready: 'offer',
  },
  paths: {
    description:
      'Two early boss drafts for elemental prerequisite chains, followed by a durable combat wave.',
    simulation: {
      ...rewardSimulation,
      seed: 244,
      waves: [
        { ...rewardSimulation.waves![0], boss: { health: 1, speed: 5, bounty: 20 } },
        { ...rewardSimulation.waves![0], boss: { health: 1, speed: 5, bounty: 20 } },
        { count: 8, health: 10000, speed: 5, spawnInterval: 0.6, reward: 20 },
      ],
    },
    towers: mixedTowers,
    ready: 'offer',
  },
  breach: {
    description: 'Complete downstream blockade. Start the match/wave to watch rapid destruction.',
    simulation: {
      seed: 42,
      startingGold: 1000,
      waves: [{ count: 4, health: 10000, speed: 6, spawnInterval: 0.3, reward: 20 }],
    },
    towers: Array.from({ length: 10 }, (_, index) => ({
      towerType: 'dew-bell' as const,
      x: index + 1,
      y: 12,
    })),
    ready: 'lobby',
  },
} satisfies Record<string, Scenario>;
