// Reduce animation: one setting for this device, shared by Resources and See Song (the owner, 18 December: "Reduce
// animation", one setting per device; a See Song video can still be set to reduce animation on its own).
//
// Until a person chooses it here it follows the device's own setting (prefers-reduced-motion). Once chosen (the
// Resources switch, or See Song's Motion button) it is kept in this browser, on or off, whatever the device says.
// A See Song video carries its own choice (`styleConfig.reduceAnimation`): follow this device, always reduce, or never.
//
// What it changes is in each place that animates: src/exercises (Resources) and index.tsx (See Song's video and page).

/** Where the choice is kept in this browser: "on" or "off"; absent until a person chooses. */
export const REDUCE_ANIMATION_KEY = 'seesong.reduceAnimation';

/** A video's own choice: follow this device, always reduce animation, or never. Absent in a saved video means "device". */
export type VideoReduce = 'device' | 'on' | 'off';
export const VIDEO_REDUCE: readonly VideoReduce[] = ['device', 'on', 'off'];
export const isVideoReduce = (v: unknown): v is VideoReduce => v === 'device' || v === 'on' || v === 'off';

/** What a video does: its own choice if it has one, else what this device does. */
export function resolveReduce(video: unknown, device: boolean): boolean {
    return video === 'on' ? true : video === 'off' ? false : device;
}

const store = (): Storage | null => {
    try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
};

let query: MediaQueryList | null | undefined;
/** Whether the device asks for less motion (its own reduced-motion setting). Read live, from one query kept for the page. */
export function deviceAsks(): boolean {
    if (query === undefined) {
        try { query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null; } catch { query = null; }
    }
    return query?.matches ?? false;
}

let kept: boolean | null | undefined;
/** The choice kept in this browser: true (reduce), false (do not), or null if no one has chosen here. */
export function keptReduce(): boolean | null {
    if (kept === undefined) {
        let v: string | null = null;
        try { v = store()?.getItem(REDUCE_ANIMATION_KEY) ?? null; } catch { /* storage refused: nothing kept */ }
        kept = v === 'on' ? true : v === 'off' ? false : null;
    }
    return kept;
}

/** Whether animation is reduced on this device: the choice kept here, or else the device's own setting. */
export const reduceOnDevice = (): boolean => keptReduce() ?? deviceAsks();

/** Keep a choice in this browser (and use it at once). */
export function keepReduce(on: boolean): void {
    kept = on;
    try { store()?.setItem(REDUCE_ANIMATION_KEY, on ? 'on' : 'off'); } catch { /* private browsing: used now, not kept */ }
}

/** Where Resources keeps its teaching settings; before Reduce animation was this device's, its "Calm motion" was kept there. */
export const TEACHING_SETTINGS_KEY = 'seesong.exercise.settings';
const oldRecord = (): string | null => {
    try { return store()?.getItem(TEACHING_SETTINGS_KEY) ?? null; } catch { return null; }
};

/**
 * Carry over Resources' old "Calm motion" choice, once: if nothing is kept here yet and the old teaching-settings record
 * (its JSON text; read from this browser if not given) says calm on or off, that becomes this device's choice. Both
 * Resources and See Song call it as they open, so whichever opens first carries it over.
 */
export function carryOverCalm(record: string | null = oldRecord()): void {
    if (keptReduce() !== null || !record) return;
    try {
        const old = JSON.parse(record) as unknown;
        if (old !== null && typeof old === 'object' && typeof (old as { calm?: unknown }).calm === 'boolean') keepReduce((old as { calm: boolean }).calm);
    } catch { /* an unreadable record carries nothing over */ }
}

/** Read the kept choice again (another page of this site may have changed it), and for tests. */
export function forgetReduceCache(): void {
    kept = undefined;
    query = undefined;
}
