#!/usr/bin/env node
// Benchmarks (test/README.md, "Benchmarks"). Not part of npm test.
//
//   npm run bench                       measure this working tree once
//   npm run bench -- --compare <ref>    measure <ref> and this tree alternately,
//                                       3 rounds each, and compare the medians;
//                                       fails if any is more than 20% worse
//   npm run bench -- --baseline         measure this tree 3 times and write the
//                                       medians to bench/baseline.json, with a
//                                       description of the machine
//
// Options: --rounds <n> (default 3); --label <text> (names this tree's build in
// the results and the baseline).
//
// Each build is a test-mode build served on its own port (scripts/lib/builds.mjs).
// Results go to bench/results/ (git-ignored), or to test/private/bench/ when
// SEESONG_PRIVATE=1.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    buildRef, buildWorkingTree, removeWorktree, resultsDir, ROOT, runPlaywright, serve, stamp,
} from './lib/builds.mjs';

const { values: opts } = parseArgs({
    options: {
        compare: { type: 'string' },
        baseline: { type: 'boolean', default: false },
        rounds: { type: 'string' },
        label: { type: 'string' },
        'keep-worktree': { type: 'boolean', default: false },
    },
});
const THRESHOLD = 0.2;
const SPEC = 'bench/bench.spec.ts';
const PORTS = { here: 4175, ref: 4176 };

const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** One run of the benchmark spec against a served build; returns its results. */
function measure(url, label, name) {
    const out = path.join(resultsDir(), `${name}.json`);
    fs.rmSync(out, { force: true });
    runPlaywright([SPEC], { SEESONG_BENCH_URL: url, SEESONG_BENCH_OUT: out, SEESONG_BENCH_LABEL: label });
    return JSON.parse(fs.readFileSync(out, 'utf8'));
}

/** Median of each metric over several runs, keeping each run's value. */
function medians(runs) {
    const names = [...new Set(runs.flatMap((r) => Object.keys(r.metrics)))].sort();
    return Object.fromEntries(names.map((n) => {
        const values = runs.map((r) => r.metrics[n]?.value).filter((v) => typeof v === 'number');
        const { unit, better, noise } = runs.find((r) => r.metrics[n]).metrics[n];
        return [n, { value: Number(median(values).toFixed(4)), unit, better, noise, runs: values }];
    }));
}

function table(rows) {
    const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
    return rows.map((r) => r.map((c, i) => (i === 0 ? String(c).padEnd(widths[i]) : String(c).padStart(widths[i]))).join('  ')).join('\n');
}

async function single() {
    const here = buildWorkingTree();
    const server = await serve(here.dist, PORTS.here);
    try {
        const name = `bench-${stamp()}`;
        const result = measure(server.url, opts.label || here.label, name);
        console.log(`\n${table([['measure', 'value'], ...Object.entries(result.metrics).map(([n, m]) => [n, `${m.value} ${m.unit}`])])}`);
        console.log(`\nResults: ${path.relative(ROOT, path.join(resultsDir(), `${name}.json`))}`);
    } finally {
        server.stop();
    }
}

async function baseline() {
    const rounds = Number(opts.rounds || 3);
    const here = buildWorkingTree();
    const server = await serve(here.dist, PORTS.here);
    const runs = [];
    try {
        for (let r = 1; r <= rounds; r++) runs.push(measure(server.url, opts.label || here.label, `baseline-${stamp()}-${r}`));
    } finally {
        server.stop();
    }
    const doc = {
        note: 'Measurements on the bench machine described below: a record, not a gate. Each metric is the median of the rounds, with every round\'s value; details are round 1\'s counts and sizes. Later releases compare builds on one machine with npm run bench -- --compare (test/README.md, "Benchmarks").',
        build: opts.label || here.label,
        rounds,
        machine: runs[0].details.machine,
        details: Object.fromEntries(Object.entries(runs[0].details).filter(([k]) => k !== 'machine')),
        metrics: medians(runs),
    };
    if (process.env.SEESONG_PRIVATE === '1') throw new Error('A private run never writes bench/baseline.json.');
    fs.writeFileSync(path.join(ROOT, 'bench/baseline.json'), `${JSON.stringify(doc, null, 2)}\n`);
    console.log('\nWrote bench/baseline.json');
}

async function compare(ref) {
    const rounds = Number(opts.rounds || 3);
    const there = buildRef(ref);
    const here = buildWorkingTree();
    if (opts.label) here.label = opts.label;
    const servers = { ref: await serve(there.dist, PORTS.ref), here: await serve(here.dist, PORTS.here) };
    const runs = { ref: [], here: [] };
    const id = stamp();
    try {
        // Alternate the order each round, so neither build always runs on a
        // warmer (or more tired) machine.
        for (let r = 1; r <= rounds; r++) {
            for (const who of r % 2 ? ['ref', 'here'] : ['here', 'ref']) {
                const label = who === 'ref' ? there.label : here.label;
                console.log(`\nRound ${r} of ${rounds}: ${label}`);
                runs[who].push(measure(servers[who].url, label, `compare-${id}-${who}-${r}`));
            }
        }
    } finally {
        servers.ref.stop();
        servers.here.stop();
        if (!opts['keep-worktree']) removeWorktree(there.worktree);
    }

    const a = medians(runs.ref);
    const b = medians(runs.here);
    const rows = [['measure', there.label, here.label, 'change', '']];
    const worse = [];
    for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
        if (!a[name] || !b[name]) {
            rows.push([name, a[name]?.value ?? '–', b[name]?.value ?? '–', '', a[name] ? 'gone' : 'new']);
            continue;
        }
        const { better, noise, unit } = b[name];
        const loss = better === 'lower' ? b[name].value - a[name].value : a[name].value - b[name].value;
        const change = a[name].value ? loss / Math.abs(a[name].value) : 0;
        const regressed = change > THRESHOLD && loss > noise;
        if (regressed) worse.push(name);
        rows.push([name, `${a[name].value} ${unit}`, `${b[name].value} ${unit}`,
            `${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}% ${change > 0 ? 'worse' : 'better'}`, regressed ? 'FAIL' : '']);
    }
    console.log(`\nMedians of ${rounds} rounds each:\n\n${table(rows)}\n`);
    const summary = path.join(resultsDir(), `compare-${id}.json`);
    fs.writeFileSync(summary, `${JSON.stringify({ ref: there.label, here: here.label, rounds, threshold: THRESHOLD, ref_metrics: a, here_metrics: b, worse }, null, 2)}\n`);
    console.log(`Summary: ${path.relative(ROOT, summary)}`);
    if (worse.length) {
        console.error(`\n${worse.length} measure(s) more than ${THRESHOLD * 100}% worse: ${worse.join(', ')}`);
        process.exitCode = 1;
    }
}

if (opts.compare) await compare(opts.compare);
else if (opts.baseline) await baseline();
else await single();
