import * as THREE from 'three';
import { TOWER_COST, type Snapshot } from '@woodland/contracts';

const COLORS = [0x739c89, 0xc89268];
export class Board {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  private renderer: THREE.WebGLRenderer | null = null;
  private terrain = new THREE.Group();
  private towers = new THREE.Group();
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
  private mode: 'build' | 'sell' = 'build';
  private mapKey = '';
  private towerKey = '';
  private zoom = 1;
  private hovered: [number, number] | null = null;

  constructor(
    private container: HTMLElement,
    private onCell: (x: number, y: number) => void,
  ) {
    this.scene.background = new THREE.Color(0xece7d7);
    this.scene.add(new THREE.HemisphereLight(0xfff8df, 0x84917d, 2.4));
    const sun = new THREE.DirectionalLight(0xffedcc, 3);
    sun.position.set(-8, 18, 8);
    this.scene.add(sun);
    this.scene.add(this.terrain, this.towers, this.hover);
    this.hover.visible = false;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      this.renderer.domElement.setAttribute(
        'aria-label',
        'Isometric glade. Click a cell to build or sell. Keyboard users can use the grid coordinate controls.',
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
  }

  update(snapshot: Snapshot, seatId: number | null, mode: 'build' | 'sell') {
    this.snapshot = snapshot;
    this.seatId = seatId;
    this.mode = mode;
    const mapKey = JSON.stringify(snapshot.map) + snapshot.activeSeatCount;
    if (mapKey !== this.mapKey) {
      this.mapKey = mapKey;
      this.buildTerrain();
      this.resetView();
    }
    const towerKey = JSON.stringify(snapshot.towers);
    if (towerKey !== this.towerKey) {
      this.towerKey = towerKey;
      this.clear(this.towers);
      for (const tower of snapshot.towers) {
        const group = new THREE.Group();
        this.box(group, 0.68, 0.22, 0.68, 0xe4ddc9, 0, 0.33, 0);
        this.box(group, 0.46, 0.7, 0.46, 0x79614b, 0, 0.77, 0);
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(0.5, 0.43, 4),
          this.material(COLORS[tower.seatId % 2]),
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 1.33;
        group.add(roof);
        this.box(group, 0.13, 0.15, 0.13, 0xe9bd79, 0, 1.08, 0.26);
        group.position.set(
          tower.x - snapshot.map.width / 2 + 0.5,
          0,
          tower.y - snapshot.map.height / 2 + 0.5,
        );
        this.towers.add(group);
      }
    }
    this.refreshHover();
    this.render();
  }

  resetView() {
    this.zoom = 1;
    this.camera.position.set(18, 23, 18);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.resize();
  }
  dispose() {
    this.observer.disconnect();
    this.container.removeEventListener('pointermove', this.handleMove);
    this.container.removeEventListener('pointerleave', this.handleLeave);
    this.container.removeEventListener('click', this.handleClick);
    this.container.removeEventListener('wheel', this.handleWheel);
    this.clear(this.terrain);
    this.clear(this.towers);
    this.hover.geometry.dispose();
    this.hover.material.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
  private material(color: THREE.ColorRepresentation) {
    return new THREE.MeshStandardMaterial({ color, roughness: 1 });
  }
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
    this.box(this.terrain, map.width + 0.6, 0.55, map.height + 0.6, 0x9a8b70, 0, -0.25, 0);
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) {
        const px = x - map.width / 2 + 0.5,
          pz = y - map.height / 2 + 0.5,
          wall = map.terrainRows[y][x] === '#';
        const zone = map.buildZones.find((z) => z.tiles.some(([a, b]) => a === x && b === y));
        const active = zone && zone.seatId < this.snapshot.activeSeatCount;
        const color = active
          ? new THREE.Color(COLORS[zone.seatId % 2]).lerp(new THREE.Color(0xe3dfba), 0.57)
          : 0xd8c6a0;
        this.box(this.terrain, 0.96, 0.16, 0.96, color, px, 0.11, pz);
        if (wall) {
          this.box(this.terrain, 0.94, 0.55, 0.94, 0x82927c, px, 0.44, pz);
          this.box(this.terrain, 0.86, 0.08, 0.86, 0xb9c59a, px, 0.75, pz);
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
    if (!this.snapshot || this.seatId === null) return false;
    const tower = this.snapshot.towers.find((t) => t.x === x && t.y === y);
    if (this.mode === 'sell') return tower?.seatId === this.seatId;
    if (tower || this.snapshot.seats.find((s) => s.id === this.seatId)!.gold < TOWER_COST)
      return false;
    return this.snapshot.map.buildZones.some(
      (z) => z.seatId === this.seatId && z.tiles.some(([a, b]) => a === x && b === y),
    );
  }
  private refreshHover() {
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
    this.container.title = `Cell ${x}, ${y}${legal ? '' : ' — unavailable'}`;
  }
  private handleMove = (event: PointerEvent) => {
    this.hovered = this.cellAt(event);
    this.refreshHover();
    this.render();
  };
  private handleLeave = () => {
    this.hovered = null;
    this.hover.visible = false;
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
    this.renderer?.render(this.scene, this.camera);
  }
}
