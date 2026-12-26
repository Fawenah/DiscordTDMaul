# Woodland Maul (working title)

A fresh cooperative maze tower defense game, built for browser multiplayer first and a Discord Activity later. Players occupy seats, build defenses in their zones, and shape enemy routes toward a shared village.

The abandoned prototype has been removed. Git history and the [reference minimap](project-planning/wc3_maulTD_minimap_example_9players.jpg) remain. **This is a planning baseline; there is no runnable replacement yet.**

Start with the [staged plan](project-planning/roadmap.md) and [decisions](project-planning/decisions.md). Workstream records:

- [Networking](project-planning/networking.md)
- [Game systems and maps](project-planning/game-systems.md)
- [Art and client](project-planning/art-and-client.md)
- [Session log](project-planning/session-log.md)

Proposed stack: TypeScript, Node.js, Colyseus, Vite, and Three.js. The first implementation milestone is a runnable two-seat room with join links, spectators, reconnection, and takeover. Gameplay follows with one tower, one walking enemy, three waves, shared lives, and enemies attacking towers that block their route.

Node v24.18.0, npm 11.16.0, and Git are already installed. No extra programs are needed for planning. Startup commands will be added with the implementation.

