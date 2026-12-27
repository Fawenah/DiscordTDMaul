import type { GameMap, Tile, Tower } from '@woodland/contracts';

const DIRECTIONS: Tile[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
/** Goal distance fields, rebuilt only when tower occupancy changes. */
export class Navigation {
  private open: Float64Array;
  private breach: Float64Array;
  private towers: Set<number>;
  constructor(
    private map: GameMap,
    towers: ReadonlyArray<Pick<Tower, 'x' | 'y'>>,
    private goal: Tile = map.goals[0].tile,
  ) {
    this.towers = new Set(towers.map((t) => this.index(t.x, t.y)));
    this.open = this.distances(false);
    this.breach = this.distances(true);
  }
  private index(x: number, y: number) {
    return y * this.map.width + x;
  }
  private neighbors(cell: number) {
    const x = cell % this.map.width,
      y = Math.floor(cell / this.map.width);
    return DIRECTIONS.map(([dx, dy]) => [x + dx, y + dy] as Tile).filter(
      ([a, b]) =>
        a >= 0 &&
        b >= 0 &&
        a < this.map.width &&
        b < this.map.height &&
        this.map.terrainRows[b][a] === '.',
    );
  }
  private distances(breach: boolean) {
    const values = new Float64Array(this.map.width * this.map.height).fill(Infinity);
    const goalCell = this.index(...this.goal);
    const heap: { cell: number; cost: number }[] = [];
    const push = (entry: { cell: number; cost: number }) => {
      heap.push(entry);
      let i = heap.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent].cost <= entry.cost) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = entry;
    };
    const pop = () => {
      const first = heap[0],
        last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && heap[child + 1].cost < heap[child].cost) child++;
          if (heap[child].cost >= last.cost) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      return first;
    };
    values[goalCell] = 0;
    push({ cell: goalCell, cost: 0 });
    while (heap.length) {
      const { cell, cost } = pop();
      if (cost !== values[cell]) continue;
      // Reverse search: the forward step enters `cell`, so charge its entry cost.
      const enterCost = breach && this.towers.has(cell) ? 30 : 1;
      for (const [x, y] of this.neighbors(cell)) {
        const next = this.index(x, y);
        if (!breach && this.towers.has(next)) continue;
        const candidate = cost + enterCost;
        if (candidate < values[next]) {
          values[next] = candidate;
          push({ cell: next, cost: candidate });
        }
      }
    }
    return values;
  }
  hasOpenRoute(x: number, y: number) {
    return Number.isFinite(this.open[this.index(x, y)]);
  }
  next(x: number, y: number): Tile | null {
    const walking = this.hasOpenRoute(x, y),
      field = walking ? this.open : this.breach;
    let best = Infinity,
      result: Tile | null = null;
    for (const tile of this.neighbors(this.index(x, y))) {
      const cell = this.index(...tile);
      if (walking && this.towers.has(cell)) continue;
      const cost = field[cell] + (!walking && this.towers.has(cell) ? 30 : 1);
      if (cost < best) {
        best = cost;
        result = tile;
      }
    }
    return result;
  }
}
