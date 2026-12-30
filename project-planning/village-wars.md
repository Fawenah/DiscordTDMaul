# Village Wars

Status: implemented, 2026-12-28. Focused rules, networking and existing-mode checks pass; final browser verification is recorded in session-log.md. This is a separate third mode; Team and Last Lane Standing keep their existing waves.

## First playable scope

Village Wars reuses the validated Five Quiet Valleys lane geometry through the registered `village-wars` map. One through five seats are supported. Each starts with 40 gold, 12 lives and 10 gold of passive income, paid every 15 seconds after the host starts the match. There are no automatic waves or completion bonuses.

Players spend the same gold on defense or sending monsters. Each successful send adds permanent passive income immediately, with the increased amount paid at the next global income tick. The next target is the next surviving starting competitor in ascending seat order, wrapping to the first. Starting competitors are occupied or reserved seats; empty starting slots are inactive. Disconnecting or releasing a seat preserves its place and assets for takeover. Solo sends return to the same lane for testing and survival play.

When a monster reaches a goal in a match that started with at least two competitors, it transfers one life from that lane to its original living sender. Bosses also steal exactly one life. Stolen lives can exceed starting lives; the displayed maximum grows to include them. A send returning to its own sender has no net effect on lives. Eliminated senders receive no life and cannot revive, but their surviving creatures still cost defenders a life. A solo starting roster, even in a camp with extra empty seats, keeps the original one-life loss per escape. Disconnects do not change these rules.

The same monster appears at the next surviving lane's entrance. Its remaining health and original sender are preserved; temporary status/movement state resets. Accumulated defensive damage still matters across lanes.

At zero lives, all that seat's towers and ground effects are removed. Units still aimed at the eliminated lane move to the next surviving lane without charging extra leak damage. The ring skips eliminated seats. When at least two competitors started, the last survivor wins; a solo run continues until elimination. An eliminated sender's surviving units may remain, but it earns no further rewards. Ended matches clear combat and pending choices; rematch resets resources, sends, cooldowns and progression.

## Starting send catalogue

These are preliminary pressure/economy values, not a balance claim. Base health and speed receive the existing species traits.

| Send | Cost | Added income per period | Base health | Base speed |
| --- | --- | --- | --- | --- |
| Leafling | 5 | 1 | 22 | 4 |
| Gale runner | 10 | 2 | 45 | 4 |
| Pebbleback | 15 | 3 | 75 | 4 |
| Mossling | 20 | 4 | 105 | 4 |
| Emberling | 25 | 5 | 145 | 4 |
| Meadow Warden | 100 | 10 | 450 | 2.2 |
| Moss Elder | 175 | 18 | 900 | 2.1 |
| Ember Ancient | 250 | 25 | 1600 | 2 |

Bosses share a cooldown per sender: the first successful send starts 60 seconds, then 30, 15, 7.5, 3.75, 1.9 and finally a 1-second minimum. Rejected sends do not shorten future cooldowns. Monster upgrades clear the current cooldown and reset the next successful boss send to 60 seconds. Normal sends have a 100ms command interval. The server caps live units at 600 across the match; rejected sends spend nothing and add no income. Existing final-hit gold still belongs to the defender whose tower kills the unit. No client chooses its target, price, income or monster statistics.

## Monster upgrades

Each seat starts at monster level 1. Upgrade monsters applies to that seat's future sends only and costs four times its currently most expensive send; it does not add income. With the base catalogue the upgrade prices begin 1000, 1500 and 2252 gold. Costs are calculated from rounded current send prices, rather than a separate fixed upgrade curve.

For each additional monster level, base health doubles and send cost/income multiply by 1.5, rounding each economy value up from its original base. Existing earned income is preserved, rather than rescaled. Send speed grows by 1.05 per level up to 2x base. Existing armor, regeneration and slow resistance grow by 1.1 per level, capped at 75% armor, 10% maximum-health regeneration per second and 90% slow resistance; absent traits stay absent. Kill bounty, one-life leaks, freeze behavior and breach damage retain their rules. Already-sent creatures keep their level, stats and remaining health.

Purchasing resets boss send count and the current shared boss cooldown, and a new send level has its own three species-specific spoils opportunities. Old-level claims remain recorded to prevent duplicate rewards from delayed old sends. Gold, send prices, income and base health use the existing one-billion economy bound; an upgrade becomes unavailable if its four-times-current-price cost exceeds that purse bound. A defensive level ceiling of 40 also guards numeric growth. These are initial tuning values, not a proof of late-game balance.

## Sender rewards

Each monster type grants the original sender at most one three-card draft per monster level, after 20 of their sends of that type and level are actually killed. Progress is separate for each sender, monster type and level at send time, and saturates at 20. Mixing different types does not combine progress. More kills of a completed type still earn normal defender kill bounty, increase total sent-kill statistics and retain the sends' income effects, but cannot create another draft. Each boss species has its own ordinary 20-kill quota in addition to its first-death boss spoils. Leaks, transfers and units already killed do not add credit again. Only the first killed boss of each species at each send level also earns its original sender a boss item/evolution draft, wherever it was killed. This permits three boss spoils per monster level. The creature carries its level when sent through all relays, so delayed old-level kills finish only their old-level quota and cannot consume or advance a new-level reward. Historical completed quotas persist through monster upgrades, reconnect and seat takeover; rematch clears all progress. The send tray shows each current-level type's progress or Card earned. Existing built-tower eligibility, locked evolution branches, guaranteed eligible evolution, item storage and three shared rerolls remain.

Earned rewards wait in FIFO order while a choice is open. Each displayed offer gets 30 seconds of simulation time; a missed choice is random, and the next earned choice then opens. Rerolling keeps the deadline. Queue storage is bounded: at saturation, the oldest visible choice is automatically resolved before recording another reward, preserving earned rewards without unbounded memory. Existing per-wave income cards and equipped items apply on each 15-second income payment here, and the interface describes them as period bonuses.

All gameplay time, income, boss cooldowns and reward choices pause when no surviving seat has a connected controller. Reconnect and seat takeover inherit the same sender statistics, income, cooldown and choices. Other lanes' sounds are suppressed just as in Last Lane Standing.

## Implementation stages and exit checks

1. Shared protocol/catalogue/map: add the third mode, authoritative send action, sender attribution and replicated income/reward state. Preserve strict map isolation and update the transport field lists.
2. Simulation/networking: implement timed payouts, sends, ring relays, elimination cleanup, attributed rewards and strict controller validation/deduplication. Use deterministic focused tests for three-seat relays, depleted lanes, pause/resume, reward queues and reset.
3. Client: add creation mode, send buttons with price/income/traits/cooldown, target and income timer, sent-kill progress, queued-choice deadlines and own-lane lives. Keep spectating and camera behavior consistent.
4. Integration: production build, focused codec/server/rules checks, a short real-browser multi-seat scenario and an existing-mode checkpoint. Record exact outcomes in session-log.md. Localhost is not an external multiplayer playtest.

The current wave balance workbench excludes Village Wars until it has a send-based experiment interface. Test the mode through ordinary local camps and deterministic unit fixtures. Later work can add auto-send preferences, send unlocks or mode-specific balancing after this base loop has been tested; none is implied by the first slice.
