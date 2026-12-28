# Browser density checkpoints

This checkpoint measures the actual Three.js Board at 120, 300 and 600 simultaneous creatures, with a zero-creature reference for the fixed map/tower cost. It is isolated from ordinary camps and does not change the fifteen shipped waves.

## Run

```powershell
npm run stress:browser
# Optional: -- --seconds 10 --output test-results/my-browser-stress.json
# Short targeted repeat: -- --counts 600 --seconds 3
# Attempt the browser's native graphics path: -- --graphics native
```

Chrome is used by default. `PLAYWRIGHT_CHANNEL=chromium` selects an already installed Playwright Chromium instead. The script starts its own Vite harness on a loopback-only ephemeral port and closes it and the browser after the run. It does not publish an endpoint or add production debug controls. The default sample uses three seconds of warmup and five seconds of measurement per density.

`--counts` accepts a comma-separated subset of `0,120,300,600`. `--graphics native` omits the forced software flags; inspect the reported renderer to see which graphics path the browser actually selected. `npm run test:render` runs the focused geometry, lifecycle and fixture checks without launching a browser.

Each checkpoint uses one real, deterministic GameSimulation with 48 towers, all five ground species, six Fork entrances and ordinary simulation steps. Health is 100000 before species modifiers, and base movement is 0.1 cells/second to keep populations stable. Snapshots are recorded ahead of time, then played into the real Board at a requested 10 Hz. The replay advances once per delivered timer callback; overloaded runs receive fewer snapshots and advance less simulated time. Counts remain fixed, but recorded world positions and attack effects at the end of samples can differ. The report includes actual received counts; do not interpret this as identical real-time trajectories. The zero-creature reference removes creatures and combat events from the otherwise equivalent 120-creature recording.

The report includes animation-frame intervals, CPU time submitting renders and processing board updates, draw calls, triangle counts and renderer resources. Simulation-step and snapshot-generation times are measured separately in Node. Traffic is encoded JSON state-message payload per client; it excludes TCP/WebSocket framing, TLS and fanout. Use `npm run load:six` for actual loopback transport traffic.

## Interpretation

Software WebGL measurements support before/after comparison on this machine; they do not establish frame rate or supported populations on physical GPUs or mobile devices. Read the recorded graphics renderer and browser settings before comparing reports. CPU render submission time is not asynchronous GPU execution time. Actual snapshot counts and measurement duration expose missed update deadlines under load. This harness excludes the full application HUD, multiplayer transport and real network delay.

Board diagnostics are opt-in, bounded to 1024 recent timing samples, and disabled in ordinary gameplay. The configured-wave validation ceiling is 600 ordinary creatures plus an optional boss; browser clients cannot supply wave definitions. That ceiling is a resource bound, not a capacity promise. Default wave populations remain unchanged.

## Measured batching increment - 2026-12-27

Saved reports: [before](../deploy/browser-stress-before.json), [batching alone](../deploy/browser-stress-batched.json), [batching plus one render per animation frame](../deploy/browser-stress-after.json). Chrome 159 on Windows/Node 24.18.0, SwiftShader, 1440x900 at pixel ratio 1. Each case used three seconds of warmup and five seconds requested measurement.

| Creatures | Draw calls before / after | p95 frame interval before / after | Received snapshots before / after |
| --- | --- | --- | --- |
| 0 (map and towers) | 2632 / 212 | 60.1 / 58.5 ms | 50 / 50 |
| 120 | 3368 / 239 | 180.0 / 83.4 ms | 31 / 50 |
| 300 | 4444 / 250 | 210.1 / 104.3 ms | 23 / 50 |
| 600 | 6328 / 362 | 270.0 / 133.5 ms | 17 / 50 |

At 600 creatures, draw calls decreased 94.3%; p95 render-submission CPU time fell from 233.4 to 19.3 ms, and active geometry resources fell from 2737 to 382. Simulation p95 was approximately 1.2 ms and snapshot generation approximately 3.3 ms in the final run. Encoded JSON changes were 351.4 KiB/s per client; this is payload, not measured TCP egress. Rendering was the clearest initial bottleneck in this checkpoint, so no combat-indexing or stat-cache rewrite was made.

Static opaque terrain is merged by equivalent material with local transforms baked into vertices. Creature model parts share instanced geometry/material buckets across species; original model shapes, colors, boss scale and interpolation remain. Health bars and status icons keep their existing rendering path. Instance capacity grows geometrically and clears unused instances; shared model resources retain one owner. Snapshot, resize and pointer changes now request a draw, with at most one actual render per animation callback.

The batching-only trial reduced draw calls but worsened frame intervals (600-creature p95 885.8 ms): fast snapshot-driven submissions still competed with animation-driven submissions. Coalescing those requests corrected the regression. The intermediate report is retained so reduced draw calls are not mistaken for guaranteed frame-rate improvement. Other GPUs, weaker devices, many active effects and the full game HUD still need their own measurements.

A separate [native graphics sample](../deploy/browser-stress-native.json) selected this computer's NVIDIA GeForce RTX 4090 through ANGLE/D3D11. At 600 creatures it recorded 10.2 ms p95 frame interval, 3.1 ms p95 render-submission CPU time and all 30 requested updates over 3.003 seconds. This is a short post-change sample on a high-end GPU, not a native before/after comparison or a low-end/mobile capacity claim. Pixel ratio remained 1 and the full application HUD was excluded.

## Next measurements

After the first batching pass, measure on a physical GPU and a lower-powered device. Only introduce spatial combat indexing, cached aura/stat calculations, overlay batching or additional network compression when the corresponding measurements justify them. Keep pathfinding's existing shared goal-distance fields.


## Woodland models and cosmetic motion - 2026-12-28

The first presentation pass preserves terrain/creature batching, adds per-instance facing/stride/hit tint, and caps transient effects at 28 projectiles and 12 bursts. Richer tower construction initially raised the 600-creature checkpoint to 1000 draw calls. Merging each rigid tower assembly with vertex colors while preserving aim/action pivots reduced both tower models to three draw meshes each and the checkpoint to 376 calls. Geometry resources dropped from 930 to 306, with the same 473104 rendered triangles.

Reports: [unmerged slice](../deploy/browser-stress-presentation-unmerged.json) and [final slice](../deploy/browser-stress-presentation.json). Both used Chrome 159/Windows/Node 24.18.0, native ANGLE/D3D11 on RTX 4090, 1440x900, pixel ratio 1, three seconds warmup/three seconds measurement, 600 actual creatures and 48 towers. Unmerged to merged: p95 frame interval 8.4 to 4.3ms; p95 render CPU 6.0 to 3.9ms; 30/30 updates in both. Short samples are subject to scheduling/driver noise; reduced draw count is directly supported, portable frame-rate gains are not established. The final draw count is slightly above the preceding 362-call static-art sample, with richer creature parts and capped new effects. No full software matrix, physical weaker-device, mobile/full-HUD or maximum-active-effect/audio test was repeated. Four generated effect WAVs remain pending local download/review; no audio played in the benchmark.
