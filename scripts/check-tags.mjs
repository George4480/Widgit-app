#!/usr/bin/env node
// Checks the characterisation checklist and the known-defect list in
// test/README.md against the browser tests, as Playwright itself lists them
// (`playwright test --list` loads every spec without running one, so tags set on
// a describe block or in a title count exactly as they do in a run):
//
//  - every checklist row (C01–C18) has at least one test tagged with its ID;
//  - every open known defect (KDnn, or KDnnn past KD99) has at least one expected-fail test
//    (test.fail) tagged with its ID, and a fixed one has only normal tests;
//  - every expected-fail test is tagged with a listed known defect and carries a
//    `known-defect` annotation that says what is wrong;
//  - no test carries a C or KD ID that the README doesn't list.
//
// Run by `npm run lint`. Needs no browser: listing doesn't start one.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const README = 'test/README.md';
// Known defects passed KD99, so their numbers have two digits or three.
const ID = /^(?:C\d{2}|KD\d{2,3})$/;

const readme = fs.readFileSync(README, 'utf8');
const rows = [...readme.matchAll(/^\|\s*(C\d{2})\s*\|/gm)].map((m) => m[1]);
const defects = new Map(
    [...readme.matchAll(/^\|\s*(KD\d{2,3})\s*\|\s*(open|fixed\b[^|]*?)\s*\|/gm)].map((m) => [m[1], m[2]]),
);
const failures = [];
if (!rows.length) failures.push(`${README} lists no checklist rows (| C01 | …).`);
for (const dup of [...rows, ...defects.keys()].filter((id, i, all) => all.indexOf(id) !== i)) {
    failures.push(`${README} lists ${dup} more than once.`);
}

// Let Playwright list every test as JSON.
const require = createRequire(import.meta.url);
const cli = path.join(path.dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-tags-')), 'list.json');
try {
    execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json'], {
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: out, SEESONG_BROWSERS: '' },
        stdio: ['ignore', 'ignore', 'inherit'],
    });
} catch (e) {
    if (!fs.existsSync(out)) throw e;
}
const report = JSON.parse(fs.readFileSync(out, 'utf8'));
fs.rmSync(path.dirname(out), { recursive: true, force: true });
for (const e of report.errors || []) failures.push(`Playwright could not load a spec: ${e.message}`);

/** Every test in the chromium project: its full title, tags, expected status and annotations. */
const tests = [];
(function walk(suites, trail) {
    for (const s of suites || []) {
        const here = s.title && !s.title.endsWith('.ts') ? [...trail, s.title] : trail;
        for (const spec of s.specs || []) {
            for (const t of spec.tests) {
                if (t.projectName !== 'chromium') continue;
                tests.push({
                    title: `${spec.file}:${spec.line} › ${[...here, spec.title].join(' › ')}`,
                    tags: new Set(spec.tags),
                    // Listing runs no test, so a declared `test.fail(title, details, body)`
                    // shows as a `fail` annotation; its expected status changes only in a run.
                    expectedFail: t.expectedStatus === 'failed' || (t.annotations || []).some((a) => a.type === 'fail'),
                    annotations: t.annotations || [],
                });
            }
        }
        walk(s.suites, here);
    }
})(report.suites, []);

const listed = new Set([...rows, ...defects.keys()]);
for (const t of tests) {
    for (const tag of t.tags) {
        if (ID.test(tag) && !listed.has(tag)) failures.push(`${t.title}: @${tag} is not listed in ${README}.`);
    }
    const kd = [...t.tags].filter((x) => x.startsWith('KD'));
    if (t.expectedFail) {
        if (!kd.length) failures.push(`${t.title}: an expected-fail test must carry the KD tag of a listed known defect.`);
        const note = t.annotations.find((a) => a.type === 'known-defect');
        if (!note || !String(note.description || '').trim()) {
            failures.push(`${t.title}: an expected-fail test needs a known-defect annotation saying what is wrong.`);
        }
    }
    for (const id of kd) {
        const status = defects.get(id);
        if (status === 'open' && !t.expectedFail) {
            failures.push(`${t.title}: ${id} is open, so its test must be expected to fail (test.fail).`);
        }
        if (status && status !== 'open' && t.expectedFail) {
            failures.push(`${t.title}: ${id} is ${status}, so its test must now pass (a normal test).`);
        }
    }
}
for (const id of rows) {
    if (!tests.some((t) => t.tags.has(id))) failures.push(`Checklist row ${id} has no test tagged @${id}.`);
}
for (const [id, status] of defects) {
    if (status === 'open' && !tests.some((t) => t.tags.has(id) && t.expectedFail)) {
        failures.push(`Known defect ${id} has no expected-fail test tagged @${id}.`);
    }
}

if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
}
console.log(`Tags: ${rows.length} checklist rows and ${defects.size} known defects, across ${tests.length} tests.`);
