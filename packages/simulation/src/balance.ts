import type { TowerType } from '@woodland/contracts';

export interface TowerBalance {
  towerId: string;
  seatId: number;
  type: TowerType;
  damage: number;
  kills: number;
  killGold: number;
}
export interface SeatBalance {
  seatId: number;
  killGold: number;
  waveGold: number;
}
export interface BalanceWave {
  wave: number;
  ticks: number;
  completed: boolean;
  damage: number;
  kills: number;
  leaks: number;
  lifeDamage: number;
  killGold: number;
  waveGold: number;
  towers: TowerBalance[];
  seats: SeatBalance[];
}
export interface BalanceReport {
  schemaVersion: 1;
  waves: BalanceWave[];
  /** Present only when an exceptional build/sell workload exceeds the record bound. */
  truncated?: boolean;
}

/** Optional diagnostics only: never included in multiplayer snapshots. */
export class BalanceRecorder {
  private waves: BalanceWave[] = [];
  private identities = new Map<string, { seatId: number; type: TowerType; live: boolean }>();
  private current: BalanceWave | null = null;
  private towerIndex = new Map<string, TowerBalance>();
  private truncated = false;
  private readonly maxTowers = 4096;

  register(towerId: string, seatId: number, type: TowerType) {
    if (this.identities.size >= this.maxTowers) {
      this.truncated = true;
      return;
    }
    this.identities.set(towerId, { seatId, type, live: true });
    const existing = this.towerIndex.get(towerId);
    if (existing) existing.type = type;
    if (this.current && !this.current.completed) this.tower(towerId);
  }
  remove(towerId: string) {
    const identity = this.identities.get(towerId);
    if (identity) identity.live = false;
  }
  begin(wave: number, seats: number) {
    if (this.waves.length >= 20) {
      this.truncated = true;
      this.current = null;
      return;
    }
    this.towerIndex.clear();
    this.current = {
      wave,
      ticks: 0,
      completed: false,
      damage: 0,
      kills: 0,
      leaks: 0,
      lifeDamage: 0,
      killGold: 0,
      waveGold: 0,
      towers: [],
      seats: Array.from({ length: seats }, (_, seatId) => ({ seatId, killGold: 0, waveGold: 0 })),
    };
    this.waves.push(this.current);
    for (const [towerId, identity] of this.identities) if (identity.live) this.tower(towerId);
  }
  tick() {
    if (this.current) this.current.ticks++;
  }
  private tower(towerId: string) {
    if (!this.current) return null;
    const existing = this.towerIndex.get(towerId);
    if (existing) return existing;
    const identity = this.identities.get(towerId);
    if (!identity) return null;
    const record = {
      towerId,
      seatId: identity.seatId,
      type: identity.type,
      damage: 0,
      kills: 0,
      killGold: 0,
    };
    this.current.towers.push(record);
    this.towerIndex.set(towerId, record);
    return record;
  }
  damage(towerId: string, amount: number) {
    if (!this.current) return;
    this.current.damage += amount;
    const tower = this.tower(towerId);
    if (tower) tower.damage += amount;
  }
  kill(towerId: string, seatId: number, gold: number) {
    if (!this.current) return;
    this.current.kills++;
    this.current.killGold += gold;
    this.current.seats[seatId].killGold += gold;
    const tower = this.tower(towerId);
    if (tower) {
      tower.kills++;
      tower.killGold += gold;
    }
  }
  leak(lifeDamage: number) {
    if (!this.current) return;
    this.current.leaks++;
    this.current.lifeDamage += lifeDamage;
  }
  bonus(seatId: number, gold: number) {
    if (!this.current) return;
    this.current.waveGold += gold;
    this.current.seats[seatId].waveGold += gold;
  }
  complete() {
    if (this.current) this.current.completed = true;
  }
  report(): BalanceReport {
    return structuredClone({
      schemaVersion: 1,
      waves: this.waves,
      ...(this.truncated ? { truncated: true } : {}),
    });
  }
}
