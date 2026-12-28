import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { CARD_DEFINITIONS, TOWER_DEFINITIONS, type TowerType } from '@woodland/contracts';
import { DEFAULT_WAVES, GameSimulation, getMap } from '@woodland/simulation';

const { values } = parseArgs({ options: { output: { type: 'string' } } });
const samples = [];
for (const mapId of ['starter-glade', 'five-lanes']) {
  for (const wave of [1, 5, 6, 10, 11, 15]) {
    const map = getMap(mapId);
    const simulation = new GameSimulation(map, 1, {
      seed: 42,
      startingGold: 1000,
      startingLives: 100000,
      waves: [DEFAULT_WAVES[wave - 1]],
      collectBalanceDiagnostics: true,
    });
    const types: TowerType[] =
      wave === 1
        ? ['watchtower', 'watchtower', 'watchtower', 'watchtower']
        : [
            'watchtower',
            'stone-lobber',
            'dew-bell',
            'wind-chime',
            'watchtower',
            'stone-lobber',
            'dew-bell',
            'wind-chime',
          ];
    const cells = map.buildZones[0].tiles.filter(([x, y]) => x % 2 === 1 && y % 2 === 0);
    for (const [index, type] of types.entries()) {
      assert.equal(simulation.placeTower(0, ...cells[index], type).ok, true);
      if (wave > 1) {
        const tower = simulation.getState().towers.at(-1)!;
        for (let level = 1; level < 3; level++)
          assert.equal(simulation.upgradeTower(0, tower.id).ok, true);
      }
    }
    const build = simulation.getState().towers;
    assert.equal(simulation.startMatch().ok, true);
    assert.equal(simulation.startWave().ok, true);
    let ticks = 0;
    while (simulation.phase === 'wave' && ticks < 20000) {
      simulation.step();
      ticks++;
    }
    const state = simulation.getState();
    assert.equal(state.simulationError, null);
    assert.notEqual(state.phase, 'wave', 'Single-wave sample exceeded its time bound');
    samples.push({ mapId, wave, build, results: simulation.getBalanceReport()!.waves[0] });
  }
}
const report = {
  schemaVersion: 1,
  seed: 42,
  limitations:
    'Isolated single-wave checkpoints, not full runs. 1000 test gold; no cards, items or evolutions. Opening uses four level-1 Watchtowers; later waves use eight mixed level-3 towers on the workbench cell pattern. High test lives allow every leak to be counted. Competitive samples use one lane. No reinvestment or player-built maze.',
  towers: TOWER_DEFINITIONS,
  cards: Object.fromEntries(
    ['stout-ammunition', 'watchful-craft', 'heavy-stones', 'quick-hands'].map((id) => [
      id,
      {
        common: CARD_DEFINITIONS[id as keyof typeof CARD_DEFINITIONS].bonuses,
        epic: CARD_DEFINITIONS[`${id}-epic` as keyof typeof CARD_DEFINITIONS].bonuses,
      },
    ]),
  ),
  waveHealth: DEFAULT_WAVES.map((wave, index) => ({
    wave: index + 1,
    health: wave.health,
    bossHealth: wave.boss?.health ?? null,
  })),
  samples,
};
const json = JSON.stringify(report, null, 2) + '\n';
if (values.output) {
  await writeFile(values.output, json);
  console.log(`Saved ${samples.length} isolated wave samples to ${values.output}`);
} else console.log(json);
