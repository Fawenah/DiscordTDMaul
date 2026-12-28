import { test, expect, type Page } from '@playwright/test';
import { TOWER_DEFINITIONS } from '@woodland/contracts';
import { createGameServer } from '../../apps/server/src/server.ts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

interface AudioProbe {
  decoded: { duration: number; channels: number }[];
  starts: number;
  gains: GainNode[];
}
type AudioWindow = Window & { woodlandAudioProbe: AudioProbe };

async function place(page: Page, type: 'watchtower' | 'stone-lobber', x: number, y: number) {
  await page.locator(`[data-tower-type="${type}"]`).click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill(String(y));
  await page.locator('#cell-action').click();
  await closeDialogs(page);
}

test('woodland combat renders both launchers, respects reduced motion and retains sound settings', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({
    simulation: {
      seed: 42,
      startingGold: 200,
      waves: [{ count: 8, health: 300, speed: 0.9, spawnInterval: 0.3, reward: 20 }],
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const errors: string[] = [];
  const audioResponses: number[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/audio/'))
      audioResponses.push(response.status());
  });
  // Observe real WebAudio calls without replacing decoding, nodes or playback.
  await page.addInitScript(() => {
    const probe: AudioProbe = { decoded: [], starts: 0, gains: [] };
    (window as unknown as AudioWindow).woodlandAudioProbe = probe;
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = function (data, success?, failure?) {
      return decode.call(this, data, success, failure).then((buffer) => {
        probe.decoded.push({ duration: buffer.duration, channels: buffer.numberOfChannels });
        return buffer;
      });
    };
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const gain = createGain.call(this);
      probe.gains.push(gain);
      return gain;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?) {
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
      probe.starts++;
    };
  });
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`http://127.0.0.1:${address.port}`);
    expect(
      await page.evaluate(() => (window as unknown as AudioWindow).woodlandAudioProbe.decoded),
    ).toEqual([]);
    await page.getByLabel('Your name').fill('Woodland keeper');
    await page.locator('#capacity').selectOption('2');
    await page.locator('#create-room').click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as AudioWindow).woodlandAudioProbe.decoded.length),
      )
      .toBe(4);
    expect(audioResponses).toEqual([200, 200, 200, 200]);
    await openDialog(page, 'camp');
    await page.locator('#spectate').click();
    await page.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(page);
    await expect(page.locator('#your-role')).toContainText('High meadow');
    await place(page, 'watchtower', 4, 2);
    await place(page, 'stone-lobber', 6, 2);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as AudioWindow).woodlandAudioProbe.starts))
      .toBeGreaterThan(0);
    await expect(page.locator('#gold-value')).toHaveText(
      `${200 - TOWER_DEFINITIONS.watchtower.cost - TOWER_DEFINITIONS['stone-lobber'].cost} gold`,
    );

    await page.locator('#open-sound').click();
    const sound = page.locator('#sound-dialog');
    await expect(sound).toBeVisible();
    await expect(sound).toContainText(/soft woodland effects/i);
    await page.locator('#sound-muted').check();
    await page.locator('#sound-volume').fill('0.35');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('woodland:sound')!)))
      .toEqual({ muted: true, volume: 0.35 });
    expect(
      await page.evaluate(
        () => (window as unknown as AudioWindow).woodlandAudioProbe.gains[0].gain.value,
      ),
    ).toBe(0);
    await page.locator('#sound-muted').uncheck();
    expect(
      await page.evaluate(
        () => (window as unknown as AudioWindow).woodlandAudioProbe.gains[0].gain.value,
      ),
    ).toBeCloseTo(0.35);
    await closeDialogs(page);

    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    // Let several authoritative creatures enter the nearby towers' attack range.
    await expect
      .poll(async () => Number(await page.locator('#enemy-count').textContent()))
      .toBeGreaterThanOrEqual(6);
    await expect(page.locator('#board canvas')).toBeVisible();
    const beforeCombat = await page.evaluate(
      () => (window as unknown as AudioWindow).woodlandAudioProbe.starts,
    );
    await expect
      .poll(() => page.evaluate(() => (window as unknown as AudioWindow).woodlandAudioProbe.starts))
      .toBeGreaterThan(beforeCombat);
    await page.screenshot({ path: 'test-results/woodland-combat.png', fullPage: true });
    await page.locator('#open-sound').click();
    await page.locator('#sound-muted').check();
    await closeDialogs(page);
    const mutedStarts = await page.evaluate(
      () => (window as unknown as AudioWindow).woodlandAudioProbe.starts,
    );
    await expect(async () => {
      // Observe several authoritative updates with mute active.
      await page.waitForTimeout(350);
      expect(
        await page.evaluate(() => (window as unknown as AudioWindow).woodlandAudioProbe.starts),
      ).toBe(mutedStarts);
    }).toPass({ timeout: 1000 });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.locator('#your-role')).toContainText('High meadow');
    await page.locator('#open-sound').click();
    await expect(page.locator('#sound-muted')).toBeChecked();
    await expect(page.locator('#sound-volume')).toHaveValue('0.35');
    await closeDialogs(page);
    await expect(page.locator('#board canvas')).toBeVisible();
    await page.screenshot({ path: 'test-results/woodland-reduced-motion.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
