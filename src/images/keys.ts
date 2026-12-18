// Image keys (docs/delivery-plan.md, slice B1): what a derivative is called in the cache. A key says which picture
// it is made from, which part of it, and at what size, so two tiles cut the same way from the same picture share one
// derivative, and a tile whose picture, place or size changes gets a new one.
//
// Pure.

export interface KeyBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * The key of a derivative made from `source` (a name from `PictureNames`): the part `box` of it (all of it when null),
 * drawn at `width` by `height`.
 */
export function derivativeKey(source: string, box: KeyBox | null, width: number, height: number): string {
    const part = box ? `${box.x},${box.y},${box.width},${box.height}` : '*';
    return `${source}|${part}|${width}x${height}`;
}

/** The name of the picture a key's derivative is made from. */
export function sourceOfKey(key: string): string {
    const bar = key.indexOf('|');
    return bar < 0 ? key : key.slice(0, bar);
}

/**
 * A name for each picture a derivative can be made from, by the picture itself: the same picture keeps its name for
 * as long as it lives, and another picture, even one with the same pixels, gets a name of its own. A picture that is
 * replaced therefore never shares a key with the one it replaced.
 */
export class PictureNames {
    private readonly names = new WeakMap<object, string>();
    private next = 0;

    constructor(private readonly prefix = 's') {}

    nameOf(picture: object): string {
        let name = this.names.get(picture);
        if (name === undefined) {
            name = `${this.prefix}${++this.next}`;
            this.names.set(picture, name);
        }
        return name;
    }

    /** The picture's name if it has one, without giving it one. */
    peek(picture: object): string | undefined {
        return this.names.get(picture);
    }
}
