// Test-mode builds of the app for side-by-side runs (npm run bench, npm run
// compare-frames): this working tree, or any git ref built in a temporary
// worktree. Each build is served by vite preview on its own port, so two builds
// can be measured alternately on the same machine.
//
// Every run makes its own builds, each in a new temporary folder, and removes
// them when it ends, after a failure or Ctrl+C too. So two runs side by side
// never share a build, and no run reuses an earlier run's worktree or its
// dependencies. A run quit at once (a second Ctrl+C) leaves its folders behind
// and prints the commands that remove them. So does a run ended by a signal it
// doesn't handle (kill -9, or SIGHUP when its terminal closes), without a word:
// its folders are under seesong-builds in the system's temporary folder. Remove
// its worktree with git worktree remove --force <folder> (git worktree list
// shows it), and the rest with rm -r.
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

/**
 * Stopping a run. Ctrl+C, or SIGINT or SIGTERM sent to this process alone,
 * stops the step in progress: a build, an install or a Playwright run is sent
 * SIGINT, which Playwright takes as its own Ctrl+C. The callers' cleanup then
 * runs: the servers stop and the temporary builds and worktree are removed.
 * Then runMain ends the run by that same signal (endBySignal).
 * One Ctrl+C can arrive twice, from the terminal and passed on by npm, so a
 * repeat within a second counts as the same one. A later one quits at once: it
 * says how to remove what the run leaves behind, and ends the run by its own
 * signal.
 */
let stopSignal = null;
let stoppedAt = 0;
/** The child process of the step in progress. */
let step = null;
/** Each temporary folder not yet removed, with the command that removes it. */
const leftovers = new Map();
/** The stop function of each server still running. */
const running = new Set();
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        if (stopSignal) {
            if (Date.now() - stoppedAt < 1000) return;
            console.error(`Quitting at once.${leftoverText()}`);
            endBySignal(signal);
            return;
        }
        stopSignal = signal;
        stoppedAt = Date.now();
        console.error(`\n${signal}: stopping, then cleaning up (again to quit at once).`);
        step?.kill('SIGINT');
    });
}

/** The exit status a shell reports for a run ended by this signal: 128 plus its number. */
const exitCodeFor = (signal) => (signal === 'SIGTERM' ? 143 : 130);

/**
 * End the run by `signal` itself, as if it had no handler. A shell or npm then
 * sees a program stopped by that signal: it reports 130 (SIGINT) or 143
 * (SIGTERM), and a loop or list of commands that ran it stops too, as for any
 * program stopped by Ctrl+C. Exiting with code 130 instead would tell a shell
 * that the run had dealt with the Ctrl+C itself, and a loop would go on to its
 * next run. Servers still running are stopped first, because a run ended by a
 * signal skips the 'exit' listeners that would stop them.
 */
function endBySignal(signal) {
    for (const stop of [...running]) stop();
    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');
    process.kill(process.pid, signal);
    // Should the signal not end the process, end it as a shell would report it.
    setTimeout(() => process.exit(exitCodeFor(signal)), 500);
}

/** The commands that remove what the run leaves behind, if anything is left. */
function leftoverText() {
    return leftovers.size
        ? ` To remove what this run leaves behind:\n${[...leftovers.values()].map((c) => `  ${c}`).join('\n')}`
        : '';
}

/** Throws once a stop signal has been received. */
function checkStopped() {
    if (stopSignal) throw new Error(`Stopped by ${stopSignal}.`);
}

/**
 * Run a script's work, then end it as the scripts document. A stopped run,
 * once cleaned up, prints one line, not a stack trace, and ends by the signal
 * that stopped it; any other failure ends with 3. So exit code 1 means only
 * what a script makes it mean: a measure worse, or an export different.
 */
export async function runMain(work) {
    try {
        await work();
    } catch (e) {
        if (stopSignal) {
            console.error(`Stopped by ${stopSignal}.${leftoverText()}`);
            endBySignal(stopSignal);
            return;
        }
        console.error(e);
        process.exit(3);
    }
}

/**
 * Run one step as a child process without blocking, so that a stop signal is
 * acted on while it runs. Resolves when it exits with code 0; rejects when it
 * fails, or once a stop signal has been received.
 */
function run(what, command, args, options = {}) {
    checkStopped();
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { stdio: 'inherit', ...options });
        step = child;
        child.once('error', reject);
        child.once('exit', (code, signal) => {
            if (code === 0) resolve();
            else reject(new Error(`${what} ${signal ? `was stopped by ${signal}` : `exited with code ${code}`}.`));
        });
    }).finally(() => {
        step = null;
        checkStopped();
    });
}

/** Build with the Vite installed for that tree, so a ref is built as it was then. */
function viteBuild(cwd, outDir) {
    return run('vite build', process.execPath, [path.join(cwd, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'test', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], { cwd });
}

/** Fail early, and say why, when a build has no test hook to drive. */
function checkHook(dist, what) {
    const assets = path.join(dist, 'assets');
    const found = fs.existsSync(assets) && fs.readdirSync(assets)
        .filter((f) => f.endsWith('.js'))
        .some((f) => fs.readFileSync(path.join(assets, f), 'utf8').includes('__seesongTest'));
    if (!found) throw new Error(`${what} has no test hook (src/testing/hooks.ts): it predates Release 0 and can't be measured.`);
}

/** A new, empty folder under the builds folder. */
function newFolder(prefix) {
    fs.mkdirSync(BUILDS, { recursive: true });
    const dir = fs.mkdtempSync(path.join(BUILDS, prefix));
    leftovers.set(dir, `rm -r ${dir}`);
    return dir;
}

function removeFolder(dir) {
    fs.rmSync(dir, { recursive: true, force: true });
    leftovers.delete(dir);
}

/** A short description of the working tree: its commit, and whether it has changes. */
export function describeWorkingTree() {
    const dirty = git(['status', '--porcelain', '--untracked-files=no']) !== '';
    return `working tree (${git(['rev-parse', '--short', 'HEAD'])}${dirty ? ' + changes' : ''})`;
}

/**
 * The test-mode build of this working tree, in a new temporary folder. Its
 * label describes the tree as the build began.
 */
export async function buildWorkingTree() {
    const dist = newFolder('working-tree-');
    const remove = async () => removeFolder(dist);
    try {
        const label = describeWorkingTree();
        await viteBuild(ROOT, dist);
        checkHook(dist, 'The working tree');
        return { label, dist, remove };
    } catch (e) {
        await remove();
        throw e;
    }
}

/**
 * A git ref's test-mode build, made in a new temporary worktree. Its
 * node_modules is this tree's when the lockfiles match, and its own `npm ci`
 * otherwise; either way it is built with that node_modules' Vite.
 *
 * With `keep`, the worktree is kept for inspection, whether the run ends well,
 * fails (in the install or the build too) or is stopped: `remove` then says
 * where it is instead of removing it.
 */
export async function buildRef(ref, { keep = false } = {}) {
    const sha = git(['rev-parse', '--verify', `${ref}^{commit}`]);
    const dir = newFolder(`${sha.slice(0, 12)}-`);
    try {
        git(['worktree', 'add', '--detach', dir, sha]);
    } catch (e) {
        removeFolder(dir);
        throw e;
    }
    const removeCommand = `git worktree remove --force ${dir}`;
    leftovers.set(dir, removeCommand);
    const remove = keep
        ? async () => {
            leftovers.delete(dir);
            console.log(`\nKept ${ref}'s worktree at ${dir}. To remove it: ${removeCommand}`);
        }
        : () => removeWorktree(dir);
    try {
        const lock = (d) => fs.readFileSync(path.join(d, 'package-lock.json'), 'utf8');
        if (lock(dir) === lock(ROOT)) {
            fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
        } else {
            await run('npm ci', 'npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir });
        }
        const dist = path.join(dir, 'dist-test');
        await viteBuild(dir, dist);
        checkHook(dist, ref);
        return { label: `${ref} (${sha.slice(0, 7)})`, dist, worktree: dir, remove };
    } catch (e) {
        await remove();
        throw e;
    }
}

/**
 * Remove a worktree made by buildRef; resolves when git is done. Git removes a
 * linked node_modules as a link: the folder it points to is left alone. Git
 * runs in a process group of its own, so a second Ctrl+C at the terminal, which
 * quits this run at once, doesn't stop it half-way through the removal.
 */
export function removeWorktree(dir) {
    return new Promise((resolve) => {
        const failed = (why) => {
            console.warn(`Could not remove the worktree at ${dir} (${why}). To remove it: git worktree remove --force ${dir}`);
            resolve();
        };
        const child = spawn('git', ['worktree', 'remove', '--force', dir], { cwd: ROOT, detached: true, stdio: 'ignore' });
        child.once('error', (e) => failed(e.message));
        child.once('exit', (code, signal) => {
            if (code !== 0) return failed(signal ? `git was stopped by ${signal}` : `git exited with code ${code}`);
            leftovers.delete(dir);
            resolve();
        });
    });
}

/**
 * Where a build's app page is: /resource-creator/ for a build from 2026-12-15 on (its /seesong/ only sends a visitor
 * on), /seesong/ for one from before that, and / for an older build still, whose app was the site's root page. (The
 * root page of a newer build only sends visitors on, so it says nothing about which build it is.)
 */
export function appPathOf(dist) {
    if (fs.existsSync(path.join(dist, 'resource-creator', 'index.html'))) return '/resource-creator/';
    return fs.existsSync(path.join(dist, 'seesong', 'index.html')) ? '/seesong/' : '/';
}

/** The app path of each build served here, by its address: runPlaywright passes it on to the specs. */
const appPaths = new Map();

/**
 * Serve a build with vite preview on a port; resolves once that server answers
 * with this build's app page (its appPath). Refuses a port that something already
 * answers on (another run's server, or one left behind), which would otherwise be
 * measured in place of this build.
 */
export async function serve(dist, port) {
    const url = `http://localhost:${port}`;
    if (await fetch(url).then(() => true, () => false)) {
        throw new Error(`Something is already answering on ${url}. Stop it, then run this again.`);
    }
    const appPath = appPathOf(dist);
    const index = fs.readFileSync(path.join(dist, appPath.slice(1), 'index.html'), 'utf8');
    const child = spawn(process.execPath, [VITE, 'preview', '--outDir', dist, '--port', String(port), '--strictPort', '--host', 'localhost'], {
        cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'],
    });
    const stop = () => {
        running.delete(stop);
        if (child.exitCode === null) child.kill();
    };
    running.add(stop);
    process.once('exit', stop);
    for (let i = 0; i < 120 && !stopSignal; i++) {
        if (child.exitCode !== null) break;
        try {
            const res = await fetch(url + appPath);
            if (res.ok && (await res.text()) === index && child.exitCode === null) {
                appPaths.set(url, appPath);
                return { url, stop, appPath };
            }
        } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 500));
    }
    stop();
    checkStopped();
    throw new Error(`vite preview did not start serving ${dist} on port ${port}.`);
}

/**
 * Run Playwright with the benchmark config against an already served build. The
 * specs open the app at the path that build serves it at (SEESONG_APP_PATH,
 * read by openApp), taken from serve(), so a build from before the app moved to
 * /seesong/ is opened at / and a newer one at /seesong/.
 */
export function runPlaywright(files, env) {
    const appPath = appPaths.get(env.SEESONG_BENCH_URL);
    return run('Playwright', process.execPath, [PLAYWRIGHT, 'test', '--config', 'playwright.bench.config.ts', '--trace', 'off', ...files], {
        cwd: ROOT, env: { ...process.env, ...(appPath ? { SEESONG_APP_PATH: appPath } : {}), ...env },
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
