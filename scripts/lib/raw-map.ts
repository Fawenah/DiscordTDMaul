import type { GameMap, Tile } from '@woodland/contracts';
import { validateMap } from '../../packages/simulation/src/index.ts';

/** Parse the spreadsheet's bracketed, comma-separated rows without evaluating source text. */
export function convertRawMap(source: string, id: string, name: string): GameMap {
  const rows: string[][] = [];
  for (const [lineIndex, line] of source
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim()) continue;
    const match = /^\s*\[([^\[\]]+)\]\s*,?\s*$/.exec(line);
    if (!match) throw Error(`Line ${lineIndex + 1}: expected [tile, tile, ...],`);
    const cells = match[1].split(',').map((cell) => cell.trim());
    if (rows.length && cells.length !== rows[0].length)
      throw Error(`Line ${lineIndex + 1}: expected ${rows[0].length} tiles, got ${cells.length}`);
    rows.push(cells);
  }
  if (!rows.length) throw Error('Raw map is empty');
  const zones = new Map<number, Tile[]>();
  const spawns: GameMap['spawns'] = [];
  const goals: GameMap['goals'] = [];
  const terrainRows = rows.map((row, y) =>
    row
      .map((cell, x) => {
        if (cell === '#' || cell === '.') return cell;
        if (/^[0-8]$/.test(cell)) {
          const seatId = Number(cell);
          if (!zones.has(seatId)) zones.set(seatId, []);
          zones.get(seatId)!.push([x, y]);
        } else {
          const parts = cell.split(';').map((part) => part.trim());
          if (parts[0] === 'S' && parts.length === 3 && parts[1] && parts[2])
            spawns.push({ id: parts[1], goalId: parts[2], tile: [x, y] });
          else if (parts[0] === 'G' && parts.length === 2 && parts[1])
            goals.push({ id: parts[1], tile: [x, y] });
          else throw Error(`Tile (${x}, ${y}): unknown or malformed token ${JSON.stringify(cell)}`);
        }
        return '.';
      })
      .join(''),
  );
  return validateMap({
    schemaVersion: 1,
    id,
    name,
    width: rows[0].length,
    height: rows.length,
    terrainRows,
    supportedPlayerCounts: Array.from({ length: zones.size }, (_, i) => i + 1),
    buildZones: [...zones].map(([seatId, tiles]) => ({ seatId, tiles })),
    spawns,
    goals,
  });
}
