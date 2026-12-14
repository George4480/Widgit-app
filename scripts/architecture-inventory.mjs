// Writes or checks docs/architecture/inventory.json: what every tracked file is, what each script imports and exports,
// its layer, which tests import it, and where the import graph has cycles or breaks a layer rule (scripts/lib/architecture.mjs).
//
//   node scripts/architecture-inventory.mjs            writes docs/architecture/inventory.json and inventory.md
//   node scripts/architecture-inventory.mjs --check    exits 1 if the committed structure is out of date
//   node scripts/architecture-inventory.mjs --stdout   prints it
//
// Reads `git ls-files` and the sources only: no network, no timestamps, so two runs on one commit give the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { inventory, markdownOf, structureOf } from './lib/architecture.mjs';

const OUT = 'docs/architecture/inventory.json';
const OUT_MD = 'docs/architecture/inventory.md';
const inv = inventory();
const text = `${JSON.stringify(inv, null, 1)}\n`;
const md = `${markdownOf(inv)}\n`;
if (process.argv.includes('--stdout')) process.stdout.write(text);
else if (process.argv.includes('--check')) {
    // Compares the structure (files, layers, imports, exports, cycles), not sizes or line counts, so an edit to a file's
    // body does not make the committed inventory stale; a new file, a new import or a new cycle does.
    const have = fs.existsSync(OUT) ? structureOf(JSON.parse(fs.readFileSync(OUT, 'utf8'))) : '';
    if (have !== structureOf(inv)) { console.error(`${OUT} is out of date: run node scripts/architecture-inventory.mjs`); process.exit(1); }
    console.log('The architecture inventory is current.');
} else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, text);
    fs.writeFileSync(OUT_MD, md);
    console.log(`wrote ${OUT} and ${OUT_MD}`);
}
