# Competitive lane survival

Choose Competitive when creating a camp. Mode belongs to the selected map and remains fixed for the camp; team maps retain their shared village lives and selected-player wave scaling.

## Five Quiet Valleys

The example `five-lanes` map supports one through five selected seats on a 73×19 board. Each lane contains an exact 7×15 buildable rectangle (105 cells), with a spawn apron above and a goal apron below. Both markers align with the fourth, central column of their lane. Nine uninterrupted wall columns separate lanes. The closest cells in adjacent lanes are ten cells apart, beyond the maximum tower range of eight. Server-side lane restrictions also isolate direct attacks, splash, slows, freezes, burns and ground fire.

Competitive JSON adds `mode: "competitive"` and `lanes: [{ seatId, spawnId, goalId }]` to the existing version-1 map format. Every build zone has exactly one unique spawn/goal pair. Validation requires disconnected lanes, reachable own build tiles and goal, and a route that cannot bypass the own build zone. Existing team maps need no changes. The spreadsheet converter still produces team maps; competitive lane metadata currently needs to be added to JSON explicitly.

The fixed camera is nearly aligned with the grid (about 7° yaw) with an elevated view. All maps and the workbench share this view, including Reset view and automatic fitting.

## Seats, lives and ending a match

Starting the match freezes the competitor roster from occupied or reserved seats. Empty selected slots become inactive and cannot enter later in the run. Spectators can take over available existing competitor seats; reservation/reconnect and seat-owned assets retain the normal rules. Releasing or disconnecting does not erase the lane or adjust its waves. If no surviving competitor has a connected controller, the simulation pauses; eliminated controllers do not keep it running.

Each competitor starts with 12 lives. Escapes damage only their lane, and life cards increase only their own lives and maximum. At zero lives, the lane is eliminated: its remaining creatures, future spawns, active effects and pending reward are removed. Towers remain visible, but stop attacking; that seat cannot build, sell, upgrade, equip, choose rewards or receive completion income. Surviving lanes continue on synchronized waves.

With two or more starting competitors, the final survivor wins. Outcomes are resolved after the whole simulation tick, so simultaneous final eliminations have no winner rather than favoring iteration order. A solo run continues until elimination. The HUD shows own lives, each lane's status and elimination wave, and the winner. The seated host can start a rematch, clearing progression and returning seats to preparation.

## Waves and progression

Each live lane receives the same one-player base population and mixture at the same cadence, with one base-health boss per lane on boss waves. Competitive waves do not apply the team capacity multiplier. Kill income remains credited to the owning tower's seat; completion bonuses and normal cards/items/evolutions go to surviving seats.

The first fifteen waves use the current encounter definitions. Later waves repeat the final five-wave act and retain a boss every fifth wave. Each cycle grows health by `max(1.25, lastTemplateHealth / firstTailHealth * 1.4)`, ensuring the ordinary-monster health at a new cycle is at least 40% above the preceding cycle's final template until the cap is reached. With the 2026-12-28 values, wave 15 has 335 base ordinary health and wave 16 has 469; the cycle multiplier is approximately 2.535. Health is bounded at 1,000,000 before species modifiers. The snapshot uses `totalWaves: 0` for endless mode. This is initial survival tuning, not validated competitive balance.

The local workbench can load this map, controls all configured seats and displays the selected lane's lives. Its presets still use test budgets/fresh progression, and aggregate diagnostics stop accumulating after their existing 20-wave bound. Exports are diagnostic artifacts, not saves.

## Verified and remaining work

Focused checks cover map ownership/isolation/geometry, per-lane spawning and bosses, independent life cards, elimination and mutation denial, winners/ties, continued waves 16/20, takeover/pause, and state-stream reconstruction. Browser checks cover creation, building through actual clicks in the outer lanes, lives, inactive slots and winner feedback. Team card/item interactions remain verified with the adjusted camera.

Real multiplayer balance, a full competitive run, narrow-screen lane readability and evolved ability combinations remain playtest/regression work. No match has been hosted publicly or tested across physical devices.
