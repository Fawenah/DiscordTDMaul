# Woodland combat sound sources

The user supplied four completed Sound WAV/continuation pairs. The originals remain unchanged one directory above this record, in `art-source/`. Their generated `music-*` filenames are retained for provenance; these are the four requested short effect takes, not a soundtrack.

Continuation `.dat` files stay with their matching original WAVs outside the public directory. They are private generation state, not runtime assets, and their contents are not needed by the game.

| Original WAV basename (matching `.dat` retained) | Runtime WAV in `apps/client/public/audio/` | Duration   | Gain adjustment | Leading / trailing trim |
| ------------------------------------------------ | ------------------------------------------ | ---------- | --------------- | ----------------------- |
| `music-0.7s-dca18017a1ca`                        | `watch-shot.wav`                           | 556.625 ms | -1.78 dB        | 26.833 / 116.542 ms     |
| `music-1s-080616cd8e45`                          | `stone-launch.wav`                         | 860.625 ms | -3.06 dB        | 21.458 / 117.917 ms     |
| `music-0.8s-8cf4dd92b22b`                        | `wood-place.wav`                           | 674.333 ms | -2.44 dB        | 28.062 / 97.604 ms      |
| `music-0.6s-baf823fd5d2e`                        | `soft-impact.wav`                          | 491.521 ms | +11.60 dB       | 3.312 / 105.167 ms      |

## Runtime preparation

Runtime copies preserve 48 kHz stereo PCM16. Preparation uses the existing samples only: trim silence outside the first/last frame exceeding -65 dBFS, retain 12 ms before and 50 ms after that interval, apply 3 ms entrance and 15 ms exit fades, and adjust peak level to -10 dBFS. No synthesis, music, looping or regeneration was added. The original source SHA-256 values were checked before/after export and matched.

All four final WAVs decode with Python's standard WAV reader, contain nonzero audio, have zero-valued first/last frames, peak at -10.00 dBFS and contain no clipped samples. RMS levels are respectively -35.90, -42.49, -33.39 and -32.85 dBFS. Total runtime size is 496,132 bytes. The engine adds cue-specific attenuation, a default 35% master volume, cooldowns and a maximum of eight simultaneous voices.

Review limitation: the available audio review helper reported that this model does not support audio input. The original and edited takes were therefore checked technically; no audible review is claimed. In-game listening should confirm the quiet stone launch's perceived balance, attack timing, character and decay before a wider playtest. Browser decoding and integration are verified separately by the overseer.

Focused engine/asset checks: `npx tsx --test tests/unit/game-audio.test.ts`.
