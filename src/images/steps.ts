// Picture sizes (docs/delivery-plan.md, slice B2: sharper drawing): the size a tile's picture is made at, so that a video
// draws it from a picture as big as it is shown there, never one enlarged on the way.
//
// A tile's box on its page is its picture at scale 1. A tile drawn bigger than that is drawn from a picture made again at
// the scale it is drawn (an export measures the largest each tile is drawn at, before its first frame), from whatever
// has more detail than the page: the board's PDF (drawn again at that size) or the tile's own picture (its original,
// kept as it was imported). Made at exactly the size it is drawn, it is copied to the frame pixel for pixel; drawn
// smaller (a tile coming next, say), it is scaled down. When a set of pictures would hold more than the budget allows,
// the largest are made smaller first, a step at a time (PICTURE_STEPS).
//
// Pure.

/** The scales a picture steps down through when its set is over the budget, smallest first. */
export const PICTURE_STEPS: readonly number[] = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5, 6];

/** No tile's picture is made with a side longer than this: a frame is at most 1920 wide, and the largest tile it draws is smaller. */
export const MAX_PICTURE_SIDE = 2048;

/** A page of a board in Follow the sheet is as wide as the frame and may be taller than it: its pictures may be this long. */
export const MAX_PAGE_SIDE = 4096;

/** Scales compare with this much room, so a tile drawn at 2.0000001 times its box is still drawn at 2. */
const SLACK = 1e-6;

/** A picture's size at a scale: its box times the scale, in whole pixels, at least 1 by 1. */
export function sizeAtScale(width: number, height: number, scale: number): { width: number; height: number } {
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The scale a picture of this box drawn at `scale` can be made at: no more than that, no side longer than `maxSide`
 * (MAX_PICTURE_SIDE unless given), and no more than `limit` times its box (what its source holds: a picture enlarged on
 * the way has nothing to add). Never below 1.
 */
export function capScale(scale: number, width: number, height: number, limit = Infinity, maxSide = MAX_PICTURE_SIDE): number {
    if (!(scale > 1)) return 1;
    const longest = Math.max(width, height, 1);
    return Math.max(1, Math.min(scale, limit, maxSide / longest));
}

/** The step below a scale: the largest of PICTURE_STEPS under it (1 has none: it stays 1). */
export function stepBelow(scale: number): number {
    let below = PICTURE_STEPS[0];
    for (const s of PICTURE_STEPS) if (s < scale - SLACK) below = s;
    return below;
}

export interface PictureNeed {
    /** What names the picture, whatever its size. */
    readonly id: string;
    /** Its box: its size at scale 1. */
    readonly width: number;
    readonly height: number;
    /** The scale it is drawn at, at most. */
    readonly scale: number;
}

/** Bytes a picture of this box holds at this scale (4 per pixel). */
export function bytesAtScale(width: number, height: number, scale: number): number {
    const size = sizeAtScale(width, height, scale);
    return size.width * size.height * 4;
}

/**
 * The scales to make the pictures at so that, together, they hold no more than `budget` bytes. A picture drawn at two
 * scales is made once, at the larger. While over the budget, the picture holding the most steps down once (the one
 * named first, of two the same size), so a large tile loses detail before a small one does, and none goes below 1.
 * `downsized` counts the pictures made smaller than they are drawn: none, when they fit.
 */
export function planWithin(needs: readonly PictureNeed[], budget: number): { scales: Map<string, number>; downsized: number; bytes: number } {
    const scales = new Map<string, number>();
    const boxes = new Map<string, PictureNeed>();
    for (const need of needs) {
        const held = scales.get(need.id);
        if (held === undefined || need.scale > held) scales.set(need.id, need.scale);
        if (!boxes.has(need.id)) boxes.set(need.id, need);
    }
    const bytesOf = (id: string) => {
        const box = boxes.get(id)!;
        return bytesAtScale(box.width, box.height, scales.get(id)!);
    };
    let bytes = 0;
    for (const id of scales.keys()) bytes += bytesOf(id);
    const wanted = new Map(scales);
    const ids = [...scales.keys()].sort();
    while (bytes > budget) {
        let largest: string | null = null;
        let most = -1;
        for (const id of ids) {
            if (scales.get(id)! <= PICTURE_STEPS[0]) continue;
            const b = bytesOf(id);
            if (b > most) { most = b; largest = id; }
        }
        if (largest === null) break;
        bytes -= most;
        scales.set(largest, stepBelow(scales.get(largest)!));
        bytes += bytesOf(largest);
    }
    let downsized = 0;
    for (const [id, scale] of scales) if (scale < wanted.get(id)!) downsized++;
    return { scales, downsized, bytes };
}
