# Paid tower levels and balance workbench

## Paid levels

Inspect or click an existing own tower, then use its upgrade button. Each tower starts at level 1. Its paid level is independent of seat-wide cards and evolutions and stays with that tower through refresh, seat takeover, item equipment and evolution.

The next upgrade costs `ceil(buildPrice * 1.6^(currentLevel - 1))`. A Watchtower's first purchases cost 20, 32, 52 and 82 gold. Level 20 is the current ceiling. These are starting balance values for testing.

| Tower | Each paid level |
| --- | --- |
| Watchtower / Stone lobber | +20% of level-1 damage, applied after card/item/aura modifiers; damaging fire abilities receive the same level multiplier |
| Dew bell | +0.15 range and +1 percentage point slow; its Fire evolution's damage receives the level multiplier |
| Wind chime | +0.15 aura range and +1 percentage point attack-speed aura |
| Wall | No upgrades |

Damage power is `1 + 0.2 * (level - 1)`, so level 2 has 1.2x and level 3 has 1.4x damage. This is additive growth per paid level, not repeated 20% multiplication. Support range remains capped at 8, slow at 50%, and speed aura at 100%; a purchase with no effective benefit is rejected. Multiple auras/slows retain their strongest-only rules. Damage/income evolution auras keep their existing percentages.

Upgrades do not increase health, heal, repair or change path occupancy. They require ownership and sufficient gold, work during preparation/intermissions/combat, and stop after the run ends. Only the server determines prices, stats and payments; replaying a command cannot purchase twice. Selling refunds `floor(0.75 * (buildPrice + upgradeGoldSpent))` and returns an equipped item to storage. Destruction loses the tower, upgrades and item. Rebuilding starts at level 1. Build buttons and card comparison footers show level-1 values; inspection shows the actual instance and next-level changes.

Fire patches retain the paid power at creation and lingering burns retain their source power when applied, including after selling the source. Strongest overlapping copies retain the strongest source; paid levels do not introduce effect stacking. Existing effects are not retroactively strengthened by later purchases.

## Start the local workbench

```powershell
npm run workbench
```

Open the printed loopback address, normally `http://127.0.0.1:2569`. Use `npm run workbench -- --port 2570` if needed. No main client build, container, account or other players are required. The tool serves its own Vite page and authoritative simulation; it is separate from production camps and is never registered in their launch flow.

Load the opening, first-boss or late-run checkpoint; choose a shipped map, a supported active-seat count and a seed. Presets start paused, with 1000 test gold per seat before example defenses and fresh progression. They use the actual selected wave and following definitions, but do not reconstruct cards, money or items earned in previous waves. The displayed wave label includes the preset's offset; exports retain both the configuration and local simulation state.

Selected player count scales ordinary populations and mixed-species counts linearly. Each boss remains singular with health multiplied by that count. This uses the loaded configuration even when you control only one test seat. Ordinary health, spawn intervals, boss bounty and leak damage keep their base values; total ordinary kill income rises with the population.

Resume, pause, or use 1x/2x/4x simulation speed. Pausing discards elapsed wall time and retains the same combat/intermission tick. Ten-second intermissions refer to simulated time. Control any active test seat, build with tower buttons and grid clicks, inspect/upgrade/sell an individual tower, choose real reward offers, or equip stored items through a tower click.

The reward area also provides the normal three rerolls per seat per run, shared by ordinary and boss offers. Rerolls keep deadlines and boss evolution guarantees. Reset preset restores the fresh budget along with the rest of the test setup.

Reset preset discards your changes and recreates the loaded setup and seed. It does not preserve a custom build or replay earlier inputs. This allows repeatable comparisons from the same initial conditions while keeping the first workbench small.

## Read and export results

Wave summaries show combat duration, effective damage, kills, leaks, lives lost, kill gold and wave-completion gold. Per-tower rows retain damage/kills/income after sale or destruction. Actual damage accounts for armor and clamps overkill; lingering damage retains its original tower/seat attribution. Gold reflects the actual paid bounty and income bonuses, not an estimate from kill count. Combat duration excludes intermissions and paused time.

Support towers can contribute strongly while showing zero damage. This increment does not quantify prevented damage, extra maze distance, slow/freeze uptime or the benefit of an aura. Use those rows alongside the build and results, rather than ranking all towers by damage alone.

Export diagnostic JSON includes configuration/seed, the current layout and paid levels, progression, wave summaries and a bounded action log. It is a diagnostic artifact, not a durable save or a guaranteed replay format. Any truncated diagnostics are marked. Reports are opt-in and absent from ordinary multiplayer snapshots; normal camps do not accumulate workbench metrics.

## Focused checks

```powershell
npm run test:upgrades
npm run test:balance
```

Short browser cases are `tests/browser/tower-upgrades.spec.ts` and `tests/browser/balance-workbench.spec.ts`. Run only the relevant checkpoint when iterating. Full fifteen-wave balance and multiplayer fairness still need playtesting.


## Type-wide minimum levels - 2026-12-30

A small button below each upgradeable tower button raises that type's minimum by one level in all modes and displays its current total cost. There is no target-level selector. The purchase atomically sums the existing individual level costs for every owned tower below the target, leaves higher-level towers and current health unchanged, and sets the minimum level of future builds. Each future build pays base construction plus every level from 1 to that minimum; paid spending is included in sale refunds. Selecting a minimum with no matching towers costs zero now and defers the full cost to construction. Minimums belong to seats, survive takeover, and reset on rematch. Level 20 remains the ceiling; Walls remain unupgradeable. Build-button stats now reflect the minimum; card comparison footers remain at level 1. The local workbench action API accepts upgradeTowerType as well; its existing separate inspection UI stays available. Current base Watchtower cost is 10 gold, so buying levels 2 and 3 costs 10+16=26, and a new level-3 Watchtower costs 36 gold.


## Convert existing Walls - 2026-12-30

The Walls conversion button beside each type's minimum upgrade converts all currently built own Walls in place, using the destination's current minimum level and existing evolution. Net cost is the sum of full destination construction prices minus normal Wall refunds. A base Wall costs3 and refunds2, so four level1 Watchtower conversions cost32 gold; four level1 Lobber conversions cost92 gold. Converted towers record the full target paid levels for later refunds, while retaining original health and identity. Whole batches reject if unaffordable. New Wall construction stays at the ordinary3gold and level1, with no automatic future conversion. The workbench action API accepts convertWalls(towerType).
