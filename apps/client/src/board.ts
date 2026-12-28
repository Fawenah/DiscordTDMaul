import * as THREE from 'three';
import { buildStats } from './build-stats.ts';
import { enemyStatusEffects, type EnemyStatus } from './status-effects.ts';
import { makeStatusIconMaterial } from './status-icons.ts';
import { EnemyModels } from './enemy-visuals.ts';
import { batchTerrain } from './terrain-batches.ts';
import { EnemyBatches } from './enemy-batches.ts';
import { seatColor } from './seat-colors.ts';
import {
  TOWER_DEFINITIONS,
  ITEM_DEFINITIONS,
  type ItemId,
  type TowerType,
  type Snapshot,
  type Enemy,
} from '@woodland/contracts';

type Sample = { time: number; x: number; y: number };
interface EnemyVisual {
  species: Enemy['species'];
  boss: boolean;
  group: THREE.Group;
  bar: { group: THREE.Group; fill: THREE.Mesh };
  slowRing: THREE.Mesh;
  freezeMarker: THREE.Mesh;
  statusRow: THREE.Group;
  statusIcons: Record<EnemyStatus, THREE.Sprite>;
  samples: Sample[];
  lastTick: number;
}

export class Board {
  private statusMaterials = {
    slowed: makeStatusIconMaterial('slowed'),
    burning: makeStatusIconMaterial('burning'),
    frozen: makeStatusIconMaterial('frozen'),
  };
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  private renderer: THREE.WebGLRenderer | null = null;
  private terrain = new THREE.Group();
  private towers = new THREE.Group();
  private creatures = new THREE.Group();
  private enemyVisuals = new Map<string, EnemyVisual>();
  private towerBars = new Map<string, { group: THREE.Group; fill: THREE.Mesh }>();
  private auraMarkers = new Map<string, THREE.Mesh>();
  private splashes: { ring: THREE.Mesh; until: number }[] = [];
  private firePatches: THREE.Mesh[] = [];
  private fireGeometry = new THREE.CircleGeometry(1, 24);
  private fireMaterial = new THREE.MeshBasicMaterial({
    color: 0xe58a45,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  private freezeGeometry = new THREE.OctahedronGeometry(0.42);
  private freezeMaterial = new THREE.MeshBasicMaterial({
    color: 0x9fe5f4,
    wireframe: true,
    transparent: true,
    opacity: 0.9,
  });
  private enemyModels = new EnemyModels();
  private enemyBatchGroup = new THREE.Group();
  private enemyBatches = new EnemyBatches(this.enemyBatchGroup, this.enemyModels);
  private shots: { line: THREE.Line; until: number }[] = [];
  private animation = 0;
  private renderRequested = true;
  private disposed = false;
  private seenEvent = 0;
  private matchKey = '';
  private lastTick = 0;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private rangeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.008, 4, 80),
    new THREE.MeshBasicMaterial({
      color: 0x416c56,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  private auraRange = new THREE.Group();
  private auraCells: THREE.Mesh[] = [];
  private auraCellGeometry = new THREE.PlaneGeometry(0.9, 0.9);
  private auraCellMaterial = new THREE.MeshBasicMaterial({
    color: 0xe6b94e,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  private hover = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.05, 0.94),
    new THREE.MeshBasicMaterial({
      color: 0x54876a,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.22);
  private observer: ResizeObserver;
  private snapshot: Snapshot | null = null;
  private seatId: number | null = null;
  private mode: 'build' | 'sell' | 'equip' | 'inspect' = 'build';
  private selectedItem: ItemId | undefined;
  private selectedTower: TowerType = 'watchtower';
  private mapKey = '';
  private towerKey = '';
  private diagnosticFrames: number[] = [];
  private diagnosticRenders: number[] = [];
  private diagnosticUpdates: number[] = [];
  private diagnosticFrameCount = 0;
  private diagnosticRenderCount = 0;
  private diagnosticUpdateCount = 0;
  private diagnosticPreviousFrame: number | null = null;
  private zoom = 1;
  private hovered: [number, number] | null = null;

  constructor(
    private container: HTMLElement,
    private onCell: (x: number, y: number) => void,
    private onInspect: (x: number, y: number) => void = () => {},
    private options: { collectDiagnostics?: boolean } = {},
  ) {
    this.scene.background = new THREE.Color(0xece7d7);
    this.scene.add(new THREE.HemisphereLight(0xfff8df, 0x84917d, 2.4));
    const sun = new THREE.DirectionalLight(0xffedcc, 3);
    sun.position.set(-8, 18, 8);
    this.scene.add(sun);
    this.scene.add(
      this.terrain,
      this.towers,
      this.creatures,
      this.enemyBatchGroup,
      this.hover,
      this.rangeRing,
      this.auraRange,
    );
    this.auraRange.visible = false;
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    for (let i = 0; i < 32; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({ color: 0xe9b352, transparent: true, opacity: 0.9 }),
      );
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.shots.push({ line, until: 0 });
    }
    for (let i = 0; i < 8; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.035, 4, 32),
        new THREE.MeshBasicMaterial({
          color: 0xe7a15c,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.scene.add(ring);
      this.splashes.push({ ring, until: 0 });
    }
    this.hover.visible = false;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      this.renderer.domElement.setAttribute(
        'aria-label',
        'Isometric glade. Click a cell to build, sell or equip a selected item. Keyboard users can use the grid coordinate controls.',
      );
      this.renderer.domElement.setAttribute('role', 'img');
      container.append(this.renderer.domElement);
      container.addEventListener('pointermove', this.handleMove);
      container.addEventListener('pointerleave', this.handleLeave);
      container.addEventListener('click', this.handleClick);
      container.addEventListener('wheel', this.handleWheel, { passive: false });
    } catch {
      const notice = document.createElement('p');
      notice.className = 'notice';
      notice.textContent =
        'The 3D map needs WebGL. Enable hardware acceleration or try another browser. Room and grid-coordinate controls still work.';
      container.append(notice);
    }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resetView();
    this.animation = requestAnimationFrame(this.animate);
  }

  update(
    snapshot: Snapshot,
    seatId: number | null,
    mode: 'build' | 'sell' | 'equip' | 'inspect',
    selectedTower: TowerType = 'watchtower',
    selectedItem?: ItemId,
  ) {
    const updateStarted = this.options.collectDiagnostics ? performance.now() : 0;
    this.snapshot = snapshot;
    this.seatId = seatId;
    this.mode = mode;
    this.selectedTower = selectedTower;
    this.selectedItem = selectedItem;
    const mapKey = JSON.stringify(snapshot.map) + snapshot.activeSeatCount;
    if (mapKey !== this.mapKey) {
      this.mapKey = mapKey;
      this.buildTerrain();
      this.resetView();
    }
    const matchKey = `${snapshot.roomId}:${snapshot.matchId}`;
    if (matchKey !== this.matchKey) {
      this.matchKey = matchKey;
      for (const visual of this.enemyVisuals.values()) this.removeEnemy(visual);
      this.enemyVisuals.clear();
      this.towerKey = '__reset__';
      for (const splash of this.splashes) {
        splash.until = 0;
        splash.ring.visible = false;
      }
      this.seenEvent = snapshot.combatEvents.at(-1)?.id ?? 0;
      this.lastTick = snapshot.tick;
      for (const shot of this.shots) {
        shot.until = 0;
        shot.line.visible = false;
      }
    }
    const towerKey = snapshot.towers.map((t) => `${t.id}:${t.variant}:${t.item}`).join(',');
    if (towerKey !== this.towerKey) {
      this.towerKey = towerKey;
      this.clear(this.towers);
      this.towerBars.clear();
      this.auraMarkers.clear();
      for (const tower of snapshot.towers) {
        const group = new THREE.Group();
        this.box(group, 0.68, 0.22, 0.68, 0xe4ddc9, 0, 0.33, 0);
        const towerColor = seatColor(tower.seatId);
        if (tower.type === 'watchtower') {
          this.box(group, 0.46, 0.7, 0.46, 0x79614b, 0, 0.77, 0);
          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(0.5, 0.43, 4),
            this.material(towerColor),
          );
          roof.rotation.y = Math.PI / 4;
          roof.position.y = 1.33;
          group.add(roof);
          this.box(group, 0.13, 0.15, 0.13, 0xe9bd79, 0, 1.08, 0.26);
        } else if (tower.type === 'stone-lobber') {
          this.box(group, 0.66, 0.35, 0.58, towerColor, 0, 0.6, 0);
          this.box(group, 0.12, 0.68, 0.15, 0x79614b, -0.21, 1, 0);
          this.box(group, 0.12, 0.68, 0.15, 0x79614b, 0.21, 1, 0);
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.12, 0.8),
            this.material(0xb29b73),
          );
          arm.rotation.x = -0.35;
          arm.position.y = 1.14;
          group.add(arm);
          const stone = new THREE.Mesh(
            new THREE.SphereGeometry(0.19, 8, 6),
            this.material(0x899387),
          );
          stone.position.set(0, 1.36, 0.34);
          group.add(stone);
        } else if (tower.type === 'dew-bell') {
          this.box(group, 0.13, 1.12, 0.13, towerColor, -0.25, 0.97, 0);
          this.box(group, 0.13, 1.12, 0.13, towerColor, 0.25, 0.97, 0);
          this.box(group, 0.65, 0.12, 0.16, 0x79614b, 0, 1.5, 0);
          const bell = new THREE.Mesh(
            new THREE.ConeGeometry(0.27, 0.45, 10, 1, true),
            this.material(0x80b6c3),
          );
          bell.position.y = 1.18;
          group.add(bell);
          this.box(group, 0.07, 0.16, 0.07, 0xe9bd79, 0, 0.96, 0);
        } else if (tower.type === 'wall') {
          this.box(group, 0.88, 0.48, 0.65, 0x929284, 0, 0.65, 0);
          this.box(group, 0.16, 0.65, 0.75, towerColor, -0.3, 0.75, 0);
          this.box(group, 0.16, 0.65, 0.75, towerColor, 0.3, 0.75, 0);
        } else {
          this.box(group, 0.13, 1.25, 0.13, towerColor, 0, 1.03, 0);
          this.box(group, 0.75, 0.1, 0.14, 0x79614b, 0, 1.61, 0);
          for (let i = 0; i < 3; i++)
            this.box(
              group,
              0.09,
              0.42 + i * 0.12,
              0.09,
              0xe9c883,
              (i - 1) * 0.24,
              1.26 - i * 0.04,
              0,
            );
        }
        if (tower.variant) {
          this.box(group, 0.1, 0.55, 0.1, 0x795b35, -0.3, 1.65, 0);
          this.box(group, 0.29, 0.22, 0.05, 0xd9b858, -0.19, 1.82, 0);
        }
        if (tower.item) {
          const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), this.material(0x9fe5d6));
          charm.position.set(0.3, 0.85, 0.3);
          group.add(charm);
        }
        const aura = new THREE.Mesh(
          new THREE.TorusGeometry(0.4, 0.035, 4, 24),
          new THREE.MeshBasicMaterial({ color: 0xe8c369, transparent: true, opacity: 0.85 }),
        );
        aura.rotation.x = -Math.PI / 2;
        aura.position.y = 0.48;
        aura.visible = false;
        group.add(aura);
        this.auraMarkers.set(tower.id, aura);
        group.position.set(
          tower.x - snapshot.map.width / 2 + 0.5,
          0,
          tower.y - snapshot.map.height / 2 + 0.5,
        );
        this.towers.add(group);
        const bar = this.makeBar();
        bar.group.position.y = tower.type === 'wall' ? 1.15 : 1.8;
        group.add(bar.group);
        this.towerBars.set(tower.id, bar);
      }
    }
    for (const tower of snapshot.towers) {
      const aura = this.auraMarkers.get(tower.id);
      if (aura) aura.visible = tower.stats.auraSourceId !== null;
      const bar = this.towerBars.get(tower.id);
      if (bar) {
        bar.fill.scale.x = Math.max(0, tower.health / tower.stats.maxHealth);
        bar.group.visible = tower.health < tower.stats.maxHealth;
        bar.group.quaternion.copy(this.camera.quaternion);
      }
    }
    for (let i = 0; i < snapshot.groundEffects.length; i++) {
      const effect = snapshot.groundEffects[i];
      let patch = this.firePatches[i];
      if (!patch) {
        patch = new THREE.Mesh(this.fireGeometry, this.fireMaterial);
        patch.rotation.x = -Math.PI / 2;
        this.firePatches.push(patch);
        this.scene.add(patch);
      }
      patch.position.set(
        effect.x - snapshot.map.width / 2 + 0.5,
        0.255,
        effect.y - snapshot.map.height / 2 + 0.5,
      );
      patch.scale.setScalar(effect.radius);
      patch.visible = true;
    }
    for (let i = snapshot.groundEffects.length; i < this.firePatches.length; i++)
      this.firePatches[i].visible = false;
    const now = performance.now();
    const currentIds = new Set(snapshot.enemies.map((e) => e.id));
    for (const [id, visual] of this.enemyVisuals)
      if (!currentIds.has(id)) {
        this.removeEnemy(visual);
        this.enemyVisuals.delete(id);
      }
    for (const enemy of snapshot.enemies) {
      let visual = this.enemyVisuals.get(enemy.id);
      if (!visual) {
        visual = this.makeEnemy(enemy, now, snapshot.tick);
        this.enemyVisuals.set(enemy.id, visual);
      }
      if (snapshot.tick > visual.lastTick) {
        visual.samples.push({ time: now, x: enemy.x, y: enemy.y });
        if (visual.samples.length > 5) visual.samples.shift();
        visual.lastTick = snapshot.tick;
      }
      const statuses = enemyStatusEffects(enemy, snapshot);
      visual.slowRing.visible = statuses.includes('slowed');
      (visual.slowRing.material as THREE.MeshBasicMaterial).color.setHex(
        enemy.chillTicks > 0 ? 0xb9e8fb : 0x69c1d9,
      );
      visual.freezeMarker.visible = enemy.freezeTicks > 0;
      visual.statusRow.quaternion.copy(this.camera.quaternion);
      for (const [status, icon] of Object.entries(visual.statusIcons) as [
        EnemyStatus,
        THREE.Sprite,
      ][]) {
        const index = statuses.indexOf(status);
        icon.visible = index >= 0;
        icon.position.x = (index - (statuses.length - 1) / 2) * 0.46;
      }
      visual.bar.fill.scale.x = Math.max(0, enemy.health / enemy.maxHealth);
      visual.bar.group.visible =
        enemy.kind === 'boss' || enemy.health < enemy.maxHealth || enemy.state === 'attacking';
      visual.bar.group.quaternion.copy(this.camera.quaternion);
    }
    if (snapshot.tick - this.lastTick > 8)
      this.seenEvent = snapshot.combatEvents.at(-1)?.id ?? this.seenEvent;
    for (const event of snapshot.combatEvents) {
      if (event.id <= this.seenEvent) continue;
      this.seenEvent = event.id;
      if (event.kind === 'splash' && !this.reducedMotion.matches) {
        const effect = this.splashes.find((s) => s.until < now);
        if (effect) {
          effect.ring.position.set(
            event.toX - snapshot.map.width / 2 + 0.5,
            0.28,
            event.toY - snapshot.map.height / 2 + 0.5,
          );
          effect.ring.scale.setScalar(
            event.radius ?? TOWER_DEFINITIONS['stone-lobber'].splashRadius,
          );
          effect.until = now + 240;
          effect.ring.visible = true;
        }
      }
      if (this.reducedMotion.matches || (event.kind !== 'shot' && event.kind !== 'breach'))
        continue;
      const shot = this.shots.find((s) => s.until < now);
      if (!shot) continue;
      const positions = shot.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      positions.setXYZ(
        0,
        event.x - snapshot.map.width / 2 + 0.5,
        event.kind === 'shot' ? 1.1 : 0.6,
        event.y - snapshot.map.height / 2 + 0.5,
      );
      positions.setXYZ(
        1,
        event.toX - snapshot.map.width / 2 + 0.5,
        0.6,
        event.toY - snapshot.map.height / 2 + 0.5,
      );
      positions.needsUpdate = true;
      (shot.line.material as THREE.LineBasicMaterial).color.setHex(
        event.kind === 'shot' ? 0xe9b352 : 0xbd7656,
      );
      shot.until = now + 150;
      shot.line.visible = true;
    }
    this.lastTick = snapshot.tick;
    this.refreshHover();
    this.render();
    if (this.options.collectDiagnostics)
      this.diagnosticUpdates[this.diagnosticUpdateCount++ % 1024] =
        performance.now() - updateStarted;
  }

  resetView() {
    this.zoom = 1;
    // Keep grid rows nearly horizontal so wide lane maps remain easy to read.
    this.camera.position.set(3, 26, 26);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.resize();
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animation);
    this.observer.disconnect();
    this.container.removeEventListener('pointermove', this.handleMove);
    this.container.removeEventListener('pointerleave', this.handleLeave);
    this.container.removeEventListener('click', this.handleClick);
    this.container.removeEventListener('wheel', this.handleWheel);
    this.clear(this.terrain);
    this.clear(this.towers);
    this.hover.geometry.dispose();
    this.hover.material.dispose();
    for (const visual of this.enemyVisuals.values()) this.removeEnemy(visual);
    this.enemyVisuals.clear();
    this.enemyBatches.dispose();
    this.enemyModels.dispose();
    for (const material of Object.values(this.statusMaterials)) {
      material.map?.dispose();
      material.dispose();
    }
    this.rangeRing.geometry.dispose();
    this.rangeRing.material.dispose();
    this.auraCellGeometry.dispose();
    this.auraCellMaterial.dispose();
    this.fireGeometry.dispose();
    this.fireMaterial.dispose();
    this.freezeGeometry.dispose();
    this.freezeMaterial.dispose();
    for (const patch of this.firePatches) this.scene.remove(patch);
    this.firePatches = [];
    this.auraRange.clear();
    this.auraCells = [];
    for (const shot of this.shots) {
      shot.line.geometry.dispose();
      (shot.line.material as THREE.Material).dispose();
    }
    for (const splash of this.splashes) {
      splash.ring.geometry.dispose();
      (splash.ring.material as THREE.Material).dispose();
    }
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
  private material(color: THREE.ColorRepresentation) {
    return new THREE.MeshStandardMaterial({ color, roughness: 1 });
  }
  private makeBar() {
    const group = new THREE.Group();
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x624a3d, depthTest: false }),
    );
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.66, 0.055),
      new THREE.MeshBasicMaterial({ color: 0x8db16a, depthTest: false }),
    );
    fill.position.z = 0.01;
    group.add(back, fill);
    group.renderOrder = 10;
    return { group, fill };
  }
  private makeEnemy(enemy: Enemy, time: number, tick: number): EnemyVisual {
    const group = new THREE.Group();
    const slowRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.31, 0.035, 4, 20),
      new THREE.MeshBasicMaterial({ color: 0x69c1d9 }),
    );
    slowRing.rotation.x = -Math.PI / 2;
    slowRing.position.y = 0.26;
    slowRing.visible = false;
    group.add(slowRing);
    const freezeMarker = new THREE.Mesh(this.freezeGeometry, this.freezeMaterial);
    freezeMarker.position.y = 0.49;
    freezeMarker.visible = false;
    group.add(freezeMarker);
    const bar = this.makeBar();
    bar.group.position.y = 1;
    group.add(bar.group);
    if (enemy.kind === 'boss') {
      for (const child of group.children) {
        child.scale.multiplyScalar(1.7);
        child.position.multiplyScalar(1.7);
      }
      // Antlers and mushroom caps need room beneath the persistent boss bar.
      bar.group.position.y = 2.1;
    }
    const statusRow = new THREE.Group();
    statusRow.position.y = enemy.kind === 'boss' ? 2.45 : 1.3;
    const statusIcons = Object.fromEntries(
      Object.entries(this.statusMaterials).map(([status, material]) => {
        const icon = new THREE.Sprite(material);
        icon.scale.set(0.42, 0.42, 1);
        icon.visible = false;
        icon.renderOrder = 20;
        statusRow.add(icon);
        return [status, icon];
      }),
    ) as Record<EnemyStatus, THREE.Sprite>;
    group.add(statusRow);
    this.creatures.add(group);
    if (this.snapshot)
      group.position.set(
        enemy.x - this.snapshot.map.width / 2 + 0.5,
        0,
        enemy.y - this.snapshot.map.height / 2 + 0.5,
      );
    return {
      species: enemy.species,
      boss: enemy.kind === 'boss',
      group,
      bar,
      slowRing,
      freezeMarker,
      statusRow,
      statusIcons,
      samples: [{ time, x: enemy.x, y: enemy.y }],
      lastTick: tick,
    };
  }
  private removeEnemy(visual: EnemyVisual) {
    this.clear(visual.bar.group);
    visual.slowRing.geometry.dispose();
    (visual.slowRing.material as THREE.Material).dispose();
    this.creatures.remove(visual.group);
  }
  private animate = (now: number) => {
    if (this.disposed) return;
    if (this.snapshot && this.container.offsetParent !== null) {
      if (this.options.collectDiagnostics) {
        if (this.diagnosticPreviousFrame !== null)
          this.diagnosticFrames[this.diagnosticFrameCount++ % 1024] =
            now - this.diagnosticPreviousFrame;
        this.diagnosticPreviousFrame = now;
      }
      for (const visual of this.enemyVisuals.values()) {
        const samples = visual.samples,
          time = now - 100;
        while (samples.length > 2 && samples[1].time <= time) samples.shift();
        const a = samples[0],
          b = this.reducedMotion.matches ? samples[samples.length - 1] : (samples[1] ?? a);
        const diagonal = Math.abs(a.x - b.x) > 0.0001 && Math.abs(a.y - b.y) > 0.0001;
        const t = this.reducedMotion.matches
          ? 1
          : THREE.MathUtils.clamp((time - a.time) / (b.time - a.time || 1), 0, 1);
        const snap = diagonal || Math.hypot(a.x - b.x, a.y - b.y) > 1;
        const x = snap ? (t < 1 ? a.x : b.x) : THREE.MathUtils.lerp(a.x, b.x, t),
          y = snap ? (t < 1 ? a.y : b.y) : THREE.MathUtils.lerp(a.y, b.y, t);
        visual.group.position.set(
          x - this.snapshot.map.width / 2 + 0.5,
          0,
          y - this.snapshot.map.height / 2 + 0.5,
        );
      }
      const hadEffects =
        this.shots.some((shot) => shot.line.visible) || this.splashes.some((s) => s.ring.visible);
      for (const splash of this.splashes)
        splash.ring.visible = splash.until > now && !this.reducedMotion.matches;
      for (const shot of this.shots)
        shot.line.visible = shot.until > now && !this.reducedMotion.matches;
      if (
        this.renderRequested ||
        this.enemyVisuals.size ||
        hadEffects ||
        this.shots.some((shot) => shot.line.visible)
      )
        this.draw();
    }
    this.animation = requestAnimationFrame(this.animate);
  };
  private box(
    group: THREE.Group,
    w: number,
    h: number,
    d: number,
    color: THREE.ColorRepresentation,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.material(color));
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
  private clear(group: THREE.Group) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      }
    });
    group.clear();
  }

  private buildTerrain() {
    if (!this.snapshot) return;
    this.clear(this.terrain);
    const map = this.snapshot.map;
    const activeZones = new Map<string, number>();
    for (const zone of map.buildZones)
      if (zone.seatId < this.snapshot.activeSeatCount)
        for (const [x, y] of zone.tiles) activeZones.set(`${x},${y}`, zone.seatId);
    this.box(this.terrain, map.width + 0.6, 0.55, map.height + 0.6, 0x9a8b70, 0, -0.25, 0);
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) {
        const px = x - map.width / 2 + 0.5,
          pz = y - map.height / 2 + 0.5,
          wall = map.terrainRows[y][x] === '#';
        const seatId = activeZones.get(`${x},${y}`);
        const color = seatId !== undefined ? seatColor(seatId) : 0x8c9391;
        this.box(this.terrain, 0.96, 0.16, 0.96, color, px, 0.11, pz);
        if (wall) {
          this.box(this.terrain, 0.94, 0.55, 0.94, 0x616d70, px, 0.44, pz);
          this.box(this.terrain, 0.86, 0.08, 0.86, 0x9ca5a1, px, 0.75, pz);
        } else if (seatId === undefined) {
          // A different surface pattern makes no-build paths readable without color alone.
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(0.65, 0.012, 0.035),
            this.material(0x515c60),
          );
          stripe.rotation.y = Math.PI / 4;
          stripe.position.set(px, 0.196, pz);
          this.terrain.add(stripe);
        } else {
          const borderColor =
            seatId === 0
              ? new THREE.Color(0x2d5947)
              : seatId === 1
                ? new THREE.Color(0x783c28)
                : new THREE.Color(seatColor(seatId)).multiplyScalar(0.55);
          for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            if (activeZones.get(`${x + dx},${y + dy}`) === seatId) continue;
            this.box(
              this.terrain,
              dx ? 0.07 : 0.96,
              0.025,
              dy ? 0.07 : 0.96,
              borderColor,
              px + dx * 0.44,
              0.202,
              pz + dy * 0.44,
            );
          }
        }
      }
    for (const spawn of map.spawns) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.3, 0.07, 8, 24),
        this.material(0xe9bd79),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(
        spawn.tile[0] - map.width / 2 + 0.5,
        0.24,
        spawn.tile[1] - map.height / 2 + 0.5,
      );
      this.terrain.add(ring);
    }
    for (const goal of map.goals) {
      const x = goal.tile[0] - map.width / 2 + 0.5,
        z = goal.tile[1] - map.height / 2 + 0.5;
      this.box(this.terrain, 0.65, 0.55, 0.65, 0xe4ddc9, x, 0.45, z);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.45, 4), this.material(0x567b68));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(x, 0.95, z);
      this.terrain.add(roof);
    }
    batchTerrain(this.terrain);
  }

  private resize() {
    const w = Math.max(this.container.clientWidth, 1),
      h = Math.max(this.container.clientHeight, 1),
      aspect = w / h;
    this.renderer?.setSize(w, h);
    const map = this.snapshot?.map;
    let extentX = 8,
      extentY = 8;
    if (map) {
      extentX = extentY = 0;
      for (const x of [-map.width / 2 - 1, map.width / 2 + 1])
        for (const z of [-map.height / 2 - 1, map.height / 2 + 1]) {
          const point = new THREE.Vector3(x, 0, z).applyMatrix4(this.camera.matrixWorldInverse);
          extentX = Math.max(extentX, Math.abs(point.x));
          extentY = Math.max(extentY, Math.abs(point.y));
        }
    }
    const half = Math.max(extentY + 1, extentX / aspect + 1) / this.zoom;
    this.camera.left = -half * aspect;
    this.camera.right = half * aspect;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.updateProjectionMatrix();
    this.render();
  }
  private cellAt(event: MouseEvent | PointerEvent): [number, number] | null {
    if (!this.renderer || !this.snapshot) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.camera,
    );
    const hit = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!hit) return null;
    const { width, height } = this.snapshot.map,
      x = Math.floor(hit.x + width / 2),
      y = Math.floor(hit.z + height / 2);
    return x >= 0 && y >= 0 && x < width && y < height ? [x, y] : null;
  }
  private legal(x: number, y: number) {
    if (this.mode === 'inspect') return true;
    if (!this.snapshot || this.seatId === null) return false;
    const tower = this.snapshot.towers.find((t) => t.x === x && t.y === y);
    if (this.mode === 'equip') {
      const scope = this.selectedItem && ITEM_DEFINITIONS[this.selectedItem].scope;
      return (
        !!tower &&
        tower.type !== 'wall' &&
        tower.seatId === this.seatId &&
        !tower.item &&
        (scope === 'all' || (scope === 'attack' && TOWER_DEFINITIONS[tower.type].role === 'attack'))
      );
    }
    if (this.mode === 'sell') return tower?.seatId === this.seatId;
    if (
      tower ||
      this.snapshot.seats.find((s) => s.id === this.seatId)!.gold <
        TOWER_DEFINITIONS[this.selectedTower].cost
    )
      return false;
    if (
      this.snapshot.enemies.some(
        (e) => (e.fromX === x && e.fromY === y) || (e.toX === x && e.toY === y),
      )
    )
      return false;
    return this.snapshot.map.buildZones.some(
      (z) => z.seatId === this.seatId && z.tiles.some(([a, b]) => a === x && b === y),
    );
  }
  private refreshHover() {
    this.rangeRing.visible = false;
    this.auraRange.visible = false;
    this.hover.visible = Boolean(this.hovered && this.snapshot);
    if (!this.hovered || !this.snapshot) return;
    const [x, y] = this.hovered;
    this.hover.position.set(
      x - this.snapshot.map.width / 2 + 0.5,
      0.23,
      y - this.snapshot.map.height / 2 + 0.5,
    );
    const legal = this.legal(x, y);
    this.hover.material.color.setHex(
      legal ? (this.mode === 'sell' ? 0xe3af64 : 0x54876a) : 0xbb7065,
    );
    this.container.style.cursor = legal ? 'pointer' : 'default';
    const tower = this.snapshot.towers.find((t) => t.x === x && t.y === y);
    if (tower || (this.mode === 'build' && this.seatId !== null)) {
      const type = tower?.type ?? this.selectedTower;
      const range = tower?.stats.range ?? this.placementRange(type);
      if (TOWER_DEFINITIONS[type].role === 'aura') {
        this.showAuraCells(x, y, range, tower?.seatId ?? this.seatId!);
      } else if (range > 0) {
        this.rangeRing.scale.setScalar(range);
        this.rangeRing.visible = true;
        this.rangeRing.position.set(
          x - this.snapshot.map.width / 2 + 0.5,
          0.25,
          y - this.snapshot.map.height / 2 + 0.5,
        );
      }
    }
    this.container.title = tower
      ? `${TOWER_DEFINITIONS[tower.type].name} · ${tower.health} / ${tower.stats.maxHealth} health · range ${tower.stats.range}`
      : `Cell ${x}, ${y}${legal ? '' : ' — unavailable'}`;
  }
  private placementRange(type: TowerType) {
    return buildStats(
      type,
      this.snapshot?.progression.find((p) => p.seatId === this.seatId),
    ).range;
  }

  private showAuraCells(x: number, y: number, range: number, seatId: number) {
    const snapshot = this.snapshot!;
    let count = 0;
    for (const [cx, cy] of snapshot.map.buildZones.find((zone) => zone.seatId === seatId)?.tiles ??
      []) {
      if ((cx === x && cy === y) || Math.hypot(cx - x, cy - y) > range) continue;
      const occupant = snapshot.towers.find((tower) => tower.x === cx && tower.y === cy);
      if (occupant && TOWER_DEFINITIONS[occupant.type].role !== 'attack') continue;
      let cell = this.auraCells[count];
      if (!cell) {
        cell = new THREE.Mesh(this.auraCellGeometry, this.auraCellMaterial);
        cell.rotation.x = -Math.PI / 2;
        this.auraCells.push(cell);
        this.auraRange.add(cell);
      }
      cell.position.set(
        cx - snapshot.map.width / 2 + 0.5,
        0.225,
        cy - snapshot.map.height / 2 + 0.5,
      );
      cell.visible = true;
      count++;
    }
    for (let i = count; i < this.auraCells.length; i++) this.auraCells[i].visible = false;
    this.auraRange.visible = true;
  }
  private handleMove = (event: PointerEvent) => {
    this.hovered = this.cellAt(event);
    if (this.hovered) this.onInspect(...this.hovered);
    this.refreshHover();
    this.render();
  };
  private handleLeave = () => {
    this.hovered = null;
    this.hover.visible = false;
    this.rangeRing.visible = false;
    this.auraRange.visible = false;
    this.render();
  };
  private handleClick = (event: MouseEvent) => {
    const cell = this.cellAt(event);
    if (cell) this.onCell(...cell);
  };
  private handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(-event.deltaY * 0.001), 0.65, 2.2);
    this.resize();
  };
  private render() {
    // Snapshot input, pointer events and resize only request work. The animation
    // callback submits at most one frame, avoiding redundant queued GPU renders.
    this.renderRequested = true;
  }

  private draw() {
    this.renderRequested = false;
    const started = this.options.collectDiagnostics ? performance.now() : 0;
    this.enemyBatches.begin();
    for (const visual of this.enemyVisuals.values())
      this.enemyBatches.add(visual.species, visual.group.position, visual.boss);
    this.enemyBatches.end();
    this.renderer?.render(this.scene, this.camera);
    if (this.options.collectDiagnostics && this.renderer)
      this.diagnosticRenders[this.diagnosticRenderCount++ % 1024] = performance.now() - started;
  }

  resetDiagnostics() {
    this.diagnosticFrames = [];
    this.diagnosticRenders = [];
    this.diagnosticUpdates = [];
    this.diagnosticFrameCount = 0;
    this.diagnosticRenderCount = 0;
    this.diagnosticUpdateCount = 0;
    this.diagnosticPreviousFrame = null;
  }

  getDiagnostics() {
    const summary = (values: number[]) => {
      const sorted = values.toSorted((a, b) => a - b);
      const percentile = (fraction: number) =>
        sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
      return { p50: percentile(0.5), p95: percentile(0.95), max: sorted.at(-1) ?? 0 };
    };
    return {
      available: !!this.renderer,
      sampleCount: this.diagnosticFrameCount,
      frameIntervalMs: summary(this.diagnosticFrames),
      // CPU submission time, not asynchronous GPU execution time.
      renderCpuMs: summary(this.diagnosticRenders),
      updateCpuMs: summary(this.diagnosticUpdates),
      drawCalls: this.renderer?.info.render.calls ?? 0,
      triangles: this.renderer?.info.render.triangles ?? 0,
      geometries: this.renderer?.info.memory.geometries ?? 0,
      textures: this.renderer?.info.memory.textures ?? 0,
      enemies: this.enemyVisuals.size,
    };
  }
}
