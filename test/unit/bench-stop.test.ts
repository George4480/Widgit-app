// How a stopped benchmark run ends (scripts/lib/builds.mjs): once cleaned up,
// by the signal that stopped it, so that a shell or npm running it stops too,
// as for any program stopped by Ctrl+C. An exit with code 130 would tell a
// shell that the run had dealt with the Ctrl+C itself, and a loop over runs
// would go on to the next one. The runs are test/unit/bench-stop-run.mjs.

import { spawn, spawnSync, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bench-stop-run.mjs');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Start a process. `ready` resolves with its first line that starts with
 * "ready"; `ended` resolves with how it ended, once its output has arrived.
 * Every wait is bounded: a server the process failed to stop would hold its
 * output open, and the test would otherwise wait for it until it timed out.
 */
function start(command: string, args: string[], options: SpawnOptions = {}) {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stderr!.on('data', (d) => { err += d; });
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
        child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    const closed = new Promise((resolve) => child.once('close', resolve));
    const ready = new Promise<string>((resolve, reject) => {
        child.stdout!.on('data', (d) => {
            out += d;
            const line = out.match(/^ready.*$/m);
            if (line) resolve(line[0]);
        });
        exited.then(() => sleep(500)).then(() => reject(new Error(`It ended before it was ready:\n${err}`)));
    });
    const ended = exited.then(async (how) => {
        await Promise.race([closed, sleep(2000)]);
        return how;
    });
    return { child, ready, ended, out: () => out, err: () => err };
}

/** A port that nothing listens on now. */
function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, 'localhost', () => {
            const { port } = server.address() as net.AddressInfo;
            server.close(() => resolve(port));
        });
    });
}

const answers = (url: string) => fetch(url).then(() => true, () => false);

describe('a stopped benchmark run', () => {
    it.each(['SIGINT', 'SIGTERM'] as const)('ends by %s, once cleaned up, with one line', async (signal) => {
        const run = start(process.execPath, [RUN]);
        await run.ready;
        run.child.kill(signal);
        expect(await run.ended).toEqual({ code: null, signal });
        expect(run.err()).toContain(`Stopped by ${signal}.`);
        expect(run.err(), 'no stack trace').not.toMatch(/^\s+at /m);
    });

    it('stops a shell loop that runs it, as Ctrl+C at a terminal does', async () => {
        // The loop and its runs in a process group of their own, as a terminal
        // sends Ctrl+C's SIGINT to every process of the command it runs.
        const loop = start('bash', ['-c', 'for i in 1 2; do "$0" "$1"; echo "after run $i"; done', process.execPath, RUN], { detached: true });
        try {
            await loop.ready;
            process.kill(-loop.child.pid!, 'SIGINT');
            expect(await loop.ended).toEqual({ code: null, signal: 'SIGINT' });
            expect(loop.out()).not.toContain('after run 1');
        } finally {
            try { process.kill(-loop.child.pid!, 'SIGKILL'); } catch { /* already gone */ }
        }
    });

    it('quits at once on a second signal, stopping its server first', async () => {
        const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-stop-test-'));
        fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>A stop test</title>\n');
        const run = start(process.execPath, [RUN, 'server'], { env: { ...process.env, DIST: dist, PORT: String(await freePort()) } });
        try {
            const url = (await run.ready).split(' ')[1];
            expect(await answers(url)).toBe(true);
            // Only to the run, not its server: a second Ctrl+C, more than a second after the first.
            run.child.kill('SIGINT');
            await sleep(1200);
            run.child.kill('SIGINT');
            expect(await run.ended).toEqual({ code: null, signal: 'SIGINT' });
            expect(run.err()).toContain('Quitting at once.');
            // A run ended by a signal skips its 'exit' listeners, so it must stop the server itself.
            let up = true;
            for (let i = 0; i < 50 && up; i++) {
                up = await answers(url);
                if (up) await sleep(100);
            }
            expect(up, `${url} still answers after the run ended`).toBe(false);
        } finally {
            spawnSync('pkill', ['-f', dist]);
            fs.rmSync(dist, { recursive: true, force: true });
        }
    });
});
