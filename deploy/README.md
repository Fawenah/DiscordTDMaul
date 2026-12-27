# Remote playtest preparation

This repository is prepared for one Node server serving the built browser game and WebSockets from the same origin. Nothing has been published. A real separate-network match remains the deployment acceptance check.

## Local production mode

```powershell
npm ci
npm run build
$env:NODE_ENV = 'production'
$env:HOST = '127.0.0.1'
$env:PORT = '2567'
$env:PUBLIC_ORIGIN = 'http://localhost:2567'
npm start
```

Open exactly `http://localhost:2567`. The configured browser origin must match the URL players use. For normal development, keep using `npm run dev`; remove these shell environment overrides in a new terminal or clear them before switching back.

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `2567` | Listening port; hosted services usually supply their own |
| `HOST` | `0.0.0.0` | Bind address; use loopback for local native testing |
| `NODE_ENV` | `development` | Production verifies that the built client exists |
| `PUBLIC_ORIGIN` | unset | Explicit browser origin for an HTTPS reverse proxy |

Copy `.env.example` to `.env` if useful. Compose reads it automatically. `npm start` uses the shell environment; it does not automatically load `.env`. An alternative is `node --env-file=.env --import tsx apps/server/src/index.ts`.

## Container commands

Both Docker and Podman can build/run this Dockerfile. A container engine is not installed in the current workspace, so the image itself has not yet been built or executed. The native production build and server checks provide partial validation only.

```powershell
docker build --tag woodland-maul:playtest .
docker run --rm --name woodland-playtest -p 127.0.0.1:2567:2567 -e PUBLIC_ORIGIN=http://localhost:2567 --read-only --tmpfs /tmp woodland-maul:playtest
```

Use the same commands with `podman` in place of `docker` for Podman. On Windows, install and start the chosen Linux container engine first. Podman's Windows setup requires a Linux VM, generally through WSL2; see the [official installation instructions](https://podman-desktop.io/docs/installation/windows-install).

Alternatively, `docker compose up --build` uses the supplied `compose.yaml`. Podman Compose requires a configured Compose provider. Compose binds the published port to loopback, runs the non-root image with a read-only filesystem and temporary `/tmp`, and allows a 20-second stop grace period. `PORT` in `.env` changes the **host** port; the container still listens on 2567. Update `PUBLIC_ORIGIN` to match any changed host URL.

The image uses Node 24, installs from the lockfile, builds the browser in a separate stage, removes development dependencies, and starts Node directly so it receives termination signals. The runtime keeps source-based workspace exports and `tsx`, which is already a production dependency. It contains registered JSON maps and built browser assets, without credentials or host `node_modules`. Its health check calls `/health`.

## Hosting contract

- Run **one instance/replica**. Guest sessions, rooms, presence and matches currently live in that process's memory. Multiple replicas, rolling deployments and regional load balancing need shared state/routing work first.
- Serve the application and multiplayer endpoint from one HTTPS origin. The browser selects WSS automatically for HTTPS. Static hosting alone cannot run the authoritative server.
- Set `HOST=0.0.0.0`, the platform's `PORT`, `NODE_ENV=production`, and `PUBLIC_ORIGIN=https://your-assigned-hostname`. Do not include an application path or wildcard.
- Configure the platform health endpoint as `/health`. It returns `ok`, protocol version and a random boot-instance identifier, with no-cache storage. During graceful shutdown it returns 503; existing players receive an explanation before their sockets close.
- Forward HTTP and WebSocket upgrades to the same process. `PUBLIC_ORIGIN` admits the public browser origin even when the upstream Host header is internal. Forwarded host/protocol headers alone never grant origin permission. Origin checks are browser admission checks, not player authentication; Node smoke clients can omit Origin.
- Keep 20 seconds of termination grace. The application allows ten seconds for shutdown. Deploy/restart **between play sessions**: restarting ends every camp, even on a host with persistent disks.
- Simulation runs fixed 50 ms steps with at most five catch-up steps after a scheduling hitch; further backlog is dropped. No-controller pause consumes scheduling time without advancing the match. Combat/intermission snapshots publish every other fixed step.
- Keep platform automatic replicas and service sleep off for scheduled sessions when possible. A sleeping/replaced process loses every camp. The UI can reconnect through temporary network interruptions, but cannot recover a lost in-memory match.
- The existing application bounds remain 32 rooms, 12 connections per room, map-defined active seats up to nine (six on the largest shipped map), 60-second control reservations and ten-minute no-controller room expiry.

For a Linux VM, `Caddyfile` is an optional reverse-proxy example. Set `GAME_DOMAIN` to a hostname whose DNS points to the host and use the matching HTTPS `PUBLIC_ORIGIN`. Caddy handles TLS and WebSocket upgrades; its compression applies to HTTP resources, not game-state delta encoding. The example expects the game published on `127.0.0.1:2567`. It has not been started here.

## Short local load measurement

```powershell
npm run load:six
# Optional: -- --seconds 20 --output test-results/my-load.json
```

This starts its own **loopback-only** ephemeral server. Six real SDK clients claim every Fork seat, build 48 towers and run a dense mixed 120-creature checkpoint. After three seconds of warmup it measures ten seconds, writes JSON, closes the clients and stops that server. It never targets a public service and does not change ordinary wave balance.

The report includes simulation-step duration percentiles, state frames/deliveries, logical JSON volume, actual loopback TCP outbound bytes, process CPU/RSS and event-loop delay. Historical `snapshots` counter names now count encoded state frames; additional full-state and patch delivery counters distinguish initial/resync traffic from changes. Diagnostics are opt-in and bounded; no public metrics endpoint exposes player information. CPU/RSS include the six load clients in the same process; TCP excludes TLS, browser rendering and internet delay. The hourly traffic extrapolation describes a sustained dense checkpoint, not a whole-match forecast.

See [the saved baseline](load-baseline.json), [the optimized measurement](load-optimized.json) and [the hosting proposal](hosting-options.md). The same six-client checkpoint fell from 2795.68 to 424.278 KiB/s aggregate TCP outbound (84.8% less), averaging 70.713 KiB/s per client. The optimized 10.014-second sample delivered 600 patches with no full-state resends during measurement, maintained 20.073 simulation steps/second and checked all six reconstructed states for equality. This is a local checkpoint comparison, not a whole-match bandwidth forecast. Repeat on the chosen host before claiming its capacity.

## Remaining release checks

1. Build/run the container using the installed engine; confirm `/health`, the page and a two-tab join. Stop it and verify the restart message.
2. Select a host and spending limit, then explicitly authorize publication. Create no accounts or paid resources until that decision.
3. Configure the exact public origin and run one instance. Check HTTPS, WSS, invalid-origin rejection and reconnect through the real proxy.
4. Have players on separate networks finish a match, disconnect/reconnect, release/take over a seat, and confirm map and reward readability. Local automated checks cannot establish this result.

Protocol 12 sends a full state after a socket requests sync, then sequenced changes at the existing update frequency. Unchanged maps, progression, tower attributes and monster attributes are omitted; entity changes carry additions, changed fields and removals. Each room encodes one shared update for its ready observers. The client reconstructs complete renderer snapshots and requests a fresh full state if a patch's base sequence is missing. Refresh, reconnect and mid-wave joins always start from a full state. The map is sent again on explicit resync; it is not fetched from a separate untrusted source. Catalogues already ship with the client bundle.

This reduces traffic without changing simulation frequency or rules. Measure actual host egress and more than one room before assuming a small bandwidth allowance supports many long sessions.
