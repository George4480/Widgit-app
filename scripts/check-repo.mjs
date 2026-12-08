#!/usr/bin/env node
// Repository checks run by `npm run lint`, so they run before every commit and in CI.
//
// 1. Nothing under test/private/ is tracked. That folder holds real boards and
//    songs for local runs only; it is git-ignored, and this check catches a file
//    added with `git add -f` or a changed ignore rule.
import { execFileSync } from 'node:child_process';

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

if (failures.length) {
    console.error(failures.join('\n\n'));
    process.exit(1);
}
