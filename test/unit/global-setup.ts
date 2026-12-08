import { ensureFixtures } from '../fixtures/generate.mjs';

/** Vitest global setup: the synthetic fixtures, made only if missing or stale. */
export default function setup() {
    ensureFixtures();
}
