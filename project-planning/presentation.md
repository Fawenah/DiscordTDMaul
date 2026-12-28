# Woodland presentation slice

Status: first visual slice and four sound effects implemented. Audio decoding/levels are verified; audible review needs player feedback. Seat-focused camera and full-map overview implemented. Updated 2026-12-28.

## Direction

Original cozy woodland miniatures for the existing elevated grid view: rounded timber, mossy stone, broad leaf roofs, woven seat-colored cloth and a small amber lantern. Broad inspiration comes from the user's Ghibli and Zelda references, especially peaceful natural materials, gentle creatures and traces of handmade machinery. Shapes and sound briefs are original to this project. Keep seat ownership, paths, enemies and active statuses readable at normal map zoom.

The first slice covers Watchtower, Stone Lobber and Leafling. Other towers, eight evolution silhouettes, remaining creatures and environment dressing retain their previous models. Use feedback on this slice before expanding the art set. The established slight camera angle, rules and protocol stay unchanged.

## Implemented

- Watchtower's leafy timber lookout has an aiming bow and restrained recoil. Stone Lobber's timber sled and mossy footing carry an aiming frame and moving throwing arm. Each model merges rigid parts into three meshes with baked vertex colors, preserving independent motion pivots and lantern emission.
- Leaflings have seed-pod hoods, leaf ears and root feet. Deterministic gentle walking poses and brief per-instance hit tints preserve shared creature batches. Other species receive facing and hit feedback without the Leafling walk cycle.
- Pooled arrows and arcing stones are cosmetic representations of authoritative shot events. Damage still resolves on the server at the original time. Small expanding rings and four motes show impacts, defeats, construction, paid upgrades and breaches. No corpse or particle backlog.
- Effects are bounded to 28 projectiles and 12 bursts. Full pools drop excess effects. The visual clock freezes during pause and hidden time does not cause catch-up. Reduced motion suppresses recoil, settle, stride, tint flashes and transient effects while keeping status and health information.
- Sound menu saves mute and volume preferences in localStorage. GameAudio requires a gesture, limits voices to eight, drops repeated cues, suppresses old/reconnect events, stops voices on mute/blur/hidden/disconnect, and silences other competitive lanes. Team neighbors are quieter.

## Seat-focused view

Seated players automatically look at the center of their own zone, with all its build cells fitted to the viewport. Competitive lanes include spawn/goal approaches. Claiming/changing seats or refreshing restores that seat's view; elimination and match completion retain it for inspection. Spectators see the whole map. Show full map/Focus my zone toggles context without changing permissions. Scroll zoom and Reset view apply to the current framing; seat/map changes reset zoom. Fit includes building height and works across wide and narrow viewports. The local balance workbench uses its selected seat in the same renderer.

## Audio files: integrated

The user supplied all four original WAV/.dat pairs in art-source/. They remain untouched. Their exact mapping and technical review are in [audio source notes](../art-source/audio/README.md). Runtime copies under apps/client/public/audio are watch-shot.wav, stone-launch.wav, wood-place.wav and soft-impact.wav, totaling 496132 bytes. They retain source samples with conservative edge trimming, short fades and matched -10 dBFS peaks. Original continuation files stay outside public assets and are ignored by Git. No additional generation was needed.

Native browser checks verify all four runtime responses, real decoding after a trusted gesture, actual playback starts for placement/combat, master volume/mute and saved settings. PCM checks verify finite samples, durations and no clipping. The available model cannot hear audio, so these checks do not claim audible review. Please listen for perceived balance, especially the quiet catapult launch, and adjust only the runtime copies as needed.

## Next tasks

1. Listen to the integrated effects in play and tune perceived balance/character from feedback.
2. Review normal-zoom and close-up readability in play, including weaker hardware. Tune presentation strength and size from that feedback.
3. Extend the approved look to Dew Bell, Wind Chime and Wall, then distinct evolution and boss silhouettes.
4. Add restrained environmental framing after grid clarity is proven. Defer continuous ambience/music until the effect mix is useful and quiet enough.

Verification is recorded in session-log.md. The dense benchmark is an isolated renderer sample on this computer, not a supported player/device capacity claim.
