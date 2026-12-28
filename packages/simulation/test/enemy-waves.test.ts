import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  ENEMY_DEFINITIONS,
  type EnemySpecies,
  type GameMap,
  type Tile,
  type VariantId,
} from '@woodland/contracts';
import { DEFAULT_WAVES, GameSimulation, getMap, type WaveDefinition } from '../src/index.ts';
import { waveSchedule } from '../src/waves.ts';

const map: GameMap = {
  schemaVersion: 1,
  id: 'enemy-checkpoint',
  name: 'Enemy checkpoint',
  width: 7,
  height: 9,
  terrainRows: ['#######', ...Array<string>(7).fill('#.....#'), '#######'],
  supportedPlayerCounts: [1],
  buildZones: [
    {
      seatId: 0,
      tiles: Array.from(
        { length: 35 },
        (_, i) => [(i % 5) + 1, Math.floor(i / 5) + 1] as Tile,
      ).filter(([x, y]) => !(x === 3 && (y === 1 || y === 7))),
    },
  ],
  spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [3, 7] }],
};
const plain: WaveDefinition = { count: 1, health: 100, speed: 0.1, spawnInterval: 0.05, reward: 0 };
function checkpoint(species: EnemySpecies, tower = true) {
  const game = new GameSimulation(map, 1, {
    waves: [{ ...plain, species }],
    towerInterval: 60,
    towerRange: 100,
  });
  if (tower) assert.equal(game.placeTower(0, 2, 2).ok, true);
  game.startMatch();
  game.startWave();
  game.step();
  return game;
}

function evolvedBell(variant: VariantId, species: EnemySpecies) {
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameSimulation(map, 1, {
      seed,
      startingGold: 200,
      towerRange: 100,
      towerInterval: 0.05,
      waves: [
        { ...plain, health: 1, boss: { health: 1, speed: 0.1, bounty: 1 } },
        { ...plain, species, health: 10000 },
      ],
    });
    game.placeTower(0, 2, 2, 'dew-bell');
    game.placeTower(0, 2, 3);
    game.startMatch();
    game.startWave();
    game.step();
    game.step();
    const offer = game.getState().progression[0].offer;
    if (!offer?.choices.some((choice) => choice.id === variant)) continue;
    assert.equal(game.chooseReward(0, offer.id, variant).ok, true);
    for (let i = 0; i < 200; i++) game.step();
    return game;
  }
  assert.fail('No seed produced the requested bell checkpoint');
}

test('fifteen themed waves introduce distinct features, mixed packs and exactly three bosses', () => {
  assert.equal(DEFAULT_WAVES.length, 15);
  assert.deepEqual(
    DEFAULT_WAVES.flatMap((w, i) => (w.boss ? [i + 1] : [])),
    [5, 10, 15],
  );
  assert.deepEqual(
    [...new Set(DEFAULT_WAVES.map((w) => w.theme))],
    ['Meadow', 'Mosswood', 'Emberfall'],
  );
  assert.equal(new Set(DEFAULT_WAVES.map((w) => w.name)).size, 15);
  assert.equal(new Set(DEFAULT_WAVES.map((w) => w.description)).size, 15);
  assert.equal(new GameSimulation().getState().waveInfo?.name, DEFAULT_WAVES[0].name);
  for (const w of DEFAULT_WAVES) {
    new GameSimulation(map, 1, { waves: [w] });
    const schedule = waveSchedule(w);
    assert.equal(schedule.length, w.count);
    if (w.mix)
      for (const entry of w.mix)
        assert.equal(schedule.filter((s) => s === entry.species).length, entry.count);
  }
  assert.deepEqual(waveSchedule(DEFAULT_WAVES[2]).slice(0, 4), [
    'leafling',
    'runner',
    'leafling',
    'runner',
  ]);
});

test('invalid species, mixtures and unbounded metadata/resources reject before spawning', () => {
  for (const extra of [
    { species: 'ghost' },
    { boss: { health: 100, speed: 1, bounty: 1, species: 'ghost' } },
    { mix: [] },
    { mix: [{ species: 'runner', count: 2 }] },
    { mix: [{ species: 'runner', count: 0 }] },
    { mix: [{ species: 'ghost', count: 1 }] },
    { name: 'x'.repeat(81) },
    { theme: '' },
    { description: 5 },
    { health: 100001 },
    { spawnInterval: 61 },
    { boss: { health: 100001, speed: 1, bounty: 1 } },
  ])
    assert.throws(
      () => new GameSimulation(map, 1, { waves: [{ ...plain, ...extra } as WaveDefinition] }),
    );
});

test('species profiles apply health/speed and armor reduces direct hits only', () => {
  const leaf = checkpoint('leafling').getState().enemies[0];
  const shell = checkpoint('armored').getState().enemies[0];
  const runner = checkpoint('runner', false).getState().enemies[0];
  assert.equal(leaf.health, 100 - TOWER_DEFINITIONS.watchtower.damage);
  assert.equal(shell.maxHealth, 135);
  assert.ok(Math.abs(shell.health - (135 - TOWER_DEFINITIONS.watchtower.damage * 0.7)) < 1e-8);
  assert.equal(runner.maxHealth, 70);
  assert.ok(runner.y > checkpoint('leafling', false).getState().enemies[0].y);
});

test('regeneration is stepped, capped, and cannot prevent lethal final-hit credit', () => {
  const game = checkpoint('regenerator');
  const first = game.getState().enemies[0];
  assert.equal(first.health, first.maxHealth - TOWER_DEFINITIONS.watchtower.damage);
  assert.equal(game.getState().enemies[0].health, first.health);
  game.step();
  assert.ok(Math.abs(game.getState().enemies[0].health - first.health - 0.11) < 1e-8);
  for (let i = 0; i < 200; i++) game.step();
  assert.equal(game.getState().enemies[0].health, first.maxHealth);
  const lethal = new GameSimulation(map, 1, {
    waves: [{ ...plain, species: 'regenerator', health: 1, bounty: 7 }],
    towerRange: 100,
  });
  lethal.placeTower(0, 2, 2);
  lethal.startMatch();
  lethal.startWave();
  lethal.step();
  assert.equal(lethal.getState().kills, 1);
  assert.equal(lethal.goldFor(0), 67);
  assert.equal(lethal.phase, 'victory');
  assert.equal(lethal.getState().progression[0].offer, null);
});

test('slow resistance weakens ordinary bell slow while legacy fixtures retain their profile', () => {
  for (const species of ['leafling', 'steadfast', 'ember-ancient'] as const) {
    const game = checkpoint(species, false);
    game.placeTower(0, 2, 2, 'dew-bell');
    assert.ok(
      Math.abs(
        game.getState().enemies[0].speedMultiplier -
          (1 - 0.25 * (1 - ENEMY_DEFINITIONS[species].slowResistance)),
      ) < 1e-8,
    );
  }
  const legacy = new GameSimulation(map, 1, {
    waves: [{ ...plain, boss: { health: 5, speed: 1, bounty: 1 } }],
  });
  legacy.startMatch();
  legacy.startWave();
  legacy.step();
  legacy.step();
  assert.ok(legacy.getState().enemies.every((enemy) => enemy.species === 'leafling'));
});

test('armor does not reduce continuous fire and slow resistance does not weaken freezes', () => {
  const fire = evolvedBell('wide-dew', 'armored');
  fire.step();
  const target = fire.getState().enemies[0];
  assert.ok(
    Math.abs(
      target.maxHealth - target.health - (TOWER_DEFINITIONS.watchtower.damage * 0.7 + 6 * 0.05),
    ) < 1e-8,
  );
  const ice = evolvedBell('deep-dew', 'steadfast');
  for (let i = 0; i < 1000 && !ice.getState().enemies.some((enemy) => enemy.freezeTicks > 0); i++)
    ice.step();
  const frozen = ice.getState().enemies.find((enemy) => enemy.freezeTicks > 0);
  assert.ok(frozen);
  assert.equal(frozen.speedMultiplier, 0);
});

test('mixed species scale by selected players and rotate across entrances retaining goals', () => {
  const fork = getMap('fork-in-the-road');
  const mixed: WaveDefinition = {
    ...plain,
    count: 6,
    speed: 0.1,
    mix: [
      { species: 'runner', count: 3 },
      { species: 'armored', count: 3 },
    ],
  };
  const game = new GameSimulation(fork, 6, { waves: [mixed] });
  game.startMatch();
  game.startWave();
  for (let i = 0; i < 36; i++) game.step();
  const state = game.getState();
  assert.equal(state.remainingToSpawn, 0);
  assert.deepEqual(
    state.enemies.map((e) => e.species),
    Array.from({ length: 6 }, () => waveSchedule(mixed)).flat(),
  );
  assert.deepEqual(
    state.enemies.map((e) => [e.fromX, e.fromY]),
    Array.from({ length: 6 }, () => fork.spawns.map((s) => s.tile)).flat(),
  );
  assert.deepEqual(
    state.enemies.map((e) => e.goalId),
    Array.from({ length: 6 }, () => fork.spawns.map((s) => s.goalId)).flat(),
  );
  assert.equal(
    state.waveInfo?.creatures.reduce((sum, e) => sum + e.count, 0),
    36,
  );
});

test('wave information previews the next wave and retains the current terminal wave', () => {
  const waves = [
    { ...plain, health: 1, name: 'Opening' },
    {
      ...plain,
      health: 1,
      name: 'Final',
      boss: { species: 'moss-elder' as const, health: 1, speed: 1, bounty: 1 },
    },
  ];
  const game = new GameSimulation(map, 1, { waves, towerRange: 100, towerInterval: 0.05 });
  game.placeTower(0, 2, 2);
  game.startMatch();
  assert.equal(game.getState().waveInfo?.name, 'Opening');
  game.startWave();
  game.step();
  assert.equal(game.getState().waveInfo?.name, 'Final');
  assert.equal(game.getState().waveInfo?.boss, 'moss-elder');
  for (let i = 0; i < 210 && game.phase !== 'victory'; i++) game.step();
  assert.equal(game.phase, 'victory');
  assert.equal(game.getState().waveInfo?.name, 'Final');
  assert.equal(game.getState().progression[0].offer, null);
});
