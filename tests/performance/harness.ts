import { Board } from '../../apps/client/src/board.ts';
import type { Snapshot } from '@woodland/contracts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function run(snapshots: Snapshot[], warmupSeconds: number, seconds: number) {
  const board = new Board(
    document.querySelector<HTMLElement>('#board')!,
    () => {},
    () => {},
    { collectDiagnostics: true },
  );
  let index = 0;
  let received = 0;
  let minimum = Infinity;
  let maximum = 0;
  const update = () => {
    const snapshot = snapshots[Math.min(index++, snapshots.length - 1)];
    minimum = Math.min(minimum, snapshot.enemies.length);
    maximum = Math.max(maximum, snapshot.enemies.length);
    board.update(snapshot, null, 'inspect');
    received++;
  };
  update();
  if (!board.getDiagnostics().available)
    throw Error('A WebGL renderer is required for this benchmark');
  const canvas = document.querySelector('canvas')!;
  const gl = canvas.getContext('webgl2');
  const debug = gl?.getExtension('WEBGL_debug_renderer_info');
  const graphics = {
    vendor: debug ? gl?.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl?.getParameter(gl.VENDOR),
    renderer: debug
      ? gl?.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl?.getParameter(gl.RENDERER),
    userAgent: navigator.userAgent,
    devicePixelRatio,
    viewport: { width: innerWidth, height: innerHeight },
  };
  const timer = setInterval(update, 100);
  try {
    await wait(warmupSeconds * 1000);
    board.resetDiagnostics();
    const started = performance.now();
    const startReceived = received;
    await wait(seconds * 1000);
    return {
      ...board.getDiagnostics(),
      measurementSeconds: (performance.now() - started) / 1000,
      receivedSnapshots: received - startReceived,
      observedEnemies: { minimum, maximum },
      graphics,
    };
  } finally {
    clearInterval(timer);
    board.dispose();
  }
}

(window as unknown as { stressHarness: { run: typeof run } }).stressHarness = { run };
