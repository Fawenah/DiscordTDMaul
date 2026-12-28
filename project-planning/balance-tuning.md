# Balance pass — 2026-12-28

Goal: lower direct damage growth and make post-boss acts require more reinvestment, while keeping the opening playable. These are starting values for another playtest, not a claim of final balance.

| Damage source | Before | Current |
| --- | --- | --- |
| Watchtower base hit | 8 | 7 |
| Stone lobber base hit | 12 | 10 |
| Quick hands, common | +5% attack speed | +4% |
| Stout ammunition, common | +8% damage | +6% |
| Watchful craft, common | +12% damage | +9% |
| Heavy stones, common | +10% damage | +8% |

Rarity weights and multipliers remain unchanged. Consequently epic Stout ammunition now gives +24% instead of +32%, Watchful craft +36% instead of +48%, Heavy stones +32% instead of +40%, and Quick hands +16% instead of +20%. Costs, gold income, paid-level benefits, support cards, items, evolution abilities, wave counts and spawn timing retain their previous values. The simulation's default Watchtower damage now comes from its shared definition so client and server defaults stay together; explicit checkpoint damage overrides still work.

## Opening correction after playtesting

Feedback found the first five waves too difficult, especially wave 4. Its Pebblebacks combine 1.35× health and 30% direct-hit protection: 44 base health required about 85 raw direct damage, versus 38 for a wave-3 Leafling. The correction sets wave health to 22/26/30/24/36 for waves 1–5, slows wave 4's spawn interval from 0.5 to 0.7 seconds, and reduces the first boss from 350 to 250 health. Counts, armor/species traits and tower/card values retain their rules. Waves 6 onward keep the harder curve.

A focused wave-4 checkpoint uses six level-1 Watchtowers, a Stone lobber, a Dew bell and two Walls (190 gold). The 194-gold budget comes from the starting 80 plus normal kills and completion bonuses for waves 1–3, with no cards, items or evolutions. On the competitive lane this build went from 12 leaks to zero; on Long Glade an adjusted layout went from 11 leaks to zero. This demonstrates an achievable clean defense with reinvestment, not that every layout clears. The exact layouts are in `packages/simulation/test/tuning.test.ts`.

## Current health curve

These are base values before species health profiles and team selected-player scaling. Competitive uses the same base encounter in each surviving lane.

| Wave | Before | Current | Boss before → current |
| --- | --- | --- | --- |
| 1 | 22 | 22 | |
| 2 | 30 | 26 | |
| 3 | 38 | 30 | |
| 4 | 42 | 24 | |
| 5 | 45 | 36 | 300 → 250 |
| 6 | 58 | 70 | |
| 7 | 65 | 82 | |
| 8 | 72 | 96 | |
| 9 | 80 | 112 | |
| 10 | 86 | 130 | 650 → 900 |
| 11 | 100 | 185 | |
| 12 | 112 | 215 | |
| 13 | 128 | 250 | |
| 14 | 145 | 290 | |
| 15 | 150 | 335 | 1200 → 2000 |

The first act has been eased while the later acts retain their stronger health curve: wave 6 is 70 base health, and the second post-boss transition remains 130→185 (about +42%). Competitive survival previously repeated the last act at only 1.25×, which dropped ordinary health after wave 15. Cycle growth now uses `max(1.25, finalHealth / firstTailHealth * 1.4)`. With these templates wave 16 starts at 469, 40% above wave 15. Later cycles apply that same multiplier, with the existing health bound. Template boss/species cadence stays intact.

## Repeatable measurements

```powershell
npm run balance:sample -- --output balance-sample.json
npm run workbench
```

The sampler runs twelve isolated seeded waves: 1/5/6/10/11/15 on Long Glade and one competitive lane. It uses real placement/upgrading/combat rules, seed 42, 1000 test gold, high test lives to count all leaks, four level-1 Watchtowers for the opening, and eight mixed level-3 towers for later waves. Positions follow the workbench's fixed cell pattern. It does not carry progression between samples, build a player-designed maze, equip items, choose cards or reinvest. There is a bounded step limit and no real-time wait.

Saved [before](balance-before-2026-12-28.json) and [after](balance-after-2026-12-28.json) reports include exact layouts, effective stats, template health and combat results. Both openings killed all six monsters with no leaks; completion took 7.0→7.4 simulated seconds on Long Glade and 3.3→4.0 seconds on the competitive lane. In wave 5, the same later-wave setup leaked 6→9 on Long Glade and 9→10 in the competitive lane. Wave 6 competitive leaks rose 14→15. Several later presets already leaked all or almost all creatures before the change, so those results cannot establish a useful balance threshold for advanced builds.

A separate focused opening check spends only the normal 80 gold on four Watchtowers in each mode and verifies six kills, zero leaks and the normal 32 gold earned. Focused survival checks cover the real wave-15/16 transition and stronger later bosses. Browser checks verify the updated level/card previews. Full-run difficulty, player-designed mazes, economy snowballing and evolved tower combinations need further playtesting; use the interactive workbench and an exported layout for the next tuning pass.

The saved before/after reports predate both the later widening of competitive lanes from six to seven columns and the opening-wave correction above. New sampler runs use the current map and values; compare tuning results on matching layouts.
