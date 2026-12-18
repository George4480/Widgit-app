// The pictures undo keeps (docs/delivery-plan.md, slice B1: image keys, not data, in the undo history).
//
// An undo snapshot used to hold each custom picture as PNG text: a phone photo of 4000 by 3000 pixels came to about
// 38 MB in every snapshot (KD62). Now a snapshot holds a short reference, and this registry holds the picture itself,
// once, for as long as a snapshot refers to it: putting a snapshot back gives each tile the very picture it had, with
// nothing to decode.
//
// Pure: a picture is any object.

export class PictureRegistry<P extends object> {
    private readonly refs = new WeakMap<P, string>();
    private readonly byRef = new Map<string, P>();
    private next = 0;

    constructor(private readonly prefix = 'p') {}

    /** The reference for `picture`, the same every time it is asked; the picture is held until `retain` lets it go. */
    refOf(picture: P): string {
        let ref = this.refs.get(picture);
        if (ref === undefined) {
            ref = `${this.prefix}${++this.next}`;
            this.refs.set(picture, ref);
        }
        if (!this.byRef.has(ref)) this.byRef.set(ref, picture);
        return ref;
    }

    /** The picture a reference names, or undefined if it is not held. */
    get(ref: string): P | undefined {
        return this.byRef.get(ref);
    }

    /** Let go of every picture whose reference is not in `keep`. */
    retain(keep: ReadonlySet<string>): void {
        for (const ref of [...this.byRef.keys()]) if (!keep.has(ref)) this.byRef.delete(ref);
    }

    clear(): void {
        this.byRef.clear();
    }

    get size(): number {
        return this.byRef.size;
    }
}

/** Every picture reference a snapshot's text holds, written as `"<field>":"<ref>"`. */
export function refsIn(snapshot: string, field: string, into: Set<string> = new Set()): Set<string> {
    const pattern = new RegExp(`"${field}":"([^"\\\\]+)"`, 'g');
    for (const match of snapshot.matchAll(pattern)) into.add(match[1]);
    return into;
}
