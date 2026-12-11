#!/usr/bin/env node
// Do older builds open the files this build saves? (test/README.md, "Compatibility
// with older builds".) Not part of npm test: it builds each older build, so it takes
// minutes.
//
//   npm run compat-check                 every build in test/compat-refs.json
//   npm run compat-check -- --only <name>  one of them, by its name there
//
// For each build listed, builds it in a temporary worktree, serves it, and runs
// bench/compat-check.spec.ts against it: every committed save file (every format)
// and the four-note warm-up must open, show what the file says, and save again
// as a file of that build's own format, changing only what test/compat-refs.json
// lists. Then, over all the builds, everything the list names must have been seen
// (a change nobody makes any more is a stale line). A full run of every build
// also leaves the list as the one place it is written.
//
// --keep-worktree keeps each build's worktree for inspection, also when the run
// fails or is stopped; it is never reused.
//
// Exit codes: 0 every build opened every file as listed; 1 a file or the list
// differs; 2 the arguments are wrong; 3 the run failed (a build, a server or a
// Playwright run). A run stopped by SIGINT (Ctrl+C) or SIGTERM cleans up, then
// ends by that signal, which a shell reports as 130 or 143.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    buildRef, resultsDir, ROOT, runMain, runPlaywright, serve, stamp,
} from './lib/builds.mjs';

const USAGE = 'Usage: npm run compat-check [-- --only <name>] [--keep-worktree]';
const PORT = 4177;
let opts;
try {
    ({ values: opts } = parseArgs({
        options: { only: { type: 'string' }, 'keep-worktree': { type: 'boolean', default: false } },
    }));
} catch (e) {
    console.error(`${e.message}\n${USAGE}`);
    process.exit(2);
}

const refsFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/compat-refs.json'), 'utf8'));
const refs = opts.only ? refsFile.refs.filter((r) => r.name === opts.only) : refsFile.refs;
if (refs.length === 0) {
    console.error(`${opts.only ? `No build named "${opts.only}" in test/compat-refs.json.` : 'test/compat-refs.json lists no builds.'}\n${USAGE}`);
    process.exit(2);
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Build one ref, serve it, run the spec against it; resolves to what the spec saw (null if it wrote nothing) and whether it passed. */
async function check(entry, id) {
    const build = await buildRef(entry.ref, { keep: opts['keep-worktree'] });
    let server = null;
    try {
        server = await serve(build.dist, PORT);
        const out = path.join(resultsDir(), `compat-${id}-${slug(entry.name)}.json`);
        console.log(`\nOpening the files in ${build.label}`);
        let passed = true;
        try {
            await runPlaywright(['bench/compat-check.spec.ts'], {
                SEESONG_BENCH_URL: server.url, SEESONG_BENCH_OUT: out, SEESONG_BENCH_LABEL: build.label, SEESONG_COMPAT_REF: entry.name,
            });
        } catch (e) {
            // Playwright ends with 1 when a test failed; anything else is the run failing.
            if (!/exited with code 1\./.test(String(e.message))) throw e;
            passed = false;
        }
        return { entry, passed, saw: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
    } finally {
        server?.stop();
        await build.remove();
    }
}

async function main() {
    const id = stamp();
    const results = [];
    for (const entry of refs) results.push(await check(entry, id));

    let failed = false;
    console.log('\nOlder builds');
    for (const { entry, passed, saw } of results) {
        const files = saw?.files ?? [];
        // A run that opened nothing is not a pass: every file is saved again by a test that passed.
        const empty = passed && files.length === 0;
        console.log(`  ${entry.name} (${entry.ref.slice(0, 7)}, writes ${entry.writes}): ${passed && !empty ? 'opened' : 'FAILED'}; ${files.length} file${files.length === 1 ? '' : 's'} saved again`);
        if (!passed || empty) failed = true;
    }
    if (failed) {
        console.log('\nA build did not open every file as listed: the Playwright report above names the build and the file (a build that saved no files opened nothing).');
        process.exit(1);
    }

    // Over a full run, every change the list names was seen in some build's re-save.
    if (!opts.only) {
        const listed = [...refsFile.resaveChanges.everyBuild, ...refsFile.resaveChanges.newerFile];
        const seen = new Set(results.flatMap((r) => (r.saw?.files ?? []).flatMap((f) => f.changes)));
        const stale = listed.filter((c) => !seen.has(c));
        if (stale.length > 0) {
            console.log(`\ntest/compat-refs.json lists ${stale.length} change${stale.length === 1 ? '' : 's'} no build made:\n${stale.map((c) => `  ${c}`).join('\n')}`);
            process.exit(1);
        }
        console.log(`\nEvery change the list names was seen (${listed.length}).`);
    }
    console.log('Every older build opened every file as listed.');
}

await runMain(main);
