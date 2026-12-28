// A 2D context that records what is drawn on it, for the tests of the lanes' drawing (test/unit/lanes-draw.test.ts, a
// tune's three lanes; test/unit/lanes-parts.test.ts, the lanes of a piece of several parts). Node has no canvas: the
// tests read the calls a drawing made, each with the state it was made in and the path drawn so far.

export interface PathOp { readonly op: string; readonly args: readonly number[] }
export interface Call { readonly name: string; readonly args: readonly unknown[]; readonly state: Readonly<Record<string, unknown>>; readonly path: readonly PathOp[] }
const PATH_OPS = new Set(['moveTo', 'lineTo', 'rect', 'roundRect', 'arc', 'ellipse', 'quadraticCurveTo', 'closePath']);
export const START: Readonly<Record<string, unknown>> = {
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineDash: [],
    // The clips in force, each the path it was cut to, the last the innermost: lifted by restore, as a context's are.
    clips: [],
};

/** How far a word's letters stand above the context's baseline, as a share of its font size, as the recorder measures them. */
export const ASCENT: Readonly<Record<string, number>> = { alphabetic: 0.7, middle: 0.35, top: 0 };

/**
 * A 2D context that records each call with the state it was made in and the path drawn so far, starting from START and
 * `from`; text is `letter` of its font size a letter, and its letters stand ASCENT of it above the baseline the context has.
 */
export function recorder(canvas: unknown = { name: 'frame' }, from: Readonly<Record<string, unknown>> = {}, letter = 0.55) {
    const calls: Call[] = [];
    let state: Record<string, unknown> = { ...START, ...from };
    const stack: Record<string, unknown>[] = [];
    let path: PathOp[] = [];
    let unmatched = 0;
    const fontPx = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
    const ctx = new Proxy({}, {
        get(_, name: string) {
            if (name in state) return state[name];
            if (name === 'canvas') return canvas;
            if (name === 'measureText') return (text: string) => ({ width: text.length * fontPx() * letter, actualBoundingBoxAscent: fontPx() * ASCENT[String(state.textBaseline)] });
            return (...args: unknown[]) => {
                if (name === 'save') stack.push({ ...state });
                else if (name === 'restore') {
                    const s = stack.pop();
                    if (s) state = s;
                    else unmatched++;
                } else if (name === 'beginPath') path = [];
                else if (name === 'clip') state.clips = [...(state.clips as PathOp[][]), [...path]];
                else if (name === 'setLineDash') state.lineDash = [...(args[0] as number[])];
                else if (PATH_OPS.has(name)) path.push({ op: name, args: args as number[] });
                calls.push({ name, args, state: { ...state }, path: [...path] });
            };
        },
        set(_, name: string, value) {
            state[name] = value;
            return true;
        },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, open: () => stack.length, unmatched: () => unmatched, state: () => state };
}
