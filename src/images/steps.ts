// Picture steps (docs/delivery-plan.md, slice B2: sharper drawing): the sizes a tile's picture is made at, so that a
// video draws it from a picture at least as big as it is shown there, never one enlarged on the way.
//
// A tile's box on its page is its picture at step 1. A tile drawn bigger than that is drawn from a picture made again
// at the next step up, from whatever has more detail than the page: the board's PDF (drawn again at that size) or the
// tile's own picture (its original, kept as it was imported). Steps are few, so a tile drawn at slightly different
// sizes (the beat pulse, two modes) shares one picture rather than having one made at every size.
//
// Pure.

/** The steps, smallest first: a tile's box times each. */
export const PICTURE_STEPS: readonly number[] = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5, 6];

/** No picture is made with a side longer than this: a frame is at most 1920 wide, and the largest tile it draws is smaller. */
export const MAX_PICTURE_SIDE = 2048;

/** Steps compare with this much room, so a tile drawn at 2.0000001 times its box is still a step-2 picture. */
const SLACK = 1e-6;

/** The step a tile drawn at `scale` times its box needs: the smallest that is at least that big, else the largest. */
export function stepFor(scale: number): number {
    if (!(scale > 0)) return PICTURE_STEPS[0];
    for (const step of PICTURE_STEPS) if (step >= scale - SLACK) return step;
    return PICTURE_STEPS[PICTURE_STEPS.length - 1];
}

/** A picture's size at a step: its box times the step, in whole pixels, at least 1 by 1. */
export function sizeAtStep(width: number, height: number, step: number): { width: number; height: number } {
    return { width: Math.max(1, Math.round(width * step)), height: Math.max(1, Math.round(height * step)) };
}

/**
 * The largest step at most `step` that a picture of this box can be made at: no side longer than MAX_PICTURE_SIDE,
 * and no bigger than `limit` times its box (what its source holds: a picture enlarged on the way has nothing to add).
 * Never below step 1.
 */
export function capStep(step: number, width: number, height: number, limit = Infinity): number {
    const longest = Math.max(width, height, 1);
    const most = Math.min(limit, MAX_PICTURE_SIDE / longest);
    let capped = PICTURE_STEPS[0];
    for (const s of PICTURE_STEPS) if (s <= step + SLACK && s <= most + SLACK) capped = s;
    return capped;
}

/** The step below `step` (step 1 has none: it stays 1). */
export function stepBelow(step: number): number {
    let below = PICTURE_STEPS[0];
    for (const s of PICTURE_STEPS) if (s < step - SLACK) below = s;
    return below;
}

export interface PictureNeed {
    /** What names the picture, whatever its step. */
    readonly id: string;
    /** Its box: its size at step 1. */
    readonly width: number;
    readonly height: number;
    /** The step it is drawn at, at most. */
    readonly step: number;
}

/** Bytes a picture of this box holds at this step (4 per pixel). */
export function bytesAtStep(width: number, height: number, step: number): number {
    const size = sizeAtStep(width, height, step);
    return size.width * size.height * 4;
}

/**
 * The steps to make the pictures at so that, together, they hold no more than `budget` bytes. While over it, the
 * picture holding the most steps down once (the one named first, of two the same size), so a large tile loses detail
 * before a small one does, and no picture goes below step 1. `downsized` counts the pictures made below the step they
 * are drawn at: none, when they fit.
 */
export function planWithin(needs: readonly PictureNeed[], budget: number): { steps: Map<string, number>; downsized: number; bytes: number } {
    const steps = new Map<string, number>();
    const boxes = new Map<string, PictureNeed>();
    for (const need of needs) {
        const held = steps.get(need.id);
        if (held === undefined || need.step > held) steps.set(need.id, need.step);
        if (!boxes.has(need.id)) boxes.set(need.id, need);
    }
    const bytesOf = (id: string) => {
        const box = boxes.get(id)!;
        return bytesAtStep(box.width, box.height, steps.get(id)!);
    };
    let bytes = 0;
    for (const id of steps.keys()) bytes += bytesOf(id);
    const wanted = new Map(steps);
    const ids = [...steps.keys()].sort();
    while (bytes > budget) {
        let largest: string | null = null;
        let most = -1;
        for (const id of ids) {
            if (steps.get(id)! <= PICTURE_STEPS[0]) continue;
            const b = bytesOf(id);
            if (b > most) { most = b; largest = id; }
        }
        if (largest === null) break;
        bytes -= most;
        steps.set(largest, stepBelow(steps.get(largest)!));
        bytes += bytesOf(largest);
    }
    let downsized = 0;
    for (const [id, step] of steps) if (step < wanted.get(id)!) downsized++;
    return { steps, downsized, bytes };
}
