// Test-mode builds of the app for side-by-side runs (npm run bench, npm run
// compare-frames): this working tree, or any git ref built in a temporary
// worktree. Each build is served by vite preview on its own port, so two builds
// can be measured alternately on the same machine.
//
// A ref's build must carry the test hook, so only refs from Release 0 on can be
// compared.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VITE = path.join(ROOT, 'node_modules/vite/bin/vite.js');
const PLAYWRIGHT = path.join(ROOT, 'node_modules/@playwright/test/cli.js');
const BUILDS = path.join(os.tmpdir(), 'seesong-builds');

const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function viteBuild(cwd, outDir) {
    execFileSync(process.execPath, [VITE, 'build', '--mode', 'test', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], {
        cwd, stdio: 'inherit',
    });
}

/** Fail early, and say why, when a build has no test hook to drive. */
function checkHook(dist, what) {
    const assets = path.join(dist, 'assets');
    const found = fs.existsSync(assets) && fs.readdirSync(assets)
        .filter((f) => f.endsWith('.js'))
        .some((f) => fs.readFileSync(path.join(assets, f), 'utf8').includes('__seesongTest'));
    if (!found) throw new Error(`${what} has no test hook (src/testing/hooks.ts): it predates Release 0 and can't be measured.`);
}

/** A short description of the working tree: its commit, and whether it has changes. */
export function describeWorkingTree() {
    const dirty = git(['status', '--porcelain', '--untracked-files=no']) !== '';
    return `working tree (${git(['rev-parse', '--short', 'HEAD'])}${dirty ? ' + changes' : ''})`;
}

/** The test-mode build of this working tree, in a temporary folder. */
export function buildWorkingTree() {
    const dist = path.join(BUILDS, 'working-tree');
    viteBuild(ROOT, dist);
    checkHook(dist, 'The working tree');
    return { label: describeWorkingTree(), dist };
}

/**
 * A git ref's test-mode build, made in a temporary worktree. Dependencies are
 * shared with this tree when the lockfiles match, and installed otherwise.
 */
export function buildRef(ref) {
    const sha = git(['rev-parse', '--verify', `${ref}^{commit}`]);
    const dir = path.join(BUILDS, sha.slice(0, 12));
    if (!fs.existsSync(path.join(dir, 'package.json'))) {
        fs.mkdirSync(BUILDS, { recursive: true });
        git(['worktree', 'add', '--detach', dir, sha]);
    }
    const modules = path.join(dir, 'node_modules');
    if (!fs.existsSync(modules)) {
        const lock = (d) => fs.readFileSync(path.join(d, 'package-lock.json'), 'utf8');
        if (lock(dir) === lock(ROOT)) fs.symlinkSync(path.join(ROOT, 'node_modules'), modules, 'dir');
        else execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' });
    }
    const dist = path.join(dir, 'dist-test');
    viteBuild(dir, dist);
    checkHook(dist, ref);
    return { label: `${ref} (${sha.slice(0, 7)})`, dist, worktree: dir };
}

/** Remove a worktree made by buildRef. */
export function removeWorktree(dir) {
    try {
        git(['worktree', 'remove', '--force', dir]);
    } catch (e) {
        console.warn(`Could not remove the worktree at ${dir}: ${e.message}`);
    }
}

/** Serve a build with vite preview on a port; resolves once it answers. */
export async function serve(dist, port) {
    const child = spawn(process.execPath, [VITE, 'preview', '--outDir', dist, '--port', String(port), '--strictPort', '--host', 'localhost'], {
        cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'],
    });
    const stop = () => { if (child.exitCode === null) child.kill(); };
    process.once('exit', stop);
    const url = `http://localhost:${port}`;
    for (let i = 0; i < 120; i++) {
        if (child.exitCode !== null) break;
        try {
            if ((await fetch(url)).ok) return { url, stop };
        } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 500));
    }
    stop();
    throw new Error(`vite preview did not start on port ${port}.`);
}

/** Run Playwright with the benchmark config against an already served build. */
export function runPlaywright(files, env) {
    execFileSync(process.execPath, [PLAYWRIGHT, 'test', '--config', 'playwright.bench.config.ts', '--trace', 'off', ...files], {
        cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env },
    });
}

/** The folder results go to: bench/results, or test/private/bench for private runs. */
export function resultsDir() {
    const dir = process.env.SEESONG_PRIVATE === '1'
        ? path.join(ROOT, 'test/private/bench')
        : path.join(ROOT, 'bench/results');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
