// A note drawn by itself, as the stave draws it (src/notation/stave-page.ts, noteIcon): on Notation's note-length tiles,
// and in Practise the pitch, where a crotchet says how long each pitch sounds. Decoration: what stands beside it says the
// same, so it is not read out.
import { noteIcon } from '../notation/stave-page';

const SVG = 'http://www.w3.org/2000/svg';

/** A note of `beats` beats, 1 to 4, in the middle of its own room; `alone` where no other note stands beside it to be level with. */
export function noteSvg(beats: number, alone = false): SVGSVGElement {
    const icon = noteIcon(beats, alone);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', icon.viewBox);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.dataset.kind = icon.kind;
    const head = document.createElementNS(SVG, 'path');
    head.setAttribute('d', icon.head);
    head.setAttribute('fill-rule', 'evenodd');
    svg.append(head);
    if (icon.stem) {
        const stem = document.createElementNS(SVG, 'rect');
        for (const [name, value] of Object.entries(icon.stem)) stem.setAttribute(name, String(value));
        svg.append(stem);
    }
    if (icon.dot) {
        const dot = document.createElementNS(SVG, 'circle');
        for (const [name, value] of Object.entries(icon.dot)) dot.setAttribute(name, String(value));
        svg.append(dot);
    }
    return svg;
}
