import type { Snapshot } from '@woodland/contracts';

export type AudioCueName = 'watch-shot' | 'stone-launch' | 'wood-place' | 'soft-impact';
export interface AudioCue {
  name: AudioCueName;
  gain: number;
}
export type AudioSnapshot = Pick<
  Snapshot,
  'roomId' | 'matchId' | 'tick' | 'paused' | 'mode' | 'map' | 'towers' | 'combatEvents'
>;

/** Snapshot reconciliation and rate limiting remain usable without browser audio. */
export class AudioCuePlanner {
  private previous: AudioSnapshot | null = null;
  private lastUpdate = -Infinity;
  private lastEvent = -1;
  private lastCue = -Infinity;
  private cueTimes = new Map<AudioCueName, number>();

  resetBaseline(): void {
    this.previous = null;
  }

  update(state: AudioSnapshot, seatId: number | null, now: number, enabled = true): AudioCue[] {
    const old = this.previous;
    const baseline =
      !old ||
      old.roomId !== state.roomId ||
      old.matchId !== state.matchId ||
      state.tick < old.tick ||
      now - this.lastUpdate > 1000;
    this.previous = state;
    this.lastUpdate = now;
    const previousEvent = baseline ? Infinity : this.lastEvent;
    this.lastEvent = Math.max(
      baseline ? -1 : this.lastEvent,
      ...state.combatEvents.map((event) => event.id),
    );
    if (baseline || !enabled || state.paused) return [];

    const candidates: AudioCue[] = [];
    const ownershipGain = (owner: number | null): number => {
      if (seatId === null) return 0.3;
      if (owner === seatId) return 1;
      return state.mode === 'competitive' ? 0 : 0.25;
    };
    const ownerAt = (x: number, y: number): number | null => {
      const zone = state.map.buildZones.find((zone) =>
        zone.tiles.some((tile) => tile[0] === Math.round(x) && tile[1] === Math.round(y)),
      );
      if (zone) return zone.seatId;
      if (state.mode !== 'competitive') return null;
      // Isolated vertical lanes include spawn/goal approaches outside build cells.
      const lane = state.map.lanes?.reduce<{ seatId: number; distance: number } | null>(
        (best, lane) => {
          const spawn = state.map.spawns.find((spawn) => spawn.id === lane.spawnId);
          const distance = spawn ? Math.abs(x - spawn.tile[0]) : Infinity;
          return !best || distance < best.distance ? { seatId: lane.seatId, distance } : best;
        },
        null,
      );
      return lane?.seatId ?? null;
    };
    const previousTowers = new Map(old.towers.map((tower) => [tower.id, tower]));
    for (const tower of state.towers) {
      const before = previousTowers.get(tower.id);
      if (tower.seatId === seatId && (!before || tower.level > before.level)) {
        candidates.push({ name: 'wood-place', gain: before ? 0.5 : 0.7 });
      }
    }
    for (const event of state.combatEvents) {
      if (event.id <= previousEvent || state.tick - event.tick > 10) continue;
      const tower = state.towers.find((tower) => tower.x === event.x && tower.y === event.y);
      const gain = ownershipGain(tower?.seatId ?? ownerAt(event.x, event.y));
      if (!gain) continue;
      if (
        event.kind === 'shot' &&
        (tower?.type === 'watchtower' || tower?.type === 'stone-lobber')
      ) {
        candidates.push({
          name: tower.type === 'watchtower' ? 'watch-shot' : 'stone-launch',
          gain: gain * 0.6,
        });
      } else if (['splash', 'breach', 'kill', 'destroy'].includes(event.kind)) {
        candidates.push({ name: 'soft-impact', gain: gain * 0.4 });
      }
    }
    // Drop excess events rather than queuing an audible backlog.
    if (now - this.lastCue < 30) return [];
    const selected = candidates.find(
      (cue) =>
        now - (this.cueTimes.get(cue.name) ?? -Infinity) >= (cue.name === 'wood-place' ? 100 : 70),
    );
    if (!selected) return [];
    this.lastCue = now;
    this.cueTimes.set(selected.name, now);
    return [selected];
  }
}

const CUES: AudioCueName[] = ['watch-shot', 'stone-launch', 'wood-place', 'soft-impact'];

/** Original one-shot assets only. Audio is activated from a trusted gesture. */
export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<AudioCueName, AudioBuffer>();
  private voices = new Map<AudioBufferSourceNode, GainNode>();
  private planner = new AudioCuePlanner();
  private loading: Promise<void> | null = null;
  private muted: boolean;
  private volume: number;
  private disposed = false;
  private readonly onVisibility = () => {
    this.stopVoices();
    this.resetBaseline();
  };

  constructor(options: { muted?: boolean; volume?: number } = {}) {
    this.muted = options.muted ?? false;
    this.volume = this.clampVolume(options.volume ?? 0.35);
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', this.onVisibility);
    if (typeof window !== 'undefined') window.addEventListener('blur', this.onVisibility);
  }

  async unlock(): Promise<void> {
    if (this.disposed || typeof window === 'undefined' || !window.AudioContext) return;
    try {
      if (!this.context) {
        this.context = new window.AudioContext();
        this.master = this.context.createGain();
        this.master.connect(this.context.destination);
        this.applyVolume();
      }
      // Invoke resume synchronously within the caller's gesture, before fetching.
      const resumed = this.context.resume();
      if (!this.loading) {
        const context = this.context;
        this.loading = Promise.all(
          CUES.map(async (name) => {
            try {
              const response = await fetch(`/audio/${name}.wav`);
              if (!response.ok) return;
              const buffer = await context.decodeAudioData(await response.arrayBuffer());
              if (!this.disposed) this.buffers.set(name, buffer);
            } catch {
              /* Missing/unsupported assets fail quietly. */
            }
          }),
        ).then(() => undefined);
      }
      await resumed;
      await this.loading;
    } catch {
      /* Unsupported or denied audio must not block gameplay. */
    }
  }

  update(snapshot: Snapshot, seatId: number | null): void {
    if (this.disposed) return;
    const visible =
      typeof document === 'undefined' ||
      (document.visibilityState !== 'hidden' && document.hasFocus());
    const enabled = visible && !this.muted && this.volume > 0 && this.context?.state === 'running';
    for (const cue of this.planner.update(snapshot, seatId, performance.now(), enabled)) {
      const buffer = this.buffers.get(cue.name);
      if (!buffer || !this.context || !this.master || this.voices.size >= 8) continue;
      let source: AudioBufferSourceNode | null = null;
      let gain: GainNode | null = null;
      try {
        source = this.context.createBufferSource();
        gain = this.context.createGain();
        source.buffer = buffer;
        gain.gain.value = cue.gain;
        source.connect(gain);
        gain.connect(this.master);
        this.voices.set(source, gain);
        const voice = source;
        const voiceGain = gain;
        source.onended = () => {
          this.voices.delete(voice);
          voice.disconnect();
          voiceGain.disconnect();
        };
        source.start();
      } catch {
        if (source) this.voices.delete(source);
        source?.disconnect();
        gain?.disconnect();
        /* A closed/device-lost context is nonfatal. */
      }
    }
  }

  resetBaseline(): void {
    this.planner.resetBaseline();
    this.stopVoices();
  }
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolume();
    if (muted) this.stopVoices();
  }
  setVolume(volume: number): void {
    this.volume = this.clampVolume(volume);
    this.applyVolume();
  }
  private clampVolume(volume: number): number {
    return Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.35;
  }
  private applyVolume(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }
  private stopVoices(): void {
    for (const [voice, gain] of this.voices) {
      try {
        voice.stop();
      } catch {
        /* Already ended. */
      }
      voice.onended = null;
      voice.disconnect();
      gain.disconnect();
    }
    this.voices.clear();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopVoices();
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', this.onVisibility);
    if (typeof window !== 'undefined') window.removeEventListener('blur', this.onVisibility);
    this.master?.disconnect();
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.buffers.clear();
  }
}
