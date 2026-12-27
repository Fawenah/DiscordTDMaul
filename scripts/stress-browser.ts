import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { createStressFixture } from '../tests/performance/fixture.ts';
import type { run } from '../tests/performance/harness.ts';

const { values } = parseArgs({
  options: {
    seconds: { type: 'string', default: '5' },
    graphics: { type: 'string', default: 'software' },
    counts: { type: 'string', default: '0,120,300,600' },
    output: { type: 'string', default: 'test-results/browser-stress.json' },
  },
});
const seconds = Number(values.seconds);
if (!Number.isInteger(seconds) || seconds < 2 || seconds > 15)
  throw Error('--seconds must be an integer from 2 to 15');
const output = resolve(values.output!);
if (!output.endsWith('.json')) throw Error('--output must end in .json');
if (!['software', 'native'].includes(values.graphics!))
  throw Error('--graphics must be software or native');
const warmupSeconds = 3;
const counts = values.counts!.split(',').map(Number);
if (
  !counts.length ||
  new Set(counts).size !== counts.length ||
  counts.some((count) => ![0, 120, 300, 600].includes(count))
)
  throw Error('--counts must be a comma-separated subset of 0,120,300,600');
const workspace = resolve('.');
const server = await createServer({
  configFile: false,
  root: resolve('tests/performance'),
  server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } },
});
await server.listen();
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  const channel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';
  const args =
    values.graphics === 'software'
      ? [
          '--enable-webgl',
          '--use-gl=angle',
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
        ]
      : ['--enable-webgl'];
  browser = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel, args });
  const address = server.httpServer!.address();
  if (!address || typeof address === 'string') throw Error('Missing local harness address');
  const results = [];
  for (const count of counts) {
    console.log(`Measuring actual Board renderer: ${count} creatures`);
    const fixture = createStressFixture(count || 120, warmupSeconds + seconds + 2);
    const snapshots = count
      ? fixture.snapshots
      : fixture.snapshots.map((snapshot) => ({ ...snapshot, enemies: [], combatEvents: [] }));
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'no-preference',
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(`http://127.0.0.1:${address.port}`);
      await page.waitForFunction(() => 'stressHarness' in window);
      const rendering = await page.evaluate(
        async ({ snapshots, warmupSeconds, seconds }) => {
          const harness = (window as unknown as { stressHarness: { run: typeof run } })
            .stressHarness;
          return harness.run(snapshots, warmupSeconds, seconds);
        },
        { snapshots, warmupSeconds, seconds },
      );
      assert.deepEqual(errors, [], 'Browser emitted errors');
      assert.ok(rendering.available);
      assert.ok(
        rendering.sampleCount > 0 && rendering.frameIntervalMs.p95 > 0,
        'No measured animation frames',
      );
      assert.equal(rendering.observedEnemies.minimum, count);
      assert.equal(rendering.observedEnemies.maximum, count);
      assert.equal(rendering.enemies, count);
      results.push({
        creatures: count,
        rendering,
        ...(count ? { simulation: fixture.simulation, traffic: fixture.traffic } : {}),
      });
    } finally {
      await page.close();
    }
  }
  const report = {
    recordedAt: new Date().toISOString(),
    runtime: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      browser: browser.version(),
      channel,
      launchArguments: args,
    },
    scenario: {
      map: 'fork-in-the-road',
      towers: 48,
      species: 5,
      updateHz: 10,
      warmupSeconds,
      requestedMeasurementSeconds: seconds,
    },
    results,
    limitations: [
      'Local standalone actual Board renderer driven by deterministic recorded GameSimulation snapshots; no multiplayer transport or full application HUD.',
      values.graphics === 'software'
        ? 'Forced SwiftShader software WebGL for repeatability; frame rates do not predict physical GPU or device capacity.'
        : 'Native browser graphics selection; inspect reported renderer because hardware acceleration is not guaranteed.',
      'Rendering CPU measures WebGL submission, not asynchronous GPU execution. Frame intervals include scheduling and rendering.',
      'Simulation and snapshot timings are measured separately in Node without real-time pacing; browser updates request 10Hz but advance one recorded snapshot per delivered timer callback. Overloaded runs receive fewer updates and advance less simulated time; actual counts are recorded.',
      'Traffic is encoded JSON state-message payload per client, excluding TCP/WebSocket framing, TLS and fanout; not actual network bytes.',
      'Zero-creature reference removes enemies/events from the 120-creature fixture to measure the same map and 48 towers.',
      'High-health, speed-0.1 stress wave; configured test counts do not change default gameplay waves or promise supported capacity.',
    ],
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  console.log(`Saved ${output}`);
} finally {
  await browser?.close();
  await server.close();
}
