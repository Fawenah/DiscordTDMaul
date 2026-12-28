import * as THREE from 'three';

export const PROJECTILE_CAP = 28;
export const BURST_CAP = 12;
type BurstKind = 'hit' | 'kill' | 'build' | 'upgrade' | 'breach';

/** A cosmetic arc only; damage remains immediate and authoritative. */
export function projectilePosition(
  from: THREE.Vector3,
  to: THREE.Vector3,
  progress: number,
  arc: number,
  target = new THREE.Vector3(),
) {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  target.lerpVectors(from, to, t);
  target.y += 4 * arc * t * (1 - t);
  return target;
}

/** Fixed pools drop excess effects rather than queueing busy-wave backlogs. */
export class CombatEffects {
  readonly group = new THREE.Group();
  private shaft = new THREE.CylinderGeometry(0.018, 0.018, 0.38, 4);
  private tip = new THREE.ConeGeometry(0.045, 0.13, 4);
  private stone = new THREE.IcosahedronGeometry(0.13, 0);
  private ring = new THREE.TorusGeometry(1, 0.025, 4, 24);
  private speck = new THREE.OctahedronGeometry(0.055);
  private wood = new THREE.MeshBasicMaterial({ color: 0xad8454 });
  private arrowhead = new THREE.MeshBasicMaterial({ color: 0xe9d9a5 });
  private rock = new THREE.MeshStandardMaterial({ color: 0xa39b88, roughness: 1 });
  private projectiles: {
    group: THREE.Group;
    arrow: THREE.Group;
    stone: THREE.Mesh;
    from: THREE.Vector3;
    to: THREE.Vector3;
    start: number;
    duration: number;
    arc: number;
  }[] = [];
  private bursts: {
    group: THREE.Group;
    ring: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    start: number;
    radius: number;
  }[] = [];
  private point = new THREE.Vector3();
  private next = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(parent: THREE.Group | THREE.Scene) {
    this.group.name = 'pooled-combat-effects';
    parent.add(this.group);
    for (let i = 0; i < PROJECTILE_CAP; i++) {
      const group = new THREE.Group(),
        arrow = new THREE.Group();
      arrow.add(new THREE.Mesh(this.shaft, this.wood));
      const head = new THREE.Mesh(this.tip, this.arrowhead);
      head.position.y = 0.22;
      arrow.add(head);
      const stone = new THREE.Mesh(this.stone, this.rock);
      group.add(arrow, stone);
      group.visible = false;
      this.group.add(group);
      this.projectiles.push({
        group,
        arrow,
        stone,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        start: -Infinity,
        duration: 0,
        arc: 0,
      });
    }
    for (let i = 0; i < BURST_CAP; i++) {
      const group = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({
        color: 0xd8bf83,
        transparent: true,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.ring, material);
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);
      for (let n = 0; n < 4; n++) {
        const mote = new THREE.Mesh(this.speck, material);
        const angle = (n * Math.PI) / 2 + i;
        mote.position.set(Math.cos(angle) * 0.4, 0.12 + n * 0.04, Math.sin(angle) * 0.4);
        group.add(mote);
      }
      group.visible = false;
      this.group.add(group);
      this.bursts.push({ group, ring, material, start: -Infinity, radius: 1 });
    }
  }

  shot(type: 'watchtower' | 'stone-lobber', from: THREE.Vector3, to: THREE.Vector3, now: number) {
    const slot = this.projectiles.find((p) => !p.group.visible);
    if (!slot) return false;
    slot.from.copy(from);
    slot.to.copy(to);
    slot.start = now;
    slot.duration = type === 'stone-lobber' ? 360 : 180;
    slot.arc = type === 'stone-lobber' ? 1.15 : 0.12;
    slot.arrow.visible = type === 'watchtower';
    slot.stone.visible = type === 'stone-lobber';
    slot.group.position.copy(from);
    slot.group.visible = true;
    return true;
  }

  burst(position: THREE.Vector3, kind: BurstKind, now: number, radius = 0.55) {
    const slot = this.bursts.find((b) => !b.group.visible);
    if (!slot) return false;
    slot.start = now;
    slot.radius = radius;
    slot.group.position.copy(position);
    slot.group.visible = true;
    slot.material.color.setHex(
      { hit: 0xd8bc8a, kill: 0xa9ba81, build: 0xb9c99a, upgrade: 0xf0cd73, breach: 0xc98e69 }[kind],
    );
    return true;
  }

  update(now: number, reducedMotion: boolean) {
    if (reducedMotion) {
      this.reset();
      return false;
    }
    for (const p of this.projectiles) {
      if (!p.group.visible) continue;
      const t = (now - p.start) / p.duration;
      if (t >= 1) {
        p.group.visible = false;
        this.point.copy(p.to);
        this.point.y = 0.29;
        this.burst(this.point, 'hit', now, p.stone.visible ? 0.65 : 0.24);
        continue;
      }
      projectilePosition(p.from, p.to, t, p.arc, p.group.position);
      projectilePosition(p.from, p.to, t + 0.01, p.arc, this.next);
      this.direction.subVectors(this.next, p.group.position).normalize();
      if (this.direction.lengthSq()) p.group.quaternion.setFromUnitVectors(this.up, this.direction);
    }
    for (const b of this.bursts) {
      if (!b.group.visible) continue;
      const t = (now - b.start) / 360;
      b.group.visible = t < 1;
      b.group.scale.setScalar(b.radius * (0.25 + 0.75 * Math.min(t, 1)));
      b.material.opacity = Math.max(0, 0.65 * (1 - t));
    }
    return this.active;
  }
  get active() {
    return (
      this.projectiles.some((p) => p.group.visible) || this.bursts.some((b) => b.group.visible)
    );
  }
  reset() {
    for (const p of this.projectiles) p.group.visible = false;
    for (const b of this.bursts) b.group.visible = false;
  }
  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    for (const resource of [
      this.shaft,
      this.tip,
      this.stone,
      this.ring,
      this.speck,
      this.wood,
      this.arrowhead,
      this.rock,
    ])
      resource.dispose();
    for (const b of this.bursts) b.material.dispose();
  }
}
