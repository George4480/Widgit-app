#!/usr/bin/env node
// Are this working tree's exports the same as <ref>'s? (test/README.md,
// "Comparing exports".) Not part of npm test.
//
//   npm run compare-frames -- <ref>
//
// Builds <ref> in a temporary worktree and this tree, runs
// bench/compare-frames.spec.ts against each, and compares the frame hashes
// (every frame of micro's single, stage and progressive videos; one frame a
// second of long) and the decoded audio hashes (fast-path Full and Backing of
// micro and long).
//
// --keep-worktree keeps <ref>'s worktree for inspection, also when the run
// fails or is stopped; it is never reused.
//
// Exit codes: 0 identical; 1 something differs; 2 the arguments are wrong;
// 3 the run failed (a build, a server or a Playwright run). A run stopped by
// SIGINT (Ctrl+C) or SIGTERM cleans up, then ends by that signal, which a shell
// reports as 130 or 143.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    buildRef, buildWorkingTree, resultsDir, ROOT, runMain, runPlaywright, serve, stamp,
} from './lib/builds.mjs';

const USAGE = 'Usage: npm run compare-frames -- <ref> [--keep-worktree]';
let opts;
let positionals;
try {
    ({ values: opts, positionals } = parseArgs({
        allowPositionals: true,
        options: { 'keep-worktree': { type: 'boolean', default: false } },
    }));
} catch (e) {
    console.error(`${e.message}\n${USAGE}`);
    process.exit(2);
}
const ref = positionals[0];
if (!ref || positionals.length > 1) {
    console.error(USAGE);
    process.exit(2);
}

/** Build both, fingerprint both, compare. */
async function main() {
    const there = await buildRef(ref, { keep: opts['keep-worktree'] });
    let here = null;
    const servers = {};
    const id = stamp();
    const results = {};
    try {
        here = await buildWorkingTree();
        servers.ref = await serve(there.dist, 4176);
        servers.here = await serve(here.dist, 4175);
        for (const [who, build] of [['ref', there], ['here', here]]) {
            const out = path.join(resultsDir(), `frames-${id}-${who}.json`);
            console.log(`\nFingerprinting ${build.label}`);
            await runPlaywright(['bench/compare-frames.spec.ts'], {
                SEESONG_BENCH_URL: servers[who].url, SEESONG_BENCH_OUT: out, SEESONG_BENCH_LABEL: build.label,
            });
            results[who] = JSON.parse(fs.readFileSync(out, 'utf8'));
        }
    } finally {
        servers.ref?.stop();
        servers.here?.stop();
        await here?.remove();
        await there.remove();
    }

    let differences = 0;
    for (const group of ['frames', 'pcm']) {
        const a = results.ref[group];
        const b = results.here[group];
        const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
        const differ = keys.filter((k) => a[k] !== b[k]);
        differences += differ.length;
        console.log(`\n${group}: ${keys.length - differ.length} of ${keys.length} identical`);
        for (const k of differ.slice(0, 20)) {
            console.log(`  ${k}: ${a[k] === undefined ? 'missing' : (a[k] ?? 'no audio')} → ${b[k] === undefined ? 'missing' : (b[k] ?? 'no audio')}`);
        }
        if (differ.length > 20) console.log(`  … and ${differ.length - 20} more`);
    }
    console.log(`\nFingerprints: ${path.relative(ROOT, resultsDir())}/frames-${id}-{ref,here}.json`);
    if (differences) {
        console.error(`\n${differences} difference(s) between ${there.label} and ${here.label}.`);
        process.exitCode = 1;
    } else {
        console.log(`\nIdentical: ${there.label} and ${here.label}.`);
    }
}

await runMain(main);
