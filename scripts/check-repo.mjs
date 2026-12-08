#!/usr/bin/env node
// Repository checks, run by `npm run lint` locally and in CI. No commit hook runs
// them, so run `npm run lint` before committing.
//
// 1. Nothing under test/private/ is tracked. That folder holds real boards and
//    songs for local runs only; it is git-ignored, and this check catches a file
//    added with `git add -f` or a changed ignore rule.
// 2. Every pdf.js getDocument call passes isEvalSupported: false
//    (scripts/lib/pdf-eval-check.mjs), in app code, tests and scripts alike,
//    including files not yet committed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { unsafeGetDocumentCalls } from './lib/pdf-eval-check.mjs';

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
    : ['index.tsx', ...fs.readdirSync('src', { recursive: true }).map((f) => `src/${f}`)];
const unsafe = [];
for (const file of sources) {
    if (!/\.(?:[cm]?[jt]sx?)$/.test(file) || file.endsWith('.d.mts') || !fs.existsSync(file)) continue;
    for (const { line, message } of unsafeGetDocumentCalls(fs.readFileSync(file, 'utf8'))) {
        unsafe.push(`${file}:${line}: ${message}`);
    }
}
if (unsafe.length) {
    failures.push('pdf.js must open every document with isEvalSupported: false (CVE-2024-4367):\n  ' + unsafe.join('\n  '));
}

if (failures.length) {
    console.error(failures.join('\n\n'));
    process.exit(1);
}
