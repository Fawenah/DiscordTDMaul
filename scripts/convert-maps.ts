import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { format } from 'prettier';
import { convertRawMap } from './lib/raw-map.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      name: { type: 'string' },
      output: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(
      'npm run maps:convert -- [input.txt] [--id map-id] [--name "Map name"] [--output path.json]\nWithout an input, converts all maps/rawMaps/*.txt into maps/*.json.',
    );
    return;
  }
  if (positionals.length > 1) throw Error('Provide at most one input file');
  if (!positionals.length && (values.id || values.name || values.output))
    throw Error('--id, --name and --output require a single input file');
  const rawDirectory = resolve(root, 'maps/rawMaps');
  const inputs = positionals.length
    ? [resolve(positionals[0])]
    : (await readdir(rawDirectory))
        .filter((file) => file.endsWith('.txt'))
        .sort()
        .map((file) => resolve(rawDirectory, file));
  if (!inputs.length) throw Error('No raw .txt maps found');
  // Validate the whole batch before replacing any generated files.
  const outputs = [];
  for (const input of inputs) {
    if (!input.endsWith('.txt')) throw Error('Input must be a .txt file');
    const stem = basename(input, '.txt');
    const id = values.id ?? stem.replace(/\.v\d+$/, '');
    const name =
      values.name ??
      id
        .split(/[-_]/)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
    const output = values.output ? resolve(values.output) : resolve(root, 'maps', `${stem}.json`);
    if (!output.endsWith('.json')) throw Error('Output must be a .json file');
    try {
      const map = convertRawMap(await readFile(input, 'utf8'), id, name);
      const json = await format(JSON.stringify(map), { parser: 'json' });
      outputs.push({ output, map, json });
    } catch (error) {
      throw Error(`${input}: ${(error as Error).message}`);
    }
  }
  for (const { output, map, json } of outputs) {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, json);
    console.log(
      `${output}: ${map.width}x${map.height}, ${map.buildZones.length} seats, ${map.spawns.length} spawns, ${map.goals.length} goals`,
    );
  }
  console.log('Converted maps are not automatically registered in the playable map catalog.');
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
