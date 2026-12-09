#!/usr/bin/env node
// Benchmarks (test/README.md, "Benchmarks"). Not part of npm test.
//
//   npm run bench                       measure this working tree once
//   npm run bench -- --compare <ref>    measure <ref> and this tree alternately,
//                                       3 rounds each, the ref first in every
//                                       round, and compare them; fails if a
//                                       measure is worse by the rule in
//                                       scripts/lib/compare.mjs
//   npm run bench -- --baseline         measure this tree 3 times and write the
//                                       medians to bench/baseline.json, with a
//                                       description of the machine
//
// Options: --rounds <n> (default 3; 3 to 10 with --compare, because with fewer
// no difference between the rounds can count as more than chance, and 1 to 10
// with --baseline); --warmup <n> (runs made first and not counted, 0 to 5,
// default 1); --label <text> (names this tree's build in the results and the
// baseline); --keep-worktree (keeps <ref>'s worktree for inspection; it is
// never reused). --rounds and --warmup apply only with --compare or
// --baseline, and --keep-worktree only with --compare.
//
// Each build is a test-mode build served on its own port (scripts/lib/builds.mjs).
// Results go to bench/results/ (git-ignored), or to test/private/bench/ when
// SEESONG_PRIVATE=1.
//
// Exit codes: 0 done (with --compare, no measure worse); 1 a measure worse;
// 2 the options are wrong; 3 the run failed (a build, a server or a Playwright
// run). A run stopped by SIGINT (Ctrl+C) or SIGTERM cleans up, then ends by
// that signal, which a shell reports as 130 or 143.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    buildRef, buildWorkingTree, resultsDir, ROOT, runMain, runPlaywright, serve, stamp,
} from './lib/builds.mjs';
import { ALPHA, changeText, judge, MAX_ROUNDS, runOrder, THRESHOLD } from './lib/compare.mjs';

/** Wrong options: say why, and end with 2, before anything is built. */
function usage(message) {
    console.error(`${message}\nSee the top of scripts/bench.mjs, or test/README.md ("Benchmarks").`);
    process.exit(2);
}

let opts;
try {
    ({ values: opts } = parseArgs({
        options: {
            compare: { type: 'string' },
            baseline: { type: 'boolean', default: false },
            rounds: { type: 'string' },
            warmup: { type: 'string' },
            label: { type: 'string' },
            'keep-worktree': { type: 'boolean', default: false },
        },
    }));
} catch (e) {
    usage(e.message);
}
const SPEC = 'bench/bench.spec.ts';

// The options are checked before anything is built.
const comparing = opts.compare !== undefined;
if (comparing && !opts.compare.trim()) usage('--compare needs a ref, such as main.');
if (comparing && opts.baseline) usage('Give --compare or --baseline, not both.');
for (const name of ['rounds', 'warmup']) {
    if (opts[name] !== undefined && !comparing && !opts.baseline) usage(`--${name} applies only with --compare or --baseline.`);
}
if (opts['keep-worktree'] && !comparing) usage('--keep-worktree applies only with --compare.');

/** A whole-number option. */
function count(name, fallback, min, max) {
    if (opts[name] === undefined) return fallback;
    const v = /^\d+$/.test(opts[name]) ? Number(opts[name]) : NaN;
    if (!(v >= min && v <= max)) usage(`--${name} must be a whole number from ${min} to ${max}.`);
    return v;
}
const ROUNDS = comparing ? count('rounds', 3, 3, MAX_ROUNDS) : count('rounds', 3, 1, MAX_ROUNDS);
const WARMUP = count('warmup', 1, 0, 5);
const PORTS = { here: 4175, ref: 4176 };

const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** One run of the benchmark spec against a served build; resolves to its results. */
async function measure(url, label, name) {
    const out = path.join(resultsDir(), `${name}.json`);
    fs.rmSync(out, { force: true });
    await runPlaywright([SPEC], { SEESONG_BENCH_URL: url, SEESONG_BENCH_OUT: out, SEESONG_BENCH_LABEL: label });
    return JSON.parse(fs.readFileSync(out, 'utf8'));
}

/** Median of each metric over several runs, keeping each run's value. */
function medians(runs) {
    const names = [...new Set(runs.flatMap((r) => Object.keys(r.metrics)))].sort();
    return Object.fromEntries(names.map((n) => {
        const values = runs.map((r) => r.metrics[n]?.value).filter((v) => typeof v === 'number');
        const { unit, better, noise, maxChange, maxLoss } = runs.find((r) => r.metrics[n]).metrics[n];
        return [n, {
            value: Number(median(values).toFixed(4)), unit, better, noise,
            ...(maxChange === undefined ? {} : { maxChange }), ...(maxLoss === undefined ? {} : { maxLoss }), runs: values,
        }];
    }));
}

/**
 * Runs made before the measured rounds and not counted: the first run on a
 * machine pays for cold caches, which would count against whichever build ran
 * first.
 */
async function warmUp(url, label, name) {
    for (let w = 1; w <= WARMUP; w++) {
        console.log(`\nWarm-up run ${w} of ${WARMUP} (not counted): ${label}`);
        await measure(url, label, `${name}-warmup-${w}`);
    }
}

function table(rows) {
    const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
    return rows.map((r) => r.map((c, i) => (i === 0 ? String(c).padEnd(widths[i]) : String(c).padStart(widths[i]))).join('  ')).join('\n');
}

async function single() {
    const here = await buildWorkingTree();
    let server = null;
    try {
        server = await serve(here.dist, PORTS.here);
        const name = `bench-${stamp()}`;
        const result = await measure(server.url, opts.label || here.label, name);
        console.log(`\n${table([['measure', 'value'], ...Object.entries(result.metrics).map(([n, m]) => [n, `${m.value} ${m.unit}`])])}`);
        console.log(`\nResults: ${path.relative(ROOT, path.join(resultsDir(), `${name}.json`))}`);
    } finally {
        server?.stop();
        await here.remove();
    }
}

async function baseline() {
    if (process.env.SEESONG_PRIVATE === '1') throw new Error('A private run never writes bench/baseline.json.');
    const rounds = ROUNDS;
    const here = await buildWorkingTree();
    let server = null;
    const runs = [];
    try {
        server = await serve(here.dist, PORTS.here);
        const label = opts.label || here.label;
        await warmUp(server.url, label, `baseline-${stamp()}`);
        for (let r = 1; r <= rounds; r++) runs.push(await measure(server.url, label, `baseline-${stamp()}-${r}`));
    } finally {
        server?.stop();
        await here.remove();
    }
    const doc = {
        note: 'Measurements on the bench machine described below: a record, not a gate. Each metric is the median of the rounds, with every round\'s value; details are round 1\'s counts and sizes. Later releases compare builds on one machine with npm run bench -- --compare (test/README.md, "Benchmarks").',
        build: opts.label || here.label,
        rounds,
        machine: runs[0].details.machine,
        details: Object.fromEntries(Object.entries(runs[0].details).filter(([k]) => k !== 'machine')),
        metrics: medians(runs),
    };
    fs.writeFileSync(path.join(ROOT, 'bench/baseline.json'), `${JSON.stringify(doc, null, 2)}\n`);
    console.log('\nWrote bench/baseline.json');
}

async function compare(ref) {
    const rounds = ROUNDS;
    const there = await buildRef(ref, { keep: opts['keep-worktree'] });
    let here = null;
    const servers = {};
    const runs = { ref: [], here: [] };
    const id = stamp();
    try {
        here = await buildWorkingTree();
        if (opts.label) here.label = opts.label;
        servers.ref = await serve(there.dist, PORTS.ref);
        servers.here = await serve(here.dist, PORTS.here);
        await warmUp(servers.ref.url, there.label, `compare-${id}-ref`);
        // The ref, then this tree, in every round (runOrder): no two counted
        // runs in a row are of the same build, so a burst of other work over
        // two of them slows one round of each.
        for (const { round, who } of runOrder(rounds)) {
            const label = who === 'ref' ? there.label : here.label;
            console.log(`\nRound ${round} of ${rounds}: ${label}`);
            runs[who].push(await measure(servers[who].url, label, `compare-${id}-${who}-${round}`));
        }
    } finally {
        servers.ref?.stop();
        servers.here?.stop();
        await here?.remove();
        await there.remove();
    }

    const a = medians(runs.ref);
    const b = medians(runs.here);
    const rows = [['measure', there.label, here.label, 'change', 'p', '']];
    const worse = [];
    for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
        if (!a[name] || !b[name]) {
            rows.push([name, a[name]?.value ?? '–', b[name]?.value ?? '–', '', '', a[name] ? 'gone' : 'new']);
            continue;
        }
        const { unit } = b[name];
        const result = judge(a[name], b[name]);
        if (result.regressed) worse.push(name);
        rows.push([name, `${a[name].value} ${unit}`, `${b[name].value} ${unit}`,
            changeText(result), result.p.toFixed(3), result.regressed ? 'FAIL' : '']);
    }
    console.log(`\nMedians of ${rounds} rounds each. A measure fails when its median is worse by more than ${THRESHOLD * 100}% (or its\n`
        + `own limit) and by more than its noise floor, and its rounds are worse beyond chance: p, from a one-sided\n`
        + `rank test, at most ${ALPHA} (scripts/lib/compare.mjs).\n\n${table(rows)}\n`);
    const summary = path.join(resultsDir(), `compare-${id}.json`);
    fs.writeFileSync(summary, `${JSON.stringify({ ref: there.label, here: here.label, rounds, threshold: THRESHOLD, alpha: ALPHA, ref_metrics: a, here_metrics: b, worse }, null, 2)}\n`);
    console.log(`Summary: ${path.relative(ROOT, summary)}`);
    if (worse.length) {
        console.error(`\n${worse.length} measure(s) worse: ${worse.join(', ')}`);
        process.exitCode = 1;
    }
}

await runMain(() => (comparing ? compare(opts.compare) : opts.baseline ? baseline() : single()));
