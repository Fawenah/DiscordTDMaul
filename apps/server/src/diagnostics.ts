// Opt-in local measurements: bounded samples and aggregate counters, never player data.
export function createDiagnostics(enabled: boolean) {
  const started = performance.now();
  const durations: number[] = [];
  let steps = 0;
  let max = 0;
  let roomsCreated = 0;
  let snapshotCount = 0;
  let jsonBytes = 0;
  let logicalDeliveryBytes = 0;
  let deliveries = 0;
  let fullStates = 0;
  let patches = 0;
  return {
    roomCreated() {
      if (enabled) roomsCreated++;
    },
    step(duration: number) {
      if (!enabled) return;
      steps++;
      max = Math.max(max, duration);
      durations[(steps - 1) % 2048] = duration;
    },
    snapshot(snapshot: unknown, recipients: number) {
      if (!enabled) return;
      const kind = (snapshot as { kind?: string }).kind;
      if (kind === 'full') fullStates += recipients;
      if (kind === 'patch') patches += recipients;
      const bytes = Buffer.byteLength(JSON.stringify(snapshot));
      snapshotCount++;
      jsonBytes += bytes;
      deliveries += recipients;
      logicalDeliveryBytes += bytes * recipients;
    },
    read(active: number) {
      const sorted = durations.toSorted((a, b) => a - b);
      const percentile = (fraction: number) =>
        sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
      return {
        enabled,
        elapsedMs: performance.now() - started,
        rooms: { active, created: roomsCreated },
        simulation: {
          steps,
          samples: durations.length,
          durationMs: { p50: percentile(0.5), p95: percentile(0.95), max },
        },
        // Historical counter names retained so old load reports remain comparable.
        snapshots: {
          count: snapshotCount,
          jsonBytes,
          logicalDeliveryBytes,
          deliveries,
          fullStateDeliveries: fullStates,
          patchDeliveries: patches,
        },
      };
    },
  };
}
