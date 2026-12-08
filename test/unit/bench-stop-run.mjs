// A run stopped the way the benchmark scripts are, for test/unit/bench-stop.test.ts:
// runMain from scripts/lib/builds.mjs around work that, after a stop signal,
// cleans up for a moment and fails, as a stopped step does. With the argument
// `server`, it first serves a build (the DIST folder, on PORT) and then never
// finishes cleaning up, so only a second signal ends it.
import { runMain, serve } from '../../scripts/lib/builds.mjs';

// Never outlive a failed test.
setTimeout(() => process.exit(9), 20_000);

await runMain(async () => {
    if (process.argv[2] === 'server') {
        const { url } = await serve(process.env.DIST, Number(process.env.PORT));
        console.log(`ready ${url}`);
        await new Promise(() => {});
    }
    await new Promise((_, reject) => {
        const stopped = () => setTimeout(() => reject(new Error('The step was stopped.')), 50);
        process.once('SIGINT', stopped);
        process.once('SIGTERM', stopped);
        console.log('ready');
    });
});
