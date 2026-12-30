import {
  SIMULATION_STEP,
  VILLAGE_SEND_TYPES,
  isVillageSendType,
  VILLAGE_INCOME_TICKS,
  VILLAGE_STARTING_INCOME,
  VILLAGE_CARD_KILLS,
  VILLAGE_REWARD_TICKS,
  VILLAGE_MAX_ENEMIES,
  VILLAGE_SEND_INTERVAL_TICKS,
  type VillageSendType,
  getTowerUpgradeCost,
  getTowerUpgradeTotalCost,
  getTowerBuildCost,
  getWallConversionCost,
  MAX_TOWER_LEVEL,
  getVillageSendDefinition,
  getVillageMonsterUpgradeCost,
  getVillageBossCooldownTicks,
  getVillageEnemyTraits,
  getTowerLevelPower,
  getTowerRefund,
  getTowerUpgradePreview,
  ENEMY_DEFINITIONS,
  type EnemySpecies,
  STARTING_GOLD,
  DEFAULT_KILL_BOUNTY,
  STARTING_LIVES,
  TOWER_DEFINITIONS,
  isTowerType,
  TOWER_HEALTH,
  TOWER_RANGE,
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  INTERMISSION_TICKS,
  REWARD_REROLLS_PER_RUN,
  RARITY_DEFINITIONS,
  type CardRarity,
  type GroundEffect,
  type SeatLife,
  type CardId,
  type ItemId,
  type VariantId,
  type StatBonuses,
  type UpgradeScope,
  type RewardChoice,
  type SeatProgression,
  type CombatEvent,
  type Enemy,
  type GameMap,
  type GameplayState,
  type MatchPhase,
  type Tower,
  type TowerType,
  type TowerStats,
} from '@woodland/contracts';
import { canPlaceTower, starterMap, validateMap } from './index.ts';
import { Navigation } from './navigation.ts';
import { BalanceRecorder, type BalanceReport } from './balance.ts';
import {
  DEFAULT_WAVES,
  MAX_WAVE_CREATURES,
  validateWaveMetadata,
  waveSchedule,
  waveInfo,
  scaleWave,
} from './waves.ts';
export { DEFAULT_WAVES } from './waves.ts';

export interface WaveDefinition {
  name?: string;
  theme?: string;
  description?: string;
  species?: EnemySpecies;
  mix?: { species: EnemySpecies; count: number }[];
  /** Ordinary monsters per selected player; bosses remain singular. */
  count: number;
  health: number;
  speed: number;
  spawnInterval: number;
  reward: number;
  /** Gold per defeated creature, credited to the final-hit tower's seat. */
  bounty?: number;
  boss?: {
    species?: EnemySpecies;
    health: number;
    speed: number;
    bounty: number;
    leakDamage?: number;
  };
}
export interface SimulationOptions {
  startingLives?: number;
  startingGold?: number;
  waves?: WaveDefinition[];
  towerDamage?: number;
  towerRange?: number;
  towerInterval?: number;
  towerHealth?: number;
  enemyDamage?: number;
  enemyAttackInterval?: number;
  seed?: number;
  collectBalanceDiagnostics?: boolean;
}
type Outcome = { ok: boolean; code: string; message: string };
type BuiltTower = Omit<Tower, 'stats'>;
interface LiveEnemy extends Omit<Enemy, 'speedMultiplier' | 'slowSourceId'> {
  speed: number;
  progress: number;
  attackCooldown: number;
  bounty: number;
  leakDamage: number;
  burnSource: { seatId: number; towerId: string; power: number } | null;
  freezeImmuneTicks: number;
}
/** Pure fixed-step game rules. No transport, wall clock, or renderer dependencies. */
export class GameSimulation {
  readonly map: GameMap;
  private count: number;
  private villageIncome: number[] = [];
  private villageSent: number[] = [];
  private villageKilled: number[] = [];
  private villageSendReady: number[] = [];
  private villageBossReady: number[] = [];
  private villageMonsterLevels: number[] = [];
  private villageBossSends: number[] = [];
  private villageBossClaims: Set<string>[] = [];
  private villageCardKills: Map<string, number>[] = [];
  private villageRewards: boolean[][] = [];
  private villageRewardSerial = 0;
  private villageRelayed = new Set<LiveEnemy>();
  private bounded(value: number) {
    return Math.min(1_000_000_000, Math.max(0, value));
  }
  private nextVillageSeat(seatId: number): number | null {
    const index = this.initialRoster.indexOf(seatId);
    for (let offset = 1; offset <= this.initialRoster.length; offset++) {
      const next = this.initialRoster[(index + offset) % this.initialRoster.length];
      if (this.seatLives[next]?.status === 'alive') return next;
    }
    return null;
  }
  private relayVillageEnemy(enemy: LiveEnemy, seatId: number) {
    const lane = this.map.lanes!.find((lane) => lane.seatId === seatId)!;
    const [x, y] = this.map.spawns.find((spawn) => spawn.id === lane.spawnId)!.tile;
    this.villageRelayed.add(enemy);
    Object.assign(enemy, {
      goalId: lane.goalId,
      x,
      y,
      fromX: x,
      fromY: y,
      toX: null,
      toY: null,
      progress: 0,
      attackCooldown: 0,
      state: 'walking',
      targetTowerId: null,
      burnTicks: 0,
      burnSource: null,
      chillTicks: 0,
      freezeTicks: 0,
      freezeImmuneTicks: 0,
    });
  }
  sendMonster(seatId: number, monsterType: VillageSendType): Outcome {
    if (!this.village || this.phase !== 'wave' || this.simulationError)
      return this.fail('INVALID_PHASE', 'Sending is available during Village Wars.');
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!this.isSeatActive(seatId)) return this.fail('SEAT_ELIMINATED', 'This seat cannot send.');
    if (!isVillageSendType(monsterType)) return this.fail('INVALID_MONSTER', 'Unknown creature.');
    const monsterLevel = this.villageMonsterLevels[seatId];
    const definition = getVillageSendDefinition(monsterType, monsterLevel);
    if (this.tick < this.villageSendReady[seatId])
      return this.fail('SEND_COOLDOWN', 'Wait before sending again.');
    if (definition.boss && this.tick < this.villageBossReady[seatId])
      return this.fail('BOSS_COOLDOWN', 'Your boss send is cooling down.');
    if (this.enemies.length >= VILLAGE_MAX_ENEMIES)
      return this.fail('ENEMY_LIMIT', 'The creature limit is reached.');
    if (this.gold[seatId] < definition.cost)
      return this.fail('INSUFFICIENT_GOLD', 'Not enough gold.');
    const target = this.nextVillageSeat(seatId);
    if (target === null) return this.fail('NO_TARGET', 'No surviving lane.');
    const profile = ENEMY_DEFINITIONS[definition.species];
    const health = definition.health * profile.healthMultiplier;
    const enemy: LiveEnemy = {
      id: `enemy-${this.matchId}-${++this.entityId}`,
      senderSeatId: seatId,
      monsterLevel,
      species: definition.species,
      kind: definition.boss ? 'boss' : 'walker',
      goalId: '',
      x: 0,
      y: 0,
      fromX: 0,
      fromY: 0,
      toX: null,
      toY: null,
      health,
      maxHealth: health,
      state: 'walking',
      targetTowerId: null,
      speed: definition.speed * profile.speedMultiplier,
      bounty: definition.bounty,
      leakDamage: 1,
      progress: 0,
      attackCooldown: 0,
      burnTicks: 0,
      freezeTicks: 0,
      chillTicks: 0,
      burnSource: null,
      freezeImmuneTicks: 0,
    };
    this.relayVillageEnemy(enemy, target);
    this.enemies.push(enemy);
    this.gold[seatId] -= definition.cost;
    this.villageIncome[seatId] = this.bounded(this.villageIncome[seatId] + definition.income);
    this.villageSent[seatId]++;
    this.villageSendReady[seatId] = this.tick + VILLAGE_SEND_INTERVAL_TICKS;
    if (definition.boss) {
      this.villageBossReady[seatId] =
        this.tick + getVillageBossCooldownTicks(this.villageBossSends[seatId]);
      this.villageBossSends[seatId]++;
    }
    return this.ok('Creature sent.');
  }
  upgradeMonsters(seatId: number): Outcome {
    if (!this.village || this.phase !== 'wave' || this.simulationError)
      return this.fail('INVALID_PHASE', 'Monster upgrades are available during Village Wars.');
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot upgrade.');
    const cost = getVillageMonsterUpgradeCost(this.villageMonsterLevels[seatId]);
    if (cost === null)
      return this.fail('MAX_LEVEL', 'The next monster upgrade exceeds the economy limit.');
    if (this.gold[seatId] < cost) return this.fail('INSUFFICIENT_GOLD', 'Not enough gold.');
    this.gold[seatId] -= cost;
    this.villageMonsterLevels[seatId]++;
    this.villageBossSends[seatId] = 0;
    this.villageBossReady[seatId] = this.tick;
    return this.ok('Monsters upgraded to level ' + this.villageMonsterLevels[seatId] + '.');
  }
  private showVillageReward(seatId: number) {
    const seat = this.progression[seatId];
    if (seat.offer || !this.villageRewards[seatId].length || !this.isSeatActive(seatId)) return;
    const boss = this.villageRewards[seatId].shift()!;
    const serial = ++this.villageRewardSerial;
    seat.offer = {
      id: `offer-${this.matchId}-village-${serial}-${seatId}`,
      wave: serial,
      expiresAfterWave: 0,
      expiresAtTick: this.tick + VILLAGE_REWARD_TICKS,
      kind: boss ? 'boss' : 'cards',
      choices: this.buildRewardChoices(seat, serial, boss),
    };
  }
  private automaticVillageReward(seatId: number) {
    const seat = this.progression[seatId];
    this.refreshOffer(seat);
    const offer = seat.offer;
    if (!offer) return;
    const random = this.randomFor(seatId, offer.wave, 0x6d2b79f5);
    const choice = offer.choices[Math.floor(random() * offer.choices.length)];
    if (choice) this.selectReward(seatId, offer.id, choice.id, undefined, true);
  }
  private queueVillageReward(seatId: number, boss: boolean) {
    // Saturation resolves the oldest draft, so storage stays bounded and no reward is lost.
    if (this.villageRewards[seatId].length >= 128) this.automaticVillageReward(seatId);
    this.villageRewards[seatId].push(boss);
    this.showVillageReward(seatId);
  }
  private eliminateVillageSeat(seatId: number) {
    this.navigation.clear();
    this.villageBossReady[seatId] = 0;
    this.villageSendReady[seatId] = 0;
    this.bountyCarry[seatId] = 0;
    this.progression[seatId].offer = null;
    this.villageRewards[seatId] = [];
    for (const tower of [...this.towers])
      if (tower.seatId === seatId) this.removeTower(tower, true);
    this.progression[seatId].storage = [];
    this.groundEffects = this.groundEffects.filter((effect) => effect.seatId !== seatId);
    for (const enemy of this.enemies) {
      if (enemy.health <= 0 || this.laneSeat(enemy.goalId) !== seatId) continue;
      const target = this.nextVillageSeat(seatId);
      if (target !== null) this.relayVillageEnemy(enemy, target);
    }
  }
  private seatLives: SeatLife[] = [];
  private initialRoster: number[] = [];
  private winnerSeatIds: number[] = [];
  private laneRemaining = new Map<number, number>();
  private get competitive() {
    return this.map.mode === 'competitive' || this.village;
  }
  private get village() {
    return this.map.mode === 'village-wars';
  }
  isSeatActive(seatId: number): boolean {
    return (
      !this.competitive || this.phase === 'lobby' || this.seatLives[seatId]?.status === 'alive'
    );
  }
  private laneSeat(goalId: string): number | undefined {
    return this.map.lanes?.find((lane) => lane.goalId === goalId)?.seatId;
  }
  private canAffect(seatId: number, enemy: Pick<LiveEnemy, 'goalId'>) {
    return (
      !this.competitive || (this.isSeatActive(seatId) && this.laneSeat(enemy.goalId) === seatId)
    );
  }
  private definition(number = this.wave): WaveDefinition {
    if (!this.competitive || number <= this.waves.length)
      return this.waves[Math.min(this.waves.length - 1, Math.max(0, number - 1))];
    const tail = Math.min(5, this.waves.length);
    const offset = number - this.waves.length - 1;
    const source = this.waves[this.waves.length - tail + (offset % tail)];
    // A repeated act must not reset monster health after its boss wave.
    const cycleGrowth = Math.max(
      1.25,
      (this.waves.at(-1)!.health / this.waves[this.waves.length - tail].health) * 1.4,
    );
    const factor = Math.min(1000000, cycleGrowth ** (Math.floor(offset / tail) + 1));
    return {
      ...source,
      health: Math.min(1000000, source.health * factor),
      boss:
        number % 5 === 0
          ? {
              ...(source.boss ?? DEFAULT_WAVES[14].boss!),
              health: Math.min(
                1000000,
                (source.boss?.health ?? DEFAULT_WAVES[14].boss!.health) * factor,
              ),
            }
          : undefined,
    };
  }
  private options: Required<SimulationOptions>;
  private waves: WaveDefinition[] = [];
  private towers: BuiltTower[] = [];
  private enemies: LiveEnemy[] = [];
  private gold: number[] = [];
  private cooldowns = new Map<string, number>();
  private navigation = new Map<string, Navigation>();
  private spawnCursor = 0;
  private schedule: EnemySpecies[] = [];
  private events: CombatEvent[] = [];
  private eventId = 0;
  private entityId = 0;
  private matchId = 1;
  private tick = 0;
  private currentPhase: MatchPhase = 'lobby';
  private lives = STARTING_LIVES;
  private wave = 0;
  private remaining = 0;
  private spawnClock = 0;
  private kills = 0;
  private leaks = 0;
  private simulationError: string | null = null;
  private progression: SeatProgression[] = [];
  private intermissionTicks = 0;
  private runSeed = 0;
  private groundEffects: (GroundEffect & { towerId: string; power: number })[] = [];
  private burst = new Map<string, { remaining: number; ticks: number }>();
  private bountyCarry: number[] = [];
  private balance: BalanceRecorder | null = null;

  constructor(map: GameMap = starterMap, activeSeatCount = 1, options: SimulationOptions = {}) {
    this.map = validateMap(map);
    if (!this.map.supportedPlayerCounts.includes(activeSeatCount))
      throw new Error('Unsupported active seat count.');
    this.count = activeSeatCount;
    this.options = {
      startingLives: STARTING_LIVES,
      startingGold: STARTING_GOLD,
      waves: structuredClone(DEFAULT_WAVES),
      towerDamage: TOWER_DEFINITIONS.watchtower.damage,
      towerRange: TOWER_RANGE,
      towerInterval: 0.65,
      towerHealth: TOWER_HEALTH,
      enemyDamage: 50,
      enemyAttackInterval: 0.5,
      seed: 16381,
      collectBalanceDiagnostics: false,
      ...structuredClone(options),
    };
    for (const [key, value] of Object.entries(this.options))
      if (
        key !== 'waves' &&
        key !== 'seed' &&
        key !== 'collectBalanceDiagnostics' &&
        !(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000)
      )
        throw new Error(`Invalid simulation option: ${key}`);
    if (
      this.options.startingLives < 1 ||
      !Number.isInteger(this.options.startingLives) ||
      !Number.isInteger(this.options.startingGold) ||
      this.options.towerInterval < SIMULATION_STEP ||
      this.options.enemyAttackInterval < SIMULATION_STEP ||
      this.options.towerHealth <= 0
    )
      throw new Error('Invalid simulation timing or initial resources.');
    if (
      !Number.isSafeInteger(this.options.seed) ||
      this.options.seed < 0 ||
      this.options.seed > 0xffffffff
    )
      throw new Error('Invalid run seed.');
    if (
      !Array.isArray(this.options.waves) ||
      this.options.waves.length < 1 ||
      this.options.waves.length > 20
    )
      throw new Error('Invalid wave list.');
    for (const w of this.options.waves) {
      if (!w || typeof w !== 'object') throw new Error('Invalid wave definition.');
      validateWaveMetadata(w);
      if (
        !Number.isInteger(w.count) ||
        w.count < 1 ||
        w.count > MAX_WAVE_CREATURES ||
        !Number.isFinite(w.health) ||
        w.health <= 0 ||
        w.health > 100_000 ||
        !Number.isFinite(w.speed) ||
        w.speed <= 0 ||
        w.speed > 20 ||
        !Number.isFinite(w.spawnInterval) ||
        w.spawnInterval < SIMULATION_STEP ||
        w.spawnInterval > 60 ||
        !Number.isInteger(w.reward) ||
        w.reward < 0 ||
        w.reward > 1000 ||
        (w.bounty !== undefined &&
          (!Number.isInteger(w.bounty) || w.bounty < 0 || w.bounty > 1000)) ||
        (w.boss !== undefined &&
          (!Number.isFinite(w.boss.health) ||
            w.boss.health <= 0 ||
            w.boss.health > 100_000 ||
            !Number.isFinite(w.boss.speed) ||
            w.boss.speed <= 0 ||
            w.boss.speed > 20 ||
            !Number.isInteger(w.boss.bounty) ||
            w.boss.bounty < 0 ||
            w.boss.bounty > 1000 ||
            (w.boss.leakDamage !== undefined &&
              (!Number.isInteger(w.boss.leakDamage) ||
                w.boss.leakDamage < 1 ||
                w.boss.leakDamage > 100))))
      )
        throw new Error('Invalid wave definition.');
    }
    if (typeof this.options.collectBalanceDiagnostics !== 'boolean')
      throw new Error('Invalid simulation option: collectBalanceDiagnostics');
    this.initialize();
  }
  get phase() {
    return this.currentPhase;
  }
  get activeSeatCount() {
    return this.count;
  }
  goldFor(seatId: number) {
    return this.gold[seatId] ?? 0;
  }
  private ok(message: string): Outcome {
    return { ok: true, code: 'OK', message };
  }
  private fail(code: string, message: string): Outcome {
    return { ok: false, code, message };
  }
  getBalanceReport(): BalanceReport | null {
    return this.balance?.report() ?? null;
  }
  private initialize() {
    this.villageIncome = this.map.buildZones.map(() => VILLAGE_STARTING_INCOME);
    this.villageSent = this.map.buildZones.map(() => 0);
    this.villageKilled = this.map.buildZones.map(() => 0);
    this.villageSendReady = this.map.buildZones.map(() => 0);
    this.villageBossReady = this.map.buildZones.map(() => 0);
    this.villageMonsterLevels = this.map.buildZones.map(() => 1);
    this.villageBossSends = this.map.buildZones.map(() => 0);
    this.villageBossClaims = this.map.buildZones.map(() => new Set<string>());
    this.villageCardKills = this.map.buildZones.map(() => new Map<string, number>());
    this.villageRewards = this.map.buildZones.map(() => []);
    this.villageRewardSerial = 0;
    this.waves = this.options.waves.map((wave) =>
      scaleWave(wave, this.competitive ? 1 : this.count),
    );
    this.balance = this.options.collectBalanceDiagnostics ? new BalanceRecorder() : null;
    this.towers = [];
    this.groundEffects = [];
    this.burst.clear();
    this.bountyCarry = this.map.buildZones.map(() => 0);
    this.enemies = [];
    this.gold = this.map.buildZones.map(() => this.options.startingGold);
    this.cooldowns.clear();
    this.navigation.clear();
    this.events = [];
    this.eventId = 0;
    this.entityId = 0;
    this.tick = 0;
    this.currentPhase = 'lobby';
    this.lives = this.options.startingLives;
    this.initialRoster = [];
    this.winnerSeatIds = [];
    this.laneRemaining.clear();
    this.seatLives = this.competitive
      ? Array.from({ length: this.count }, (_, seatId) => ({
          seatId,
          lives: this.options.startingLives,
          maxLives: this.options.startingLives,
          status: 'waiting' as const,
          eliminatedWave: null,
          eliminatedTick: null,
        }))
      : [];
    this.wave = 0;
    this.remaining = 0;
    this.spawnClock = 0;
    this.spawnCursor = 0;
    this.schedule = [];
    this.kills = 0;
    this.leaks = 0;
    this.simulationError = null;
    this.intermissionTicks = 0;
    this.runSeed = (this.options.seed + Math.imul(this.matchId - 1, 0x9e3779b9)) >>> 0;
    this.progression = this.map.buildZones.map(({ seatId }) => ({
      seatId,
      cards: {},
      minimumTowerLevels: {},
      builtTypes: [],
      rerollsRemaining: REWARD_REROLLS_PER_RUN,
      paths: {},
      offer: null,
      storage: [],
      lastReward: null,
    }));
  }
  setCapacity(count: number): Outcome {
    if (this.phase !== 'lobby')
      return this.fail('MATCH_STARTED', 'Active seats are fixed until the next match.');
    if (!this.map.supportedPlayerCounts.includes(count))
      return this.fail('INVALID_CAPACITY', 'That capacity is not supported.');
    if (this.towers.some((t) => t.seatId >= count))
      return this.fail('SEAT_IN_USE', 'Clear the upstream defenses first.');
    this.count = count;
    this.waves = this.options.waves.map((wave) => scaleWave(wave, this.competitive ? 1 : count));
    if (this.competitive)
      this.seatLives = Array.from({ length: count }, (_, seatId) => ({
        seatId,
        lives: this.options.startingLives,
        maxLives: this.options.startingLives,
        status: 'waiting' as const,
        eliminatedWave: null,
        eliminatedTick: null,
      }));
    return this.ok('Room capacity updated.');
  }
  startMatch(participatingSeatIds?: number[]): Outcome {
    if (this.phase !== 'lobby') return this.fail('INVALID_PHASE', 'The match has already started.');
    if (this.competitive) {
      const roster = participatingSeatIds ?? Array.from({ length: this.count }, (_, i) => i);
      if (
        !roster.length ||
        new Set(roster).size !== roster.length ||
        roster.some((id) => !Number.isInteger(id) || id < 0 || id >= this.count)
      )
        return this.fail('INVALID_ROSTER', 'Choose at least one valid participating seat.');
      this.initialRoster = [...roster].sort((a, b) => a - b);
      for (const seat of this.seatLives)
        seat.status = roster.includes(seat.seatId) ? 'alive' : 'inactive';
    }
    this.currentPhase = this.village ? 'wave' : 'betweenWaves';
    return this.ok(
      this.village
        ? 'Village Wars started. Send monsters and defend your lane.'
        : 'Defend the village. Start wave 1 when ready.',
    );
  }
  startWave(): Outcome {
    if (this.village) return this.fail('NO_WAVES', 'Village Wars runs continuously.');
    if (this.wave > 0)
      return this.fail(
        'AUTO_WAVES',
        'Later waves start automatically after the ten-second intermission.',
      );
    if (this.phase !== 'betweenWaves' || this.simulationError)
      return this.fail('INVALID_PHASE', 'Finish the current wave before starting another.');
    this.beginWave();
    return this.ok(`Wave ${this.wave} is on its way.`);
  }
  private beginWave() {
    this.wave++;
    const definition = this.definition();
    this.schedule = waveSchedule(definition);
    this.remaining = definition.count + (definition.boss ? 1 : 0);
    if (this.competitive) {
      this.laneRemaining = new Map(
        this.seatLives.filter((s) => s.status === 'alive').map((s) => [s.seatId, this.remaining]),
      );
      this.remaining *= this.laneRemaining.size;
    }
    this.spawnClock = 0;
    this.currentPhase = 'wave';
    this.balance?.begin(this.wave, this.count);
    this.intermissionTicks = 0;
  }
  reset(): Outcome {
    if (this.phase !== 'victory' && this.phase !== 'defeat')
      return this.fail('INVALID_PHASE', 'Finish this match before starting a rematch.');
    this.matchId++;
    this.initialize();
    return this.ok('A new match is ready. Seats are unchanged.');
  }
  placeTower(seatId: number, x: number, y: number, towerType: TowerType = 'watchtower'): Outcome {
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    if (!isTowerType(towerType)) return this.fail('INVALID_TOWER_TYPE', 'Unknown tower type.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before building.');
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    const valid = canPlaceTower(this.map, this.towers, seatId, x, y);
    if (!valid.ok) return valid;
    if (this.enemies.some((e) => (e.fromX === x && e.fromY === y) || (e.toX === x && e.toY === y)))
      return this.fail('ENEMY_OCCUPIED', 'An enemy is crossing that cell.');
    const level = this.progression[seatId].minimumTowerLevels[towerType] ?? 1;
    const cost = getTowerBuildCost(towerType, level);
    if (this.gold[seatId] < cost) return this.fail('INSUFFICIENT_GOLD', 'Not enough gold.');
    this.gold[seatId] -= cost;
    this.towers.push({
      id: `tower-${this.matchId}-${++this.entityId}`,
      seatId,
      type: towerType,
      level,
      upgradeGold: cost - TOWER_DEFINITIONS[towerType].cost,
      x,
      y,
      health: this.options.towerHealth,
      item: null,
      itemInstanceId: null,
      variant: this.progression[seatId].paths[towerType] ?? null,
    });
    if (!this.progression[seatId].builtTypes.includes(towerType))
      this.progression[seatId].builtTypes.push(towerType);
    const built = this.towers[this.towers.length - 1];
    built.health = this.baseStats(built).maxHealth;
    this.balance?.register(built.id, built.seatId, built.type);
    this.navigation.clear();
    this.refreshOffer(this.progression[seatId]);
    return this.ok('Tower placed.');
  }
  upgradeTower(seatId: number, id: string): Outcome {
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before upgrading.');
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    const tower = this.towers.find((tower) => tower.id === id);
    if (!tower) return this.fail('TOWER_NOT_FOUND', 'That tower does not exist.');
    if (tower.seatId !== seatId)
      return this.fail('NOT_YOUR_TOWER', 'Only towers belonging to your seat can be upgraded.');
    if (tower.type === 'wall') return this.fail('NOT_UPGRADEABLE', 'Walls cannot be upgraded.');
    const cost = getTowerUpgradeCost(tower.type, tower.level);
    if (cost === null) return this.fail('MAX_LEVEL', 'That tower is at maximum level.');
    if (!getTowerUpgradePreview({ ...tower, stats: this.stats(tower) }))
      return this.fail(
        'STATS_CAPPED',
        'That tower has already reached its upgrade attribute caps.',
      );
    if (this.gold[seatId] < cost) return this.fail('INSUFFICIENT_GOLD', 'Not enough gold.');
    this.gold[seatId] -= cost;
    tower.level++;
    tower.upgradeGold += cost;
    return this.ok(`Tower upgraded to level ${tower.level} for ${cost} gold.`);
  }
  upgradeTowerType(seatId: number, towerType: TowerType, target: number): Outcome {
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!this.isSeatActive(seatId)) return this.fail('SEAT_ELIMINATED', 'This seat cannot act.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before upgrading.');
    if (!isTowerType(towerType) || towerType === 'wall')
      return this.fail('NOT_UPGRADEABLE', 'Choose an upgradeable tower type.');
    if (!Number.isInteger(target) || target < 2 || target > MAX_TOWER_LEVEL)
      return this.fail('INVALID_LEVEL', 'Choose a tower level from 2 to ' + MAX_TOWER_LEVEL + '.');
    const floor = this.progression[seatId].minimumTowerLevels[towerType] ?? 1;
    if (target <= floor)
      return this.fail('INVALID_LEVEL', 'Choose a level above the current minimum.');
    const affected = this.towers.filter(
      (tower) => tower.seatId === seatId && tower.type === towerType && tower.level < target,
    );
    let total = 0;
    for (const tower of affected) {
      const candidate = { ...tower };
      for (; candidate.level < target; candidate.level++) {
        if (!getTowerUpgradePreview({ ...candidate, stats: this.stats(candidate) }))
          return this.fail(
            'STATS_CAPPED',
            'A tower cannot reach that level because its attributes are capped.',
          );
      }
      total += getTowerUpgradeTotalCost(towerType, tower.level, target)!;
    }
    if (this.gold[seatId] < total)
      return this.fail('INSUFFICIENT_GOLD', 'Not enough gold to upgrade all towers.');
    this.gold[seatId] -= total;
    for (const tower of affected) {
      tower.upgradeGold += getTowerUpgradeTotalCost(towerType, tower.level, target)!;
      tower.level = target;
    }
    this.progression[seatId].minimumTowerLevels[towerType] = target;
    return this.ok(
      TOWER_DEFINITIONS[towerType].name +
        ' minimum is now level ' +
        target +
        ' for ' +
        total +
        ' gold.',
    );
  }
  convertWalls(seatId: number, towerType: TowerType): Outcome {
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!this.isSeatActive(seatId)) return this.fail('SEAT_ELIMINATED', 'This seat cannot act.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before converting Walls.');
    if (!isTowerType(towerType) || towerType === 'wall')
      return this.fail('INVALID_TOWER_TYPE', 'Choose a tower type to replace your Walls.');
    const walls = this.towers.filter((tower) => tower.seatId === seatId && tower.type === 'wall');
    if (!walls.length) return this.fail('NO_WALLS', 'Build Walls before converting them.');
    const level = this.progression[seatId].minimumTowerLevels[towerType] ?? 1;
    const cost = getWallConversionCost(walls, towerType, level)!;
    if (this.gold[seatId] < cost)
      return this.fail('INSUFFICIENT_GOLD', 'Not enough gold to convert all your Walls.');
    this.gold[seatId] = this.village
      ? this.bounded(this.gold[seatId] - cost)
      : this.gold[seatId] - cost;
    for (const tower of walls) {
      tower.type = towerType;
      tower.level = level;
      tower.upgradeGold = getTowerBuildCost(towerType, level) - TOWER_DEFINITIONS[towerType].cost;
      tower.variant = this.progression[tower.seatId].paths[towerType] ?? null;
      // Same entity and occupied cell: preserve breach targets, path blocking and existing damage.
      tower.health = Math.min(tower.health, this.baseStats(tower).maxHealth);
      this.cooldowns.delete(tower.id);
      this.burst.delete(tower.id);
      this.balance?.register(tower.id, seatId, towerType);
    }
    if (!this.progression[seatId].builtTypes.includes(towerType))
      this.progression[seatId].builtTypes.push(towerType);
    this.refreshOffer(this.progression[seatId]);
    return this.ok(
      'Converted ' +
        walls.length +
        ' Walls to ' +
        TOWER_DEFINITIONS[towerType].name +
        ' for ' +
        cost +
        ' gold.',
    );
  }
  sellTower(seatId: number, id: string): Outcome {
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before selling.');
    const index = this.towers.findIndex((t) => t.id === id);
    if (index < 0) return this.fail('TOWER_NOT_FOUND', 'That tower does not exist.');
    if (this.towers[index].seatId !== seatId)
      return this.fail('NOT_YOUR_TOWER', 'You can only sell your seat’s towers.');
    const refund = getTowerRefund(this.towers[index]);
    this.removeTower(this.towers[index], false);
    this.gold[seatId] = this.village
      ? this.bounded(this.gold[seatId] + refund)
      : this.gold[seatId] + refund;
    return this.ok(`Tower sold for ${refund} gold.`);
  }
  private removeTower(tower: BuiltTower, destroyed: boolean) {
    const index = this.towers.indexOf(tower);
    if (index < 0) return;
    if (!destroyed && tower.item && tower.itemInstanceId)
      this.progression[tower.seatId].storage.push({ id: tower.itemInstanceId, itemId: tower.item });
    this.towers.splice(index, 1);
    this.balance?.remove(tower.id);
    this.cooldowns.delete(tower.id);
    this.burst.delete(tower.id);
    this.navigation.clear();
    if (destroyed) this.event('destroy', tower.x, tower.y);
    this.refreshOffer(this.progression[tower.seatId]);
  }
  private event(
    kind: CombatEvent['kind'],
    x: number,
    y: number,
    toX = x,
    toY = y,
    radius?: number,
  ) {
    this.events.push({
      id: ++this.eventId,
      tick: this.tick,
      kind,
      x,
      y,
      toX,
      toY,
      ...(radius === undefined ? {} : { radius }),
    });
    if (this.events.length > 48) this.events.shift();
  }
  private nav(goalId: string) {
    let navigation = this.navigation.get(goalId);
    if (!navigation) {
      const goal = this.map.goals.find((goal) => goal.id === goalId)!;
      navigation = new Navigation(this.map, this.towers, goal.tile);
      this.navigation.set(goalId, navigation);
    }
    return navigation;
  }

  private matches(scope: UpgradeScope, type: TowerType) {
    if (type === 'wall') return false;
    return (
      scope === 'all' ||
      scope === type ||
      (scope === 'attack' && TOWER_DEFINITIONS[type].role === 'attack')
    );
  }
  private bonuses(tower: BuiltTower): Required<StatBonuses> {
    const result = {
      damage: 0,
      attackRate: 0,
      range: 0,
      slow: 0,
      aura: 0,
      splash: 0,
      instantGold: 0,
      killGold: 0,
      killGoldPercent: 0,
      waveGold: 0,
      lives: 0,
    };
    const add = (bonuses: StatBonuses, count = 1) => {
      for (const key of Object.keys(bonuses) as (keyof StatBonuses)[])
        result[key] += bonuses[key]! * count;
    };
    const progression = this.progression[tower.seatId];
    for (const [id, rank] of Object.entries(progression.cards)) {
      const card = CARD_DEFINITIONS[id as CardId];
      if (this.matches(card.scope, tower.type)) add(card.bonuses, rank);
    }
    const path = progression.paths[tower.type];
    if (path) add(VARIANT_DEFINITIONS[path].bonuses);
    if (tower.item) add(ITEM_DEFINITIONS[tower.item].bonuses);
    return result;
  }
  private baseStats(tower: BuiltTower): TowerStats {
    const definition = TOWER_DEFINITIONS[tower.type];
    const bonuses = this.bonuses(tower);
    const baseAttackInterval =
      tower.type === 'watchtower' ? this.options.towerInterval : definition.attackInterval;
    const attackRateBonus = Math.min(3, bonuses.attackRate);
    const levels = tower.type === 'wall' ? 0 : tower.level - 1;
    return {
      abilityPower:
        tower.type === 'wall' || tower.type === 'wind-chime' ? 1 : getTowerLevelPower(tower.level),
      auraDamagePercent: tower.variant === 'far-song' ? 0.2 : 0,
      auraIncomePercent:
        tower.variant === 'storm-song'
          ? Math.min(0.2, this.towers.filter((t) => t.seatId === tower.seatId).length * 0.01)
          : 0,
      damageAuraSourceId: null,
      incomeAuraSourceId: null,
      maxHealth: this.options.towerHealth,
      healthRegen: 0,
      damage:
        (tower.type === 'watchtower' ? this.options.towerDamage : definition.damage) *
        Math.min(5, 1 + bonuses.damage),
      range: Math.min(
        Math.max(8, tower.type === 'watchtower' ? this.options.towerRange : 8),
        (tower.type === 'watchtower' ? this.options.towerRange : definition.range) +
          bonuses.range +
          (tower.type === 'dew-bell' || tower.type === 'wind-chime' ? levels * 0.15 : 0),
      ),
      baseAttackInterval,
      attackInterval: baseAttackInterval
        ? Math.max(SIMULATION_STEP, baseAttackInterval / (1 + attackRateBonus))
        : 0,
      attackRateBonus,
      auraSourceId: null,
      splashRadius: Math.min(3, definition.splashRadius + bonuses.splash),
      slowPercent: Math.min(
        0.5,
        definition.slowPercent + bonuses.slow + (tower.type === 'dew-bell' ? levels * 0.01 : 0),
      ),
      auraPercent: Math.min(
        1,
        definition.auraPercent + bonuses.aura + (tower.type === 'wind-chime' ? levels * 0.01 : 0),
      ),
    };
  }
  private stats(tower: BuiltTower): TowerStats {
    const stats = this.baseStats(tower);
    if (TOWER_DEFINITIONS[tower.type].role !== 'attack') return stats;
    let strongest = 0,
      damage = 0,
      income = 0;
    for (const source of this.towers) {
      if (source.type !== 'wind-chime' || source.seatId !== tower.seatId) continue;
      const aura = this.baseStats(source);
      if (Math.hypot(source.x - tower.x, source.y - tower.y) > aura.range) continue;
      if (aura.auraDamagePercent > damage) {
        damage = aura.auraDamagePercent;
        stats.damageAuraSourceId = source.id;
      }
      if (aura.auraIncomePercent > income) {
        income = aura.auraIncomePercent;
        stats.incomeAuraSourceId = source.id;
      }
      if (aura.auraPercent > strongest) {
        strongest = aura.auraPercent;
        stats.auraSourceId = source.id;
      }
    }
    stats.damage = Math.min(
      (tower.type === 'watchtower'
        ? this.options.towerDamage
        : TOWER_DEFINITIONS[tower.type].damage) * 5,
      stats.damage * (1 + damage),
    );
    stats.damage *= stats.abilityPower;
    stats.auraIncomePercent = income;
    stats.auraDamagePercent = damage;
    stats.attackRateBonus = Math.min(3, stats.attackRateBonus + strongest);
    stats.attackInterval = Math.max(
      SIMULATION_STEP,
      stats.baseAttackInterval / (1 + stats.attackRateBonus),
    );
    return stats;
  }
  private slow(
    enemy: Pick<
      LiveEnemy,
      'x' | 'y' | 'chillTicks' | 'freezeTicks' | 'species' | 'goalId' | 'monsterLevel'
    >,
  ) {
    let strength = 0,
      slowSourceId: string | null = null;
    for (const tower of this.towers) {
      if (tower.type !== 'dew-bell' || !this.canAffect(tower.seatId, enemy)) continue;
      const stats = this.baseStats(tower);
      if (
        Math.hypot(enemy.x - tower.x, enemy.y - tower.y) <= stats.range &&
        stats.slowPercent > strength
      ) {
        strength = stats.slowPercent;
        slowSourceId = tower.id;
      }
    }
    if (enemy.chillTicks > 0) strength = Math.max(strength, 0.35);
    return {
      speedMultiplier:
        enemy.freezeTicks > 0
          ? 0
          : 1 -
            Math.min(0.5, strength) *
              (1 - getVillageEnemyTraits(enemy.species, enemy.monsterLevel ?? 1).slowResistance),
      slowSourceId,
    };
  }
  private equip(tower: BuiltTower, item: ItemId, instanceId: string) {
    tower.item = item;
    tower.itemInstanceId = instanceId;
  }

  equipItem(seatId: number, instanceId: string, towerId: string): Outcome {
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    if (this.phase === 'victory' || this.phase === 'defeat' || this.simulationError)
      return this.fail('MATCH_FINISHED', 'Start a rematch before equipping items.');
    const seat = this.progression[seatId];
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count || !seat)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    const index = seat.storage.findIndex((item) => item.id === instanceId);
    if (index < 0) return this.fail('ITEM_NOT_FOUND', 'That item is not in your seat storage.');
    const item = seat.storage[index];
    const tower = this.towers.find((tower) => tower.id === towerId);
    if (
      !tower ||
      tower.seatId !== seatId ||
      tower.item ||
      !this.matches(ITEM_DEFINITIONS[item.itemId].scope, tower.type)
    )
      return this.fail(
        'INVALID_TARGET',
        'Choose one of your eligible towers with an empty item slot.',
      );
    seat.storage.splice(index, 1);
    this.equip(tower, item.itemId, item.id);
    return this.ok(`${ITEM_DEFINITIONS[item.itemId].name} equipped.`);
  }
  private ownsScope(seatId: number, scope: UpgradeScope) {
    return (
      scope === 'all' ||
      this.towers.some((tower) => tower.seatId === seatId && this.matches(scope, tower.type))
    );
  }
  private cardEligible(seat: SeatProgression, id: CardId) {
    const definition = CARD_DEFINITIONS[id];
    if (!this.ownsScope(seat.seatId, definition.scope)) return false;
    const ranks = Object.entries(seat.cards)
      .filter(([card]) => CARD_DEFINITIONS[card as CardId].baseId === definition.baseId)
      .reduce((sum, [, rank]) => sum + (rank ?? 0), 0);
    if (definition.maxRank !== undefined && ranks >= definition.maxRank) return false;
    const matching = this.towers.filter(
      (tower) => tower.seatId === seat.seatId && this.matches(definition.scope, tower.type),
    );
    const total = (key: keyof StatBonuses) =>
      Object.entries(seat.cards).reduce(
        (sum, [card, rank]) =>
          sum + (CARD_DEFINITIONS[card as CardId].bonuses[key] ?? 0) * (rank ?? 0),
        0,
      );
    if (definition.bonuses.slow)
      return matching.some((tower) => this.baseStats(tower).slowPercent < 0.5 - 1e-9);
    if (definition.bonuses.aura)
      return matching.some((tower) => this.baseStats(tower).auraPercent < 1 - 1e-9);
    if (definition.bonuses.attackRate)
      return matching.some((tower) => this.baseStats(tower).attackRateBonus < 3 - 1e-9);
    if (definition.bonuses.damage)
      return matching.some((tower) => this.bonuses(tower).damage < 4 - 1e-9);
    if (definition.bonuses.range)
      return matching.length
        ? matching.some((tower) => this.baseStats(tower).range < 8 - 1e-9)
        : total('range') < 8 - 2.5 - 1e-9;
    return true;
  }
  /** Completion income is seat-wide; only live equipped wave-income items contribute. */
  private income(seatId: number, key: 'waveGold') {
    let total = 0;
    for (const [id, rank] of Object.entries(this.progression[seatId].cards))
      total += (CARD_DEFINITIONS[id as CardId].bonuses[key] ?? 0) * (rank ?? 0);
    for (const tower of this.towers)
      if (tower.seatId === seatId && tower.item)
        total += (ITEM_DEFINITIONS[tower.item].bonuses as StatBonuses)[key] ?? 0;
    return total;
  }

  private variantEligible(seat: SeatProgression, id: VariantId) {
    const definition = VARIANT_DEFINITIONS[id];
    return (
      this.ownsScope(seat.seatId, definition.scope) &&
      !seat.paths[definition.scope] &&
      (definition.requires ?? []).every((required) =>
        Object.values(seat.paths).includes(required),
      ) &&
      (definition.requiresBuilt ?? []).every((type) => seat.builtTypes.includes(type))
    );
  }
  private randomFor(seatId: number, wave: number, salt = 0) {
    let state =
      (this.runSeed ^ Math.imul(seatId + 1, 0x85ebca6b) ^ Math.imul(wave, 0xc2b2ae35) ^ salt) >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }
  private shuffle<T>(values: T[], random: () => number) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }
  private choiceEligible(seat: SeatProgression, choice: RewardChoice) {
    return choice.kind === 'card'
      ? this.cardEligible(seat, choice.cardId)
      : choice.kind === 'variant'
        ? this.variantEligible(seat, choice.variantId)
        : this.ownsScope(seat.seatId, ITEM_DEFINITIONS[choice.itemId].scope);
  }
  private rewardPool(seat: SeatProgression, boss: boolean): RewardChoice[] {
    return boss
      ? [
          ...(Object.keys(ITEM_DEFINITIONS) as ItemId[]).map((itemId) => ({
            id: itemId,
            kind: 'item' as const,
            itemId,
          })),
          ...(Object.keys(VARIANT_DEFINITIONS) as VariantId[]).map((variantId) => ({
            id: variantId,
            kind: 'variant' as const,
            variantId,
          })),
        ].filter((choice) => this.choiceEligible(seat, choice))
      : (Object.keys(CARD_DEFINITIONS) as CardId[])
          .filter((id) => CARD_DEFINITIONS[id].rarity === 'common')
          .map((cardId) => ({ id: cardId, kind: 'card' as const, cardId }))
          .filter((choice) => this.choiceEligible(seat, choice));
  }
  private withRarity(choice: RewardChoice, random: () => number): RewardChoice {
    if (choice.kind !== 'card' || CARD_DEFINITIONS[choice.cardId].rarity === 'legendary')
      return choice;
    let roll = random() * 100;
    let rarity: CardRarity = 'common';
    for (const [tier, definition] of Object.entries(RARITY_DEFINITIONS) as [
      CardRarity,
      { weight: number },
    ][]) {
      roll -= definition.weight;
      if (roll < 0) {
        rarity = tier;
        break;
      }
    }
    const baseId = CARD_DEFINITIONS[choice.cardId].baseId;
    const cardId = (rarity === 'common' ? baseId : `${baseId}-${rarity}`) as CardId;
    return { id: cardId, kind: 'card', cardId };
  }
  private sameEffect(a: RewardChoice, b: RewardChoice) {
    return a.kind === 'card' && b.kind === 'card'
      ? CARD_DEFINITIONS[a.cardId].baseId === CARD_DEFINITIONS[b.cardId].baseId
      : a.id === b.id;
  }
  private refreshOffer(seat: SeatProgression) {
    const offer = seat.offer;
    if (!offer) return;
    const retained = offer.choices.filter((choice) => this.choiceEligible(seat, choice));
    const boss = offer.kind === 'boss';
    const available = this.rewardPool(seat, boss);
    const missingVariant =
      boss &&
      !retained.some((choice) => choice.kind === 'variant') &&
      available.some((choice) => choice.kind === 'variant');
    if (retained.length === offer.choices.length && !missingVariant) return;
    const random = this.randomFor(seat.seatId, offer.wave, 0x71a4 ^ this.rewardSalt(seat));
    const pool = this.shuffle(
      available.filter((choice) => !retained.some((old) => this.sameEffect(old, choice))),
      random,
    );
    // Adding a newly eligible evolution must also repair a full three-item draft.
    if (missingVariant && retained.length === 3) retained.pop();
    for (const kind of boss ? (['item', 'variant'] as const) : []) {
      if (retained.some((choice) => choice.kind === kind)) continue;
      const index = pool.findIndex((choice) => choice.kind === kind);
      if (index >= 0 && retained.length < 3) retained.push(pool.splice(index, 1)[0]);
    }
    offer.choices = [
      ...retained,
      ...pool.slice(0, 3 - retained.length).map((choice) => this.withRarity(choice, random)),
    ];
  }
  private rewardSalt(seat: SeatProgression) {
    return Math.imul(REWARD_REROLLS_PER_RUN - seat.rerollsRemaining, 0x9e3779b9);
  }
  private buildRewardChoices(seat: SeatProgression, wave: number, boss: boolean) {
    const salt = this.rewardSalt(seat);
    const random = this.randomFor(seat.seatId, wave, salt);
    const pool = this.shuffle(this.rewardPool(seat, boss), random);
    let choices: RewardChoice[];
    if (boss) {
      const item = pool.find((choice) => choice.kind === 'item')!;
      const variant = pool.find((choice) => choice.kind === 'variant');
      const required = variant ? [item, variant] : [item];
      choices = [
        ...required,
        ...pool
          .filter((choice) => !required.some((old) => old.id === choice.id))
          .slice(0, 3 - required.length),
      ];
    } else {
      const generic = pool.find(
        (choice) => choice.kind === 'card' && CARD_DEFINITIONS[choice.cardId].scope === 'all',
      )!;
      choices = [generic, ...pool.filter((choice) => choice !== generic).slice(0, 2)];
    }
    // Independent, very rare per-draft roll; never produces other legendary cards.
    if (
      !boss &&
      this.cardEligible(seat, 'bounty-purse-legendary') &&
      this.randomFor(seat.seatId, wave, 0x1e6e9d ^ salt)() < 0.001
    )
      choices[choices.length - 1] = {
        id: 'bounty-purse-legendary',
        kind: 'card',
        cardId: 'bounty-purse-legendary',
      };
    return this.shuffle(
      choices.map((choice) => this.withRarity(choice, random)),
      random,
    );
  }
  private dealRewards() {
    for (const seat of this.progression.slice(0, this.count)) {
      if (!this.isSeatActive(seat.seatId)) continue;
      const boss = Boolean(this.definition().boss);
      seat.offer = {
        id: `offer-${this.matchId}-${this.wave}-${seat.seatId}`,
        wave: this.wave,
        expiresAfterWave: this.wave + 1,
        kind: boss ? 'boss' : 'cards',
        choices: this.buildRewardChoices(seat, this.wave, boss),
      };
    }
  }
  rerollReward(seatId: number, offerId: string): Outcome {
    if ((this.phase !== 'betweenWaves' && this.phase !== 'wave') || this.simulationError)
      return this.fail('INVALID_PHASE', 'Rewards can be rerolled until the following wave ends.');
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    const seat = this.progression[seatId];
    const offer = seat.offer;
    if (!offer || offer.id !== offerId || (!this.village && this.wave > offer.expiresAfterWave))
      return this.fail('STALE_OFFER', 'That reward offer has expired or was already chosen.');
    if (seat.rerollsRemaining <= 0)
      return this.fail('NO_REROLLS', 'This seat has used all three rerolls for this run.');
    seat.rerollsRemaining--;
    seat.offer = {
      ...offer,
      id: `offer-${this.matchId}-${offer.wave}-${seatId}-reroll-${REWARD_REROLLS_PER_RUN - seat.rerollsRemaining}`,
      choices: this.buildRewardChoices(seat, offer.wave, offer.kind === 'boss'),
    };
    return this.ok('Reward choices rerolled.');
  }
  private resolveRewards(force = false) {
    for (const seat of this.progression.slice(0, this.count)) {
      if (!this.isSeatActive(seat.seatId)) continue;
      this.refreshOffer(seat);
      const offer = seat.offer;
      if (!offer || (!force && this.wave < offer.expiresAfterWave)) continue;
      const choices = offer.choices.filter((choice) => this.choiceEligible(seat, choice));
      const random = this.randomFor(seat.seatId, offer.wave, 0x6d2b79f5);
      const choice = choices[Math.floor(random() * choices.length)];
      if (choice) this.selectReward(seat.seatId, offer.id, choice.id, undefined, true);
      else seat.offer = null;
    }
  }
  chooseReward(seatId: number, offerId: string, choiceId: string, towerId?: string): Outcome {
    return this.selectReward(seatId, offerId, choiceId, towerId, false);
  }
  private selectReward(
    seatId: number,
    offerId: string,
    choiceId: string,
    towerId: string | undefined,
    automatic: boolean,
  ): Outcome {
    if (
      (!automatic && this.phase !== 'betweenWaves' && this.phase !== 'wave') ||
      this.simulationError
    )
      return this.fail('INVALID_PHASE', 'Rewards can be chosen until the following wave ends.');
    if (!this.isSeatActive(seatId))
      return this.fail('SEAT_ELIMINATED', 'This seat cannot act in this match.');
    const seat = this.progression[seatId];
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= this.count || !seat)
      return this.fail('INVALID_SEAT', 'That seat is not active.');
    if (!seat.offer || seat.offer.id !== offerId)
      return this.fail('STALE_OFFER', 'That reward offer has expired or was already chosen.');
    if (!this.village && this.wave > seat.offer.expiresAfterWave)
      return this.fail('STALE_OFFER', 'That reward offer has expired.');
    const choice = seat.offer.choices.find((choice) => choice.id === choiceId);
    if (!choice) return this.fail('INVALID_CHOICE', 'Choose one of the offered rewards.');
    if (towerId !== undefined && choice.kind !== 'item')
      return this.fail('INVALID_TARGET', 'Only items have a tower target.');
    let name: string;
    if (choice.kind === 'card') {
      if (!this.cardEligible(seat, choice.cardId))
        return this.fail('INVALID_CHOICE', 'That card is no longer eligible.');
      seat.cards[choice.cardId] = (seat.cards[choice.cardId] ?? 0) + 1;
      if (this.currentPhase !== 'defeat') {
        const extra = CARD_DEFINITIONS[choice.cardId].bonuses.lives ?? 0;
        if (this.competitive) {
          this.seatLives[seatId].lives += extra;
          this.seatLives[seatId].maxLives += extra;
        } else this.lives += extra;
      }
      this.gold[seatId] += CARD_DEFINITIONS[choice.cardId].bonuses.instantGold ?? 0;
      name = CARD_DEFINITIONS[choice.cardId].name;
    } else if (choice.kind === 'variant') {
      if (!this.variantEligible(seat, choice.variantId))
        return this.fail('INVALID_CHOICE', 'That tower path is locked or missing a prerequisite.');
      const definition = VARIANT_DEFINITIONS[choice.variantId];
      seat.paths[definition.scope] = choice.variantId;
      for (const tower of this.towers)
        if (tower.seatId === seatId && tower.type === definition.scope)
          tower.variant = choice.variantId;
      name = definition.name;
    } else {
      const definition = ITEM_DEFINITIONS[choice.itemId];
      if (!this.ownsScope(seatId, definition.scope))
        return this.fail('INVALID_CHOICE', 'That item is no longer eligible.');
      const eligible = (tower: BuiltTower) =>
        tower.seatId === seatId && !tower.item && this.matches(definition.scope, tower.type);
      const target =
        towerId === undefined ? undefined : this.towers.find((tower) => tower.id === towerId);
      if (towerId !== undefined && (!target || !eligible(target)))
        return this.fail(
          'INVALID_TARGET',
          'Choose one of your eligible towers with an empty item slot.',
        );
      const instanceId = `item-${this.matchId}-${++this.entityId}`;
      if (target) this.equip(target, choice.itemId, instanceId);
      else seat.storage.push({ id: instanceId, itemId: choice.itemId });
      name = definition.name;
    }
    seat.offer = null;
    seat.lastReward = { name, automatic };
    if (this.village) {
      this.gold[seatId] = this.bounded(this.gold[seatId]);
      this.showVillageReward(seatId);
    }
    return this.ok(`${name} selected.`);
  }

  /** All damage routes share final-hit accounting, including orphaned lingering effects. */
  private damage(
    enemy: LiveEnemy,
    amount: number,
    seatId: number,
    towerId: string,
    direct = false,
  ) {
    if (enemy.health <= 0 || amount <= 0 || !this.canAffect(seatId, enemy)) return;
    const effective = Math.min(
      enemy.health,
      amount *
        (direct
          ? 1 - getVillageEnemyTraits(enemy.species, enemy.monsterLevel ?? 1).armorPercent
          : 1),
    );
    enemy.health -= effective;
    this.balance?.damage(towerId, effective);
    if (enemy.health > 1e-9) return;
    enemy.health = 0;
    this.kills++;
    const source = this.towers.find((t) => t.id === towerId && t.seatId === seatId);
    const percent =
      Object.entries(this.progression[seatId].cards).reduce(
        (sum, [id, rank]) =>
          sum + (CARD_DEFINITIONS[id as CardId].bonuses.killGoldPercent ?? 0) * (rank ?? 0),
        0,
      ) + (source ? this.stats(source).auraIncomePercent : 0);
    this.bountyCarry[seatId] += Math.round(enemy.bounty * percent * 100);
    const extra = Math.floor(this.bountyCarry[seatId] / 100);
    this.bountyCarry[seatId] %= 100;
    const item = source?.item ? (ITEM_DEFINITIONS[source.item].bonuses as StatBonuses) : undefined;
    const bounty = enemy.bounty + extra + (item?.killGold ?? 0);
    this.gold[seatId] = this.village
      ? this.bounded(this.gold[seatId] + bounty)
      : this.gold[seatId] + bounty;
    if (this.village && enemy.senderSeatId !== undefined && this.isSeatActive(enemy.senderSeatId)) {
      const sender = enemy.senderSeatId;
      this.villageKilled[sender]++;
      const cardKey = (enemy.monsterLevel ?? 1) + ':' + enemy.species;
      const previousKills = this.villageCardKills[sender].get(cardKey) ?? 0;
      if (previousKills < VILLAGE_CARD_KILLS) {
        const kills = previousKills + 1;
        this.villageCardKills[sender].set(cardKey, kills);
        if (kills === VILLAGE_CARD_KILLS) this.queueVillageReward(sender, false);
      }
      if (enemy.kind === 'boss') {
        const key = (enemy.monsterLevel ?? 1) + ':' + enemy.species;
        if (!this.villageBossClaims[sender].has(key)) {
          this.villageBossClaims[sender].add(key);
          this.queueVillageReward(sender, true);
        }
      }
    }
    this.balance?.kill(towerId, seatId, bounty);
    this.event('kill', enemy.x, enemy.y);
  }
  private stepAbilities() {
    for (const enemy of this.enemies) {
      enemy.freezeTicks = Math.max(0, enemy.freezeTicks - 1);
      enemy.chillTicks = Math.max(0, enemy.chillTicks - 1);
      enemy.freezeImmuneTicks = Math.max(0, enemy.freezeImmuneTicks - 1);
      if (enemy.burnTicks > 0) {
        enemy.burnTicks--;
        if (enemy.burnSource)
          this.damage(
            enemy,
            4 * enemy.burnSource.power * SIMULATION_STEP,
            enemy.burnSource.seatId,
            enemy.burnSource.towerId,
          );
      }
      let fire: { dps: number; seatId: number; towerId: string } | null = null;
      for (const patch of this.groundEffects)
        if (
          this.canAffect(patch.seatId, enemy) &&
          Math.hypot(enemy.x - patch.x, enemy.y - patch.y) <= patch.radius &&
          (!fire || fire.dps < 5 * patch.power)
        )
          fire = { dps: 5 * patch.power, seatId: patch.seatId, towerId: patch.towerId };
      let bell: { dps: number; seatId: number; towerId: string } | null = null;
      for (const tower of this.towers) {
        if (tower.type !== 'dew-bell' || !tower.variant || !this.canAffect(tower.seatId, enemy))
          continue;
        if (Math.hypot(enemy.x - tower.x, enemy.y - tower.y) > this.baseStats(tower).range)
          continue;
        const power = this.baseStats(tower).abilityPower;
        if (tower.variant === 'wide-dew' && (!bell || bell.dps < 6 * power))
          bell = { dps: 6 * power, seatId: tower.seatId, towerId: tower.id };
        if (tower.variant === 'deep-dew' && this.tick % 20 === 0 && !enemy.freezeImmuneTicks) {
          let salt = 0;
          for (const ch of `${tower.id}:${enemy.id}`) salt = Math.imul(salt, 31) + ch.charCodeAt(0);
          if (this.randomFor(tower.seatId, this.tick, salt)() < 0.25) {
            enemy.freezeTicks = 10;
            enemy.freezeImmuneTicks = 60;
          }
        }
      }
      if (fire) this.damage(enemy, fire.dps * SIMULATION_STEP, fire.seatId, fire.towerId);
      if (bell) this.damage(enemy, bell.dps * SIMULATION_STEP, bell.seatId, bell.towerId);
    }
    for (const effect of this.groundEffects) effect.remainingTicks--;
    this.groundEffects = this.groundEffects.filter((effect) => effect.remainingTicks > 0);
  }

  /** Exactly one 50 ms step; the room decides whether a controller is present. */
  step(): boolean {
    if (this.simulationError) return false;
    if (this.phase === 'betweenWaves' && this.intermissionTicks > 0) {
      this.tick++;
      this.intermissionTicks--;
      if (this.intermissionTicks === 0) this.beginWave();
      return true;
    }
    if (this.phase !== 'wave') return false;
    this.tick++;
    this.villageRelayed.clear();
    this.balance?.tick();
    if (this.village) {
      for (const seat of this.seatLives) {
        if (seat.status !== 'alive') continue;
        if (this.tick % VILLAGE_INCOME_TICKS === 0)
          this.gold[seat.seatId] = this.bounded(
            this.gold[seat.seatId] +
              this.villageIncome[seat.seatId] +
              this.income(seat.seatId, 'waveGold'),
          );
        const offer = this.progression[seat.seatId].offer;
        if (offer?.expiresAtTick !== undefined && this.tick >= offer.expiresAtTick)
          this.automaticVillageReward(seat.seatId);
      }
    }
    const wave = this.definition();
    this.spawnClock -= SIMULATION_STEP;
    while (!this.village && this.remaining > 0 && this.spawnClock <= 1e-9) {
      const lanes = this.competitive
        ? [...this.laneRemaining].filter(([, n]) => n > 0).map(([id]) => id)
        : [null];
      for (const seatId of lanes) {
        const spawn =
          seatId === null
            ? this.map.spawns[this.spawnCursor++ % this.map.spawns.length]
            : this.map.spawns.find(
                (s) => s.id === this.map.lanes!.find((l) => l.seatId === seatId)!.spawnId,
              )!;
        const pending = seatId === null ? this.remaining : this.laneRemaining.get(seatId)!;
        const [x, y] = spawn.tile;
        const boss = pending === 1 ? wave.boss : undefined;
        const species = boss
          ? (boss.species ?? 'leafling')
          : this.schedule[wave.count + (wave.boss ? 1 : 0) - pending];
        const profile = ENEMY_DEFINITIONS[species];
        const maxHealth = (boss?.health ?? wave.health) * profile.healthMultiplier;
        this.enemies.push({
          species,
          goalId: spawn.goalId,
          kind: boss ? 'boss' : 'walker',
          id: `enemy-${this.matchId}-${++this.entityId}`,
          x,
          y,
          fromX: x,
          fromY: y,
          toX: null,
          toY: null,
          health: maxHealth,
          maxHealth,
          state: 'walking',
          targetTowerId: null,
          speed: (boss?.speed ?? wave.speed) * profile.speedMultiplier,
          bounty: boss?.bounty ?? wave.bounty ?? DEFAULT_KILL_BOUNTY,
          leakDamage: boss?.leakDamage ?? 1,
          progress: 0,
          attackCooldown: 0,
          burnTicks: 0,
          freezeTicks: 0,
          chillTicks: 0,
          burnSource: null,
          freezeImmuneTicks: 0,
        });
        this.remaining--;
        if (seatId !== null) this.laneRemaining.set(seatId, pending - 1);
      }
      this.spawnClock += wave.spawnInterval;
    }
    // Recovery happens before new damage; dead creatures are never resurrected.
    for (const enemy of this.enemies)
      if (enemy.health > 0)
        enemy.health = Math.min(
          enemy.maxHealth,
          enemy.health +
            enemy.maxHealth *
              getVillageEnemyTraits(enemy.species, enemy.monsterLevel ?? 1).regenerationPercent *
              SIMULATION_STEP,
        );
    this.stepAbilities();
    // Resolve tower fire before movement. Killed enemies cannot leak or breach.
    for (const tower of this.towers) {
      if (!this.isSeatActive(tower.seatId)) continue;
      const stats = this.stats(tower);
      if (!stats.attackInterval) continue;
      // Fractional readiness preserves partial progress when an aura changes.
      const readiness = Math.min(
        1,
        (this.cooldowns.get(tower.id) ?? 1) + SIMULATION_STEP / stats.attackInterval,
      );
      this.cooldowns.set(tower.id, readiness);
      const burst = this.burst.get(tower.id);
      if (burst) burst.ticks--;
      const burstReady = burst && burst.ticks <= 0;
      if (burst && !burstReady) continue;
      if (!burstReady && readiness < 1 - 1e-9) continue;
      let target: LiveEnemy | undefined,
        best = stats.range ** 2 + 1e-9;
      for (const enemy of this.enemies) {
        if (enemy.health <= 0 || !this.canAffect(tower.seatId, enemy)) continue;
        const distance = (enemy.x - tower.x) ** 2 + (enemy.y - tower.y) ** 2;
        if (distance < best || (distance === best && target && enemy.id < target.id)) {
          best = distance;
          target = enemy;
        }
      }
      if (!target) continue;
      if (burstReady) {
        burst.remaining--;
        burst.ticks = 2;
        if (!burst.remaining) this.burst.delete(tower.id);
      } else {
        this.cooldowns.set(tower.id, 0);
        if (tower.variant === 'swift-watch') this.burst.set(tower.id, { remaining: 2, ticks: 2 });
      }
      this.event('shot', tower.x, tower.y, target.x, target.y);
      const victims = stats.splashRadius
        ? this.enemies
            .filter(
              (enemy) =>
                enemy.health > 0 &&
                this.canAffect(tower.seatId, enemy) &&
                Math.hypot(enemy.x - target!.x, enemy.y - target!.y) <= stats.splashRadius,
            )
            .sort((a, b) =>
              a === target
                ? -1
                : b === target
                  ? 1
                  : Math.hypot(a.x - target!.x, a.y - target!.y) -
                      Math.hypot(b.x - target!.x, b.y - target!.y) || a.id.localeCompare(b.id),
            )
            .slice(0, TOWER_DEFINITIONS[tower.type].maxTargets)
        : [target];
      if (stats.splashRadius)
        this.event('splash', target.x, target.y, target.x, target.y, stats.splashRadius);
      if (tower.variant === 'scatter-stone') {
        this.groundEffects.push({
          id: `fire-${this.matchId}-${++this.entityId}`,
          kind: 'fire',
          seatId: tower.seatId,
          towerId: tower.id,
          power: stats.abilityPower,
          x: target.x,
          y: target.y,
          radius: stats.splashRadius,
          remainingTicks: 60,
        });
        // Bounded patches; overlaps apply strongest damage once per enemy.
        if (this.groundEffects.length > 64) this.groundEffects.shift();
      }
      for (const victim of victims) {
        this.damage(victim, stats.damage, tower.seatId, tower.id, true);
        if (victim.health > 0 && tower.variant === 'long-watch') {
          if (
            !victim.burnTicks ||
            !victim.burnSource ||
            victim.burnSource.power <= stats.abilityPower
          )
            victim.burnSource = {
              seatId: tower.seatId,
              towerId: tower.id,
              power: stats.abilityPower,
            };
          victim.burnTicks = 60;
        }
        if (victim.health > 0 && tower.variant === 'heavy-stone') victim.chillTicks = 40;
      }
    }
    this.enemies = this.enemies.filter((e) => e.health > 0);
    const survivors: LiveEnemy[] = [];
    for (const enemy of this.enemies) {
      if (this.village && this.villageRelayed.has(enemy)) {
        survivors.push(enemy);
        continue;
      }
      if (this.competitive && !this.isSeatActive(this.laneSeat(enemy.goalId)!)) {
        if (!this.village) continue;
        const next = this.nextVillageSeat(this.laneSeat(enemy.goalId)!);
        if (next === null) continue;
        this.relayVillageEnemy(enemy, next);
        survivors.push(enemy);
        continue;
      }
      const goal = this.map.goals.find((goal) => goal.id === enemy.goalId)!.tile;
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - SIMULATION_STEP);
      let movement = enemy.speed * this.slow(enemy).speedMultiplier * SIMULATION_STEP;
      while (movement > 1e-9) {
        if (enemy.toX === null || enemy.toY === null) {
          if (enemy.fromX === goal[0] && enemy.fromY === goal[1]) break;
          const nav = this.nav(enemy.goalId);
          let blocking = enemy.targetTowerId
            ? this.towers.find((t) => t.id === enemy.targetTowerId)
            : undefined;
          if (
            nav.hasOpenRoute(enemy.fromX, enemy.fromY) ||
            !blocking ||
            Math.abs(blocking.x - enemy.fromX) + Math.abs(blocking.y - enemy.fromY) !== 1
          ) {
            enemy.targetTowerId = null;
            blocking = undefined;
          }
          if (!blocking) {
            const next = nav.next(enemy.fromX, enemy.fromY);
            if (!next) {
              this.simulationError = 'No route through permanent terrain. Match paused.';
              break;
            }
            blocking = this.towers.find((t) => t.x === next[0] && t.y === next[1]);
            if (!blocking) {
              enemy.toX = next[0];
              enemy.toY = next[1];
              enemy.progress = 0;
            }
          }
          if (blocking) {
            enemy.state = 'attacking';
            enemy.targetTowerId = blocking.id;
            if (enemy.attackCooldown <= 1e-9) {
              blocking.health -= this.options.enemyDamage;
              enemy.attackCooldown = this.options.enemyAttackInterval;
              this.event('breach', enemy.x, enemy.y, blocking.x, blocking.y);
              if (blocking.health <= 0) this.removeTower(blocking, true);
            }
            break;
          }
        }
        enemy.state = 'walking';
        enemy.targetTowerId = null;
        if (enemy.toX === null || enemy.toY === null) break;
        const amount = Math.min(1 - enemy.progress, movement);
        enemy.progress += amount;
        movement -= amount;
        enemy.x = enemy.fromX + (enemy.toX - enemy.fromX) * enemy.progress;
        enemy.y = enemy.fromY + (enemy.toY - enemy.fromY) * enemy.progress;
        if (enemy.progress >= 1 - 1e-9) {
          enemy.fromX = enemy.toX;
          enemy.fromY = enemy.toY;
          enemy.x = enemy.fromX;
          enemy.y = enemy.fromY;
          enemy.toX = null;
          enemy.toY = null;
          enemy.progress = 0;
        }
      }
      if (enemy.fromX === goal[0] && enemy.fromY === goal[1] && enemy.toX === null) {
        const life = this.competitive ? this.seatLives[this.laneSeat(enemy.goalId)!] : null;
        this.balance?.leak(Math.min(life?.lives ?? this.lives, enemy.leakDamage));
        if (life) {
          const lostLives = Math.min(life.lives, enemy.leakDamage);
          life.lives = Math.max(0, life.lives - enemy.leakDamage);
          if (this.village && this.initialRoster.length >= 2 && enemy.senderSeatId !== undefined) {
            const sender = this.seatLives[enemy.senderSeatId];
            if (sender?.status === 'alive') {
              sender.lives += lostLives;
              sender.maxLives = Math.max(sender.maxLives, sender.lives);
            }
          }
          if (life.lives === 0) {
            life.status = 'eliminated';
            life.eliminatedWave = this.wave;
            life.eliminatedTick = this.tick;
            this.progression[life.seatId].offer = null;
            if (this.village) this.eliminateVillageSeat(life.seatId);
            this.remaining -= this.laneRemaining.get(life.seatId) ?? 0;
            this.laneRemaining.delete(life.seatId);
          }
        } else this.lives -= enemy.leakDamage;
        this.leaks++;
        this.event('leak', goal[0], goal[1]);
        if (this.village) {
          const next = this.nextVillageSeat(life!.seatId);
          if (next !== null) {
            this.relayVillageEnemy(enemy, next);
            survivors.push(enemy);
          }
        }
        if (!this.competitive && this.lives <= 0) {
          this.lives = 0;
          this.currentPhase = 'defeat';
          break;
        }
      } else survivors.push(enemy);
    }
    this.enemies = survivors;
    if (this.competitive) {
      this.enemies = this.enemies.filter(
        (e) => this.seatLives[this.laneSeat(e.goalId)!].status === 'alive',
      );
      this.groundEffects = this.groundEffects.filter((e) => this.isSeatActive(e.seatId));
      const alive = this.seatLives.filter((s) => s.status === 'alive');
      if (!alive.length || (this.initialRoster.length >= 2 && alive.length === 1)) {
        this.winnerSeatIds = alive.map((s) => s.seatId);
        this.currentPhase = alive.length ? 'victory' : 'defeat';
        this.enemies = [];
        this.groundEffects = [];
        this.remaining = 0;
        for (const seat of this.progression) seat.offer = null;
        if (this.village) this.villageRewards = this.villageRewards.map(() => []);
        return true;
      }
    }
    if (this.currentPhase === 'defeat') {
      this.resolveRewards(true);
      this.enemies = [];
      this.groundEffects = [];
      this.remaining = 0;
      return true;
    }
    if (this.simulationError) return true;
    if (!this.village && this.remaining === 0 && this.enemies.length === 0) {
      this.resolveRewards();
      this.groundEffects = [];
      this.burst.clear();
      for (let seat = 0; seat < this.count; seat++) {
        if (!this.isSeatActive(seat)) continue;
        const bonus = wave.reward + this.income(seat, 'waveGold');
        this.gold[seat] += bonus;
        this.balance?.bonus(seat, bonus);
      }
      this.balance?.complete();
      this.currentPhase =
        !this.competitive && this.wave === this.waves.length ? 'victory' : 'betweenWaves';
      if (this.currentPhase === 'betweenWaves') {
        this.intermissionTicks = INTERMISSION_TICKS;
        this.dealRewards();
      }
    }
    return true;
  }
  getState(): GameplayState {
    return structuredClone({
      mode: this.village ? 'village-wars' : this.competitive ? 'competitive' : 'team',
      villageWars: this.village
        ? {
            incomeTicks: VILLAGE_INCOME_TICKS - (this.tick % VILLAGE_INCOME_TICKS),
            incomePeriodTicks: VILLAGE_INCOME_TICKS,
            rewardChoiceTicks: VILLAGE_REWARD_TICKS,
            seats: this.seatLives.map((seat) => ({
              seatId: seat.seatId,
              monsterLevel: this.villageMonsterLevels[seat.seatId],
              monsterUpgradeCost: getVillageMonsterUpgradeCost(
                this.villageMonsterLevels[seat.seatId],
              ),
              bossSendsAtLevel: this.villageBossSends[seat.seatId],
              bossRewardsClaimed: VILLAGE_SEND_TYPES.filter((type) =>
                this.villageBossClaims[seat.seatId].has(
                  this.villageMonsterLevels[seat.seatId] + ':' + type,
                ),
              ),
              income:
                seat.status === 'eliminated' || seat.status === 'inactive'
                  ? 0
                  : this.bounded(
                      this.villageIncome[seat.seatId] + this.income(seat.seatId, 'waveGold'),
                    ),
              sent: this.villageSent[seat.seatId],
              sentKilled: this.villageKilled[seat.seatId],
              cardRewards: VILLAGE_SEND_TYPES.map((monsterType) => {
                const key = this.villageMonsterLevels[seat.seatId] + ':' + monsterType;
                const kills = this.villageCardKills[seat.seatId].get(key) ?? 0;
                return { monsterType, kills, claimed: kills >= VILLAGE_CARD_KILLS };
              }),
              bossCooldownTicks: Math.max(0, this.villageBossReady[seat.seatId] - this.tick),
              nextSeatId: seat.status === 'alive' ? this.nextVillageSeat(seat.seatId) : null,
              pendingRewards:
                this.villageRewards[seat.seatId].length +
                (this.progression[seat.seatId].offer ? 1 : 0),
            })),
          }
        : null,
      seatLives: this.seatLives,
      winnerSeatIds: this.winnerSeatIds,
      groundEffects: this.groundEffects.map(({ towerId, power, ...effect }) => effect),
      matchId: this.matchId,
      tick: this.tick,
      phase: this.phase,
      towers: this.towers.map((tower) => ({ ...tower, stats: this.stats(tower) })),
      enemies: this.enemies.map(
        ({
          speed,
          progress,
          attackCooldown,
          bounty,
          leakDamage,
          burnSource,
          freezeImmuneTicks,
          ...enemy
        }) => ({
          ...enemy,
          ...this.slow(enemy),
        }),
      ),
      gold: this.gold,
      lives: this.lives,
      maxLives:
        this.options.startingLives +
        this.progression.reduce(
          (sum, seat) =>
            sum +
            Object.entries(seat.cards).reduce(
              (value, [id, rank]) =>
                value + (CARD_DEFINITIONS[id as CardId].bonuses.lives ?? 0) * (rank ?? 0),
              0,
            ),
          0,
        ),
      wave: this.wave,
      totalWaves: this.competitive ? 0 : this.waves.length,
      waveInfo: waveInfo(
        this.definition(
          this.phase === 'lobby' || this.phase === 'betweenWaves' ? this.wave + 1 : this.wave,
        ),
        this.phase === 'lobby' || this.phase === 'betweenWaves' ? this.wave + 1 : this.wave,
      ),
      remainingToSpawn: this.remaining,
      kills: this.kills,
      leaks: this.leaks,
      combatEvents: this.events,
      simulationError: this.simulationError,
      progression: this.progression,
      intermissionTicks: this.intermissionTicks,
      runSeed: this.runSeed,
    });
  }
}
