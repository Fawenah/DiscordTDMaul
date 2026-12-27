# Spreadsheet map conversion

Edit tiles in the sheet, export the bracketed text rows into a `.v1.txt` file here, then run from the repository root:

```powershell
npm run maps:convert
```

This converts every `maps/rawMaps/*.txt` file to `maps/<same-name>.json`, replacing previous generated output. All inputs are validated before any outputs are written. Keep editing the raw text; edits to generated JSON are replaced on the next conversion.

For one map, with optional display-name, identifier and output overrides:

```powershell
npm run maps:convert -- maps/rawMaps/fork-in-the-road.v1.txt --name "Fork in the Road"
# Optional: --id fork-in-the-road --output maps/fork-in-the-road.v1.json
```

Without overrides, the map ID is the filename without `.v<number>.txt`, and its display name is derived from that ID. Width and height come from the grid. Coordinates start at `(0, 0)` in the top-left, with X increasing right and Y increasing down.

Each nonblank line contains one bracketed row of comma-separated cells, with an optional trailing comma. Whitespace, blank lines, Windows line endings and an initial BOM are accepted. Rows must have the same number of cells. Example:

```text
[#, #, #, #, #],
[S;entrance;village, 0, ., G;village, #],
[#, #, #, #, #],
```

| Cell            | Meaning                                       |
| --------------- | --------------------------------------------- |
| `#`             | Permanent wall                                |
| `.`             | Walkable area where no seat can build         |
| `S;id;goalId`   | Spawn connected to the specified goal         |
| `G;id`          | Goal                                          |
| `0` through `8` | Walkable build zone for seat 0 through seat 8 |

Sheet zones are **zero-based** and match JSON seat IDs directly: `0` becomes `seatId: 0`, `1` becomes `seatId: 1`, and so on. Labels must be contiguous starting with 0; disconnected regions may use the same label. Every spawn must reach its assigned goal and every route must cross zone 0, which remains the downstream solo zone. IDs must be unique across all spawn/goal markers, using letters, numbers, underscores or hyphens, at most 64 characters. Maps use the existing bounded schema: dimensions 3–128, up to nine zones, eight spawns and eight goals. The generated supported player counts are 1 through the number of zones.

Errors reject malformed tokens, uneven rows, missing goals, duplicate IDs, unreachable goals and routes bypassing the solo zone. Token errors report zero-based coordinates; row errors report the source line.

Conversion produces validated **map assets**, without automatically adding them to the game's shipped catalog. Fork in the Road is now registered and playable with one through six active seats. To register another generated map, add its import and validated catalog entry in `packages/simulation/src/index.ts`, then restart the server. Camps support the selected map's player counts, up to nine seats. Waves share their total creature count across all entrances in rotation; every creature follows its entrance's goal assignment. Inactive build zones remain walkable but cannot be built in. The visual map editor remains planned; this tool provides the interim authoring workflow.
