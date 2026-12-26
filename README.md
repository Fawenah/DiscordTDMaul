# Woodland Maul (working title)

A fresh cooperative maze tower defense game, built for browser multiplayer first and a Discord Activity later. Players occupy seats, build defenses in their zones, and shape enemy routes toward a shared village.

The abandoned prototype has been replaced with a fresh multiplayer foundation. Git history and the [reference minimap](project-planning/wc3_maulTD_minimap_example_9players.jpg) remain. **Rooms and building work; enemies and combat are the next milestone.**

Start with the [staged plan](project-planning/roadmap.md) and [decisions](project-planning/decisions.md). Workstream records:

- [Networking](project-planning/networking.md)
- [Game systems and maps](project-planning/game-systems.md)
- [Art and client](project-planning/art-and-client.md)
- [Session log](project-planning/session-log.md)

Implemented stack: TypeScript, Node.js, Colyseus, Vite, and Three.js. Create a solo or two-seat camp, invite friends, spectate, and build/sell towers in your seat's zone. Refresh restores your seat; releasing it lets another player inherit its towers and gold. An unexpected disconnect reserves control for 60 seconds before takeover becomes available.

## Run locally

Use Node 24–26 and npm. Node v24.18.0 and npm 11.16.0 were used for validation.

```powershell
npm ci
npm run dev
```

Open http://localhost:5173. Create a camp, then open its invitation in another tab or browser. New connections spectate until they take an available seat. Credentials are stored per tab, so refreshing resumes that tab's player. Duplicating a tab can copy its credential; if the original is still connected, use **Join as a new spectator**.

The dev command runs Vite on port 5173 and the game server on 2567. Ctrl+C stops both. Browser HTTP/WebSocket requests go through Vite's `/multiplayer` proxy during development.

For friends on the same local network, open the **Network** URL printed by Vite on the host computer before creating the camp, then share that invitation. A `localhost` invitation only works on the host computer. The OS may need to allow Node on the private network. LAN access is supported by configuration but has not been tested from another physical device. Public internet hosting is a later milestone; nothing has been published.

## Try the foundation

1. Create a camp. Its creator gets **Village glade**, the downstream seat. Solo enables only this seat.
2. Invite another player and have them take **High meadow** in a two-seat camp. A third player can watch.
3. Use **Build** and click a cell in your zone, or enter X/Y coordinates below the map. Towers cost 20 gold; each seat starts with 80.
4. Use **Sell** on one of your towers to recover 15 gold. There are no wave rewards yet; create a new camp to start over.
5. Refresh, release your seat, or leave the camp. Verify another player sees the same defenses and can inherit an available seat.

Full tower blockades are allowed. Enemy routing/breach attacks, waves, lives, victory/defeat, map editor, and Discord integration are not implemented yet.

## Build and checks

```powershell
npm run build
npm start
```

This typechecks the full workspace, builds the browser client, and then serves the built application and multiplayer endpoint together at http://localhost:2567. The server runs TypeScript through the pinned `tsx` runtime. `PORT` and `HOST` environment variables override the default 2567/0.0.0.0 binding.

```powershell
npm test
npm run format:check
```

Tests cover map validation, permissions, seat races, reservation expiry, reconnect/takeover, command replay protection, and real WebSocket integration.

Browser checks use Playwright. With Chrome already installed, PowerShell can run:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:browser
```

Alternatively install Playwright's browser once with `npx playwright install chromium`, then omit the channel variable. To check the built application, run `npm run build`, set `$env:TEST_BASE_URL = 'http://localhost:2567'`, and run the same browser checks. Test output/screenshots go to ignored `test-results/`.

## Current limits

Matches live in one server's memory and end on restart. Camps support up to two active seats and twelve simultaneous connections. Rooms with no connected seat controller expire after ten minutes, including spectator-only camps. Guest identity has no account recovery across devices. The build is for local foundation testing; remote deployment and Discord delivery follow the roadmap.

