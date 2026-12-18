#!/usr/bin/env node
// Repository checks, run by `npm run lint` locally and in CI. No commit hook runs
// them, so run `npm run lint` before committing.
//
// 1. Nothing under test/private/ is tracked. That folder holds real boards and
//    songs for local runs only; it is git-ignored, and this check catches a file
//    added with `git add -f` or a changed ignore rule.
// 2. pdf.js is at least 6.2.108, where neither published way for a crafted PDF
//    to run script works any more (CVE-2024-4367, GHSA-hq66-cqwq-w95j), both as
//    package.json asks for it and as installed (scripts/lib/pdfjs-version.mjs).
// 3. Every pictogram the app names (href="#pi-NAME" in resource-creator/index.html, pi('NAME') in
//    the code) is drawn in the SVG sprite at the top of resource-creator/index.html. A missing
//    one would show as an empty button, with no error anywhere.
// 4. The shared layers stay shared (scripts/lib/layers.mjs): src/project/ and
//    src/assets/ name no browser global, src/runtime/ no document or window,
//    and none of them imports index.tsx, src/ui/ or src/testing/. Rhythm, Pitch
//    and Notation use the same layers without See Song's page.
// 5. No test loads the site's root address (/) by hand: the root page redirects
//    to the app, so such a load races the redirect (scripts/lib/root-load-check.mjs).
// 6. Every picture, sound and font under src/ and docs/ has a provenance record
//    (src/art/PROVENANCE.json), and each record is current (scripts/lib/provenance.mjs).
// 7. A PNG or JPEG that ships carries only its picture: no EXIF, XMP, credentials, comment,
//    profile or thumbnail, and nothing hidden between its scans or after its end. The pictures
//    the owner supplied are kept as supplied, for their credentials, and carry only what the
//    supplied files carry: no location, camera, owner, date, comment or hidden picture
//    (scripts/lib/media-metadata.mjs).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { isScript, layerViolations } from './lib/layers.mjs';
import { mediaMetadataProblems } from './lib/media-metadata.mjs';
import { pdfjsVersionProblems } from './lib/pdfjs-version.mjs';
import { awaitingOwner, provenanceProblems, RECORDS } from './lib/provenance.mjs';
import { rootLoadProblems } from './lib/root-load-check.mjs';

const failures = [];

function git(args) {
    return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

let insideRepo = true;
try {
    git(['rev-parse', '--is-inside-work-tree']);
} catch {
    insideRepo = false;
}

if (insideRepo) {
    const trackedPrivate = git(['ls-files', '--cached', '--', 'test/private']);
    if (trackedPrivate) {
        failures.push(
            'Files under test/private/ are tracked by git. They must never be committed:\n  ' +
            trackedPrivate.split('\n').join('\n  '),
        );
    }
}

// Tracked and new (not ignored) source files; outside git, the app's own files.
// -z lists each path as it is: without it, git quotes a name that holds any
// non-ASCII character, and the quoted name would match no file.
const sources = insideRepo
    ? git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean)
    : [
        'index.tsx',
        ...fs.readdirSync('.').filter((f) => fs.statSync(f).isFile()),
        ...['src', 'docs', 'seesong', 'public'].filter((d) => fs.existsSync(d))
            .flatMap((d) => fs.readdirSync(d, { recursive: true }).map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)),
    ];
{
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const declared = pkg.dependencies?.['pdfjs-dist'] ?? pkg.devDependencies?.['pdfjs-dist'];
    const installedFile = 'node_modules/pdfjs-dist/package.json';
    const installed = fs.existsSync(installedFile) ? JSON.parse(fs.readFileSync(installedFile, 'utf8')).version : undefined;
    const problems = pdfjsVersionProblems({ declared, installed });
    if (problems.length) {
        failures.push('pdf.js must be at least 6.2.108 (CVE-2024-4367 and GHSA-hq66-cqwq-w95j: a crafted PDF could run script):\n  ' + problems.join('\n  '));
    }
}

// Layers: what the pure and runtime layers may use and import.
{
    const breaches = [];
    for (const file of sources) {
        if (!isScript(file) || !fs.existsSync(file)) continue;
        for (const { line, message } of layerViolations(file, fs.readFileSync(file, 'utf8'))) {
            breaches.push(`${file}:${line}: ${message}`);
        }
    }
    if (breaches.length) {
        failures.push('The project, asset and runtime layers must not reach the page (docs/delivery-plan.md):\n  ' + breaches.join('\n  '));
    }
}

// Root loads: a test loads the app by openApp or APP_PATH, never the root page by hand.
{
    const loads = rootLoadProblems(sources.filter((f) => fs.existsSync(f)), (f) => fs.readFileSync(f, 'utf8'));
    if (loads.length) {
        failures.push('A test loads the site root page by hand. It redirects to the app, so the load races the redirect; call openApp, or load APP_PATH (test/e2e/support/app.ts):\n  ' + loads.join('\n  '));
    }
}

// Provenance: where every picture, sound and font came from.
{
    if (!fs.existsSync(RECORDS)) {
        failures.push(`${RECORDS} is missing: it records where every picture, sound and font came from.`);
    } else {
        let records;
        try {
            records = JSON.parse(fs.readFileSync(RECORDS, 'utf8'));
        } catch (e) {
            failures.push(`${RECORDS} is not valid JSON: ${e.message}`);
        }
        if (records) {
            const wrong = provenanceProblems(records, sources.filter((f) => fs.existsSync(f)), (f) => fs.readFileSync(f));
            if (wrong.length) failures.push('Pictures, sounds and fonts need a current provenance record (docs/delivery-plan.md, process rule 4):\n  ' + wrong.join('\n  '));
            const waiting = awaitingOwner(records);
            if (waiting.length) console.log(`Provenance: ${waiting.length} of ${records.files.length} records wait for the owner to state a licence (not a failure).`);
        }
    }
}

// Pictures that ship carry only their picture; the owner's supplied originals, kept as supplied, only what the supplied files carry.
{
    const wrong = mediaMetadataProblems(sources.filter((f) => fs.existsSync(f)), (f) => fs.readFileSync(f));
    if (wrong.length) failures.push('Pictures that ship carry only their picture (process rule 4):\n  ' + wrong.join('\n  '));
}

// Pictograms: every name used is a <symbol id="pi-NAME"> in the sprite.
{
    const html = fs.readFileSync('resource-creator/index.html', 'utf8');
    const drawn = new Set([...html.matchAll(/<symbol\b[^>]*\bid="pi-([a-z0-9-]+)"/g)].map((m) => m[1]));
    const used = new Map(); // name -> first place it is used
    const note = (name, where) => { if (!used.has(name)) used.set(name, where); };
    for (const m of html.matchAll(/href="#pi-([a-z0-9-]+)"/g)) note(m[1], 'resource-creator/index.html');
    for (const file of sources) {
        if (!/\.tsx?$/.test(file) || file.endsWith('.d.ts') || file.startsWith('test/') || !fs.existsSync(file)) continue;
        const text = fs.readFileSync(file, 'utf8');
        // pi('name'), pi(cond ? 'a' : 'b') and the Record tile's setRecordTile('name', ...)
        for (const call of text.matchAll(/\b(?:pi|setRecordTile)\(([^)]*)\)/g)) {
            // setRecordTile's later arguments are words and states, not names: only its first literal is one
            const literals = [...call[1].matchAll(/'([a-z0-9-]+)'/g)];
            for (const lit of call[0].startsWith('setRecordTile') ? literals.slice(0, 1) : literals) note(lit[1], file);
        }
    }
    const missing = [...used].filter(([name]) => !drawn.has(name));
    if (missing.length) {
        failures.push('Pictograms used but not drawn in the sprite at the top of resource-creator/index.html:\n  ' +
            missing.map(([name, where]) => `pi-${name} (used in ${where})`).join('\n  '));
    }
    if (!drawn.size) failures.push('resource-creator/index.html has no pictogram sprite (<symbol id="pi-…">).');
}

if (failures.length) {
    console.error(failures.join('\n\n'));
    process.exit(1);
}
