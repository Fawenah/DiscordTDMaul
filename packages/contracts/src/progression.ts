import type { TowerType } from './towers.ts';

export const INTERMISSION_TICKS = 200;
export const REWARD_REROLLS_PER_RUN = 3;
export interface StatBonuses {
  damage?: number;
  attackRate?: number;
  range?: number;
  slow?: number;
  aura?: number;
  splash?: number;
  killGold?: number;
  killGoldPercent?: number;
  waveGold?: number;
  lives?: number;
  instantGold?: number;
}
export type UpgradeScope = TowerType | 'attack' | 'all';
interface UpgradeDefinition {
  name: string;
  description: string;
  scope: UpgradeScope;
  bonuses: StatBonuses;
}
export const RARITY_DEFINITIONS = {
  common: { label: 'Common', weight: 60, multiplier: 1 },
  uncommon: { label: 'Uncommon', weight: 25, multiplier: 1.5 },
  rare: { label: 'Rare', weight: 12, multiplier: 2.5 },
  epic: { label: 'Epic', weight: 3, multiplier: 4 },
  legendary: { label: 'Legendary', weight: 0, multiplier: 1 },
} as const;
export type CardRarity = keyof typeof RARITY_DEFINITIONS;
const BASE_CARDS = {
  'quick-hands': { name: 'Quick hands', scope: 'attack', bonuses: { attackRate: 0.04 } },
  'stout-ammunition': { name: 'Stout ammunition', scope: 'attack', bonuses: { damage: 0.06 } },
  'far-sight': { name: 'Far sight', scope: 'all', bonuses: { range: 0.15 } },
  'village-heart': { name: 'Village heart', scope: 'all', bonuses: { lives: 1 } },
  'supply-cache': { name: 'Supply cache', scope: 'all', bonuses: { instantGold: 5 } },
  'harvest-ledger': { name: 'Harvest ledger', scope: 'all', bonuses: { waveGold: 3 } },
  'watchful-craft': {
    name: 'Watchful craft',
    scope: 'watchtower',
    bonuses: { damage: 0.09 },
    maxRank: 5,
  },
  'heavy-stones': {
    name: 'Heavy stones',
    scope: 'stone-lobber',
    bonuses: { damage: 0.08 },
    maxRank: 5,
  },
  'lingering-dew': {
    name: 'Lingering dew',
    scope: 'dew-bell',
    bonuses: { slow: 0.05 },
    maxRank: 5,
  },
  'steady-wind': { name: 'Steady wind', scope: 'wind-chime', bonuses: { aura: 0.03 }, maxRank: 5 },
} as const satisfies Record<string, Omit<UpgradeDefinition, 'description'> & { maxRank?: number }>;
export type BaseCardId = keyof typeof BASE_CARDS | 'bounty-purse';
export type CardId =
  | keyof typeof BASE_CARDS
  | `${keyof typeof BASE_CARDS}-${'uncommon' | 'rare' | 'epic'}`
  | 'bounty-purse-legendary';
export interface CardDefinition extends UpgradeDefinition {
  baseId: BaseCardId;
  rarity: CardRarity;
  maxRank?: number;
}
function describeBonuses(bonuses: StatBonuses): string {
  return Object.entries(bonuses)
    .map(([key, value]) => {
      const number = Number(value.toFixed(3));
      if (key === 'instantGold') return `+${number} gold immediately`;
      if (key === 'range') return `+${number} range`;
      if (key === 'lives') return `+${number} shared lives immediately`;
      if (key === 'killGold') return `+${number} gold per kill by your seat`;
      if (key === 'waveGold') return `+${number} gold per completed wave for your seat`;
      return `+${Number((value * 100).toFixed(2))}% ${key === 'attackRate' ? 'attack speed' : key}`;
    })
    .join(', ');
}
export const CARD_DEFINITIONS = Object.fromEntries(
  Object.entries(BASE_CARDS).flatMap(([baseId, definition]) =>
    (
      Object.entries(RARITY_DEFINITIONS).filter(([rarity]) => rarity !== 'legendary') as [
        CardRarity,
        { multiplier: number },
      ][]
    ).map(([rarity, tier]) => {
      const bonuses = Object.fromEntries(
        Object.entries(definition.bonuses).map(([key, value]) => [
          key,
          ['lives', 'killGold', 'waveGold', 'instantGold'].includes(key)
            ? Math.round(value * tier.multiplier)
            : value * tier.multiplier,
        ]),
      ) as StatBonuses;
      return [
        rarity === 'common' ? baseId : `${baseId}-${rarity}`,
        {
          ...definition,
          baseId,
          rarity,
          bonuses,
          description: `${describeBonuses(bonuses)}. ${definition.scope === 'all' ? 'Seat-wide; supports future builds.' : 'For your matching towers.'}`,
        },
      ];
    }),
  ),
) as Record<CardId, CardDefinition>;
CARD_DEFINITIONS['bounty-purse-legendary'] = {
  baseId: 'bounty-purse',
  rarity: 'legendary',
  name: 'Bounty purse',
  description: '+1% base kill bounty for your seat. Fractional gold is saved. Once per run.',
  scope: 'attack',
  bonuses: { killGoldPercent: 0.01 },
  maxRank: 1,
};
export const ITEM_DEFINITIONS = {
  sunstone: {
    name: 'Sunstone',
    description: '+50% damage to one attack tower.',
    scope: 'attack',
    bonuses: { damage: 0.5 },
  },
  'clockwork-seed': {
    name: 'Clockwork seed',
    description: '+35% attack speed to one attack tower.',
    scope: 'attack',
    bonuses: { attackRate: 0.35 },
  },
  'wide-lens': {
    name: 'Wide lens',
    description: '+0.75 range to one tower of any role.',
    scope: 'all',
    bonuses: { range: 0.75 },
  },
  'bounty-banner': {
    name: 'Bounty banner',
    description: 'This attack tower earns +1 gold on its own final hits.',
    scope: 'attack',
    bonuses: { killGold: 1 },
  },
  'wayfarer-compass': {
    name: 'Wayfarer compass',
    description: '+0.4 range and +2 seat gold per completed wave while equipped.',
    scope: 'all',
    bonuses: { range: 0.4, waveGold: 2 },
  },
  'harvest-charm': {
    name: 'Harvest charm',
    description: 'While equipped on any tower, your seat earns +5 gold per completed wave.',
    scope: 'all',
    bonuses: { waveGold: 5 },
  },
} as const satisfies Record<string, UpgradeDefinition>;
export type ItemId = keyof typeof ITEM_DEFINITIONS;
export interface VariantDefinition extends UpgradeDefinition {
  scope: TowerType;
  /** Future evolution trees can require previously chosen seat paths. */
  requires?: readonly VariantId[];
  requiresBuilt?: readonly TowerType[];
}
export type VariantId =
  | 'swift-watch'
  | 'long-watch'
  | 'scatter-stone'
  | 'heavy-stone'
  | 'deep-dew'
  | 'wide-dew'
  | 'storm-song'
  | 'far-song';
export const VARIANT_DEFINITIONS: Record<VariantId, VariantDefinition> = {
  'swift-watch': {
    name: 'Rapid Fire Tower',
    description:
      'Fires three-shot bursts, 0.1 seconds apart. Requires a Wind chime built this run.',
    scope: 'watchtower',
    bonuses: {},
    requiresBuilt: ['wind-chime'],
  },
  'long-watch': {
    name: 'Ember Watchtower',
    description: 'Hits burn for 4 damage/second for 3 seconds. Requires Fire Bell.',
    scope: 'watchtower',
    bonuses: {},
    requires: ['wide-dew'],
  },
  'scatter-stone': {
    name: 'Cinder Lobber',
    description: 'Impacts leave fire patches: 5 damage/second for 3 seconds. Requires Fire Bell.',
    scope: 'stone-lobber',
    bonuses: {},
    requires: ['wide-dew'],
  },
  'heavy-stone': {
    name: 'Frost Lobber',
    description: 'Splash slows victims by 35% for 2 seconds. Requires Ice Bell.',
    scope: 'stone-lobber',
    bonuses: {},
    requires: ['deep-dew'],
  },
  'deep-dew': {
    name: 'Ice Bell',
    description:
      'Keeps its slow. Each second has a 25% chance to freeze nearby enemies for 0.5 seconds; 3-second immunity.',
    scope: 'dew-bell',
    bonuses: {},
  },
  'wide-dew': {
    name: 'Fire Bell',
    description: 'Keeps its slow and continuously deals 6 damage/second to nearby enemies.',
    scope: 'dew-bell',
    bonuses: {},
  },
  'storm-song': {
    name: 'Bounty Chime',
    description:
      'Keeps speed aura. Nearby own attack towers earn +1% base kill bounty per live own tower (20% cap).',
    scope: 'wind-chime',
    bonuses: {},
  },
  'far-song': {
    name: 'War Chime',
    description: 'Keeps speed aura and grants nearby own attack towers +20% damage.',
    scope: 'wind-chime',
    bonuses: {},
  },
};
export type RewardChoice =
  | { id: string; kind: 'card'; cardId: CardId }
  | { id: string; kind: 'item'; itemId: ItemId }
  | { id: string; kind: 'variant'; variantId: VariantId };
export interface RewardOffer {
  /** Village Wars uses simulation time instead of a wave deadline. */
  expiresAtTick?: number;
  id: string;
  wave: number;
  kind: 'cards' | 'boss';
  choices: RewardChoice[];
  expiresAfterWave: number;
}
export interface StoredItem {
  id: string;
  itemId: ItemId;
}
export interface SeatProgression {
  minimumTowerLevels: Partial<Record<TowerType, number>>;
  rerollsRemaining: number;
  seatId: number;
  cards: Partial<Record<CardId, number>>;
  builtTypes: TowerType[];
  paths: Partial<Record<TowerType, VariantId>>;
  offer: RewardOffer | null;
  storage: StoredItem[];
  lastReward: { name: string; automatic: boolean } | null;
}
