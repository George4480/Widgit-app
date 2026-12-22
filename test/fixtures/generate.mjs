#!/usr/bin/env node
// Synthetic reference fixtures: symbol boards (PDF and PNG) and songs (WAV).
//
// Everything is drawn or synthesised here from fixed numbers, with small built-in
// writers (no jsPDF, no canvas, no compression library), so:
//   - two runs give byte-identical files, on any machine;
//   - fixture bytes never change when the app's own dependencies change.
// Nothing here comes from a real songboard or a real song.
//
// Output goes to test/fixtures/out/ (git-ignored), with manifest.json listing
// every file's SHA-256 and the facts tests rely on: each board's tiles and words,
// and each song's word onsets.
//
//   node test/fixtures/generate.mjs          regenerate if the generator changed
//   node test/fixtures/generate.mjs --force  regenerate everything

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeWav } from '../../src/audio/wav.mjs';

const SELF = fileURLToPath(import.meta.url);
// The one WAV writer, shared with the app. Part of what the output depends on, so a change to it regenerates.
const WAV_WRITER = fileURLToPath(new URL('../../src/audio/wav.mjs', import.meta.url));
const HERE = path.dirname(SELF);
export const OUT_DIR = path.join(HERE, 'out');
const GENERATOR_VERSION = 1;

// ---------------------------------------------------------------- utilities

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Seeded PRNG (mulberry32), so "random" choices are the same on every run. */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function adler32(buf) {
    let a = 1, b = 0;
    for (let i = 0; i < buf.length; i++) {
        a = (a + buf[i]) % 65521;
        b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
}
/** A zlib stream of stored (uncompressed) deflate blocks: valid, and the same bytes everywhere. */
function zlibStored(data) {
    const parts = [Buffer.from([0x78, 0x01])];
    const BLOCK = 65535;
    for (let off = 0; off < data.length || off === 0; off += BLOCK) {
        const chunk = data.subarray(off, Math.min(data.length, off + BLOCK));
        const last = off + BLOCK >= data.length ? 1 : 0;
        const head = Buffer.alloc(5);
        head[0] = last;
        head.writeUInt16LE(chunk.length, 1);
        head.writeUInt16LE(~chunk.length & 0xffff, 3);
        parts.push(head, chunk);
        if (data.length === 0) break;
    }
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(adler32(data));
    parts.push(tail);
    return Buffer.concat(parts);
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

// ---------------------------------------------------------------- content

/** Okabe–Ito colours, distinguishable with common colour-vision differences. */
const COLOURS = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#000000'];
const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'star', 'plus', 'house', 'ring', 'bars', 'arrow'];
/** Synthetic words. None of them come from a real songboard. */
const WORDS = [
    'sun', 'boat', 'tree', 'fish', 'star', 'moon', 'bell', 'rain', 'cat', 'dog',
    'hat', 'ship', 'frog', 'kite', 'cake', 'duck', 'bird', 'lamp', 'drum', 'rock',
    'sock', 'milk', 'nest', 'jump', 'clap', 'sing', 'stop', 'slow', 'fast', 'up',
    'down', 'red', 'blue', 'green', 'big', 'small', 'one', 'two', 'three', 'four',
    'five', 'six', 'hill', 'road', 'wind', 'snow', 'leaf', 'seed', 'pond', 'shell',
];

/** One tile's picture: a shape and a colour, or an embedded raster picture. */
function picture(index, variant = 0) {
    const raster = variant === 0 && index % 7 === 3;   // a few tiles carry a small raster picture
    return {
        shape: SHAPES[(index * 3 + variant * 5) % SHAPES.length],
        colour: COLOURS[(index + variant * 3) % COLOURS.length],
        raster,
    };
}

// ---------------------------------------------------------------- PDF writer

/**
 * Standard Helvetica advance widths (1/1000 em) for the characters the boards use,
 * from the font's published metrics, so words can be centred.
 */
const HELVETICA = {
    ' ': 278, a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222,
    k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556,
    v: 500, w: 722, x: 500, y: 500, z: 500,
};
const textWidth = (s, size) => [...s].reduce((w, ch) => w + (HELVETICA[ch] ?? 556), 0) * size / 1000;

const num = (v) => {
    const r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, '');
};

/** Vector path operators for a shape centred at (cx, cy) with radius r (PDF units, y up). */
function shapeOps(shape, cx, cy, r) {
    const K = 0.5523;
    const circle = (x, y, rr) => [
        `${num(x + rr)} ${num(y)} m`,
        `${num(x + rr)} ${num(y + rr * K)} ${num(x + rr * K)} ${num(y + rr)} ${num(x)} ${num(y + rr)} c`,
        `${num(x - rr * K)} ${num(y + rr)} ${num(x - rr)} ${num(y + rr * K)} ${num(x - rr)} ${num(y)} c`,
        `${num(x - rr)} ${num(y - rr * K)} ${num(x - rr * K)} ${num(y - rr)} ${num(x)} ${num(y - rr)} c`,
        `${num(x + rr * K)} ${num(y - rr)} ${num(x + rr)} ${num(y - rr * K)} ${num(x + rr)} ${num(y)} c`,
    ].join('\n');
    const poly = (pts) => pts.map(([x, y], i) => `${num(x)} ${num(y)} ${i ? 'l' : 'm'}`).join('\n') + '\nh';
    switch (shape) {
        case 'circle': return circle(cx, cy, r) + '\nf';
        case 'ring': return circle(cx, cy, r) + '\n' + circle(cx, cy, r * 0.55) + '\nf*';
        case 'square': return `${num(cx - r)} ${num(cy - r)} ${num(2 * r)} ${num(2 * r)} re f`;
        case 'triangle': return poly([[cx, cy + r], [cx + r, cy - r * 0.8], [cx - r, cy - r * 0.8]]) + '\nf';
        case 'diamond': return poly([[cx, cy + r], [cx + r, cy], [cx, cy - r], [cx - r, cy]]) + '\nf';
        case 'star': {
            const pts = [];
            for (let i = 0; i < 10; i++) {
                const a = Math.PI / 2 + (i * Math.PI) / 5;
                const rr = i % 2 ? r * 0.42 : r;
                pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
            }
            return poly(pts) + '\nf';
        }
        case 'plus': {
            const t = r * 0.34;
            return `${num(cx - r)} ${num(cy - t)} ${num(2 * r)} ${num(2 * t)} re ${num(cx - t)} ${num(cy - r)} ${num(2 * t)} ${num(2 * r)} re f`;
        }
        case 'house':
            return poly([[cx - r * 0.8, cy - r], [cx + r * 0.8, cy - r], [cx + r * 0.8, cy + r * 0.1],
                [cx, cy + r], [cx - r * 0.8, cy + r * 0.1]]) + '\nf';
        case 'bars': {
            const w = r * 0.4;
            return [0, 1, 2].map((i) => {
                const h = r * (0.8 + i * 0.6);
                return `${num(cx - r + i * w * 1.25)} ${num(cy - r)} ${num(w)} ${num(h)} re`;
            }).join(' ') + ' f';
        }
        case 'arrow':
            return poly([[cx - r, cy - r * 0.25], [cx + r * 0.2, cy - r * 0.25], [cx + r * 0.2, cy - r * 0.7],
                [cx + r, cy], [cx + r * 0.2, cy + r * 0.7], [cx + r * 0.2, cy + r * 0.25], [cx - r, cy + r * 0.25]]) + '\nf';
        default: throw new Error(`unknown shape ${shape}`);
    }
}

/** A 24x24 RGB picture: concentric colour bands, like a small embedded symbol image. */
function rasterPicture(seed) {
    const size = 24;
    const rand = rng(seed);
    const a = hex(COLOURS[Math.floor(rand() * 7)]);
    const b = hex(COLOURS[Math.floor(rand() * 7)]);
    const px = Buffer.alloc(size * size * 3);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const d = Math.max(Math.abs(x - 11.5), Math.abs(y - 11.5));
            const c = Math.floor(d / 3) % 2 ? a : b;
            px.set(c, (y * size + x) * 3);
        }
    }
    return { size, px };
}

const A4 = { w: 595.28, h: 841.89 };
/** A 16:9 slide, 13.33 x 7.5 inches: the page a slide made in a presentation program is saved as. Landscape, and not A4. */
const SLIDE = { w: 960, h: 540 };

/**
 * A board page layout: a grid of bordered tiles, each a picture above its word.
 * `blank` lists cell indices left as empty frames (board positions with nothing in them).
 */
function gridLayout(page, cols, rows, { margin = 36, gap = 14, blank = [] } = {}) {
    const tileW = (page.w - 2 * margin - (cols - 1) * gap) / cols;
    const tileH = Math.min((page.h - 2 * margin - (rows - 1) * gap) / rows, tileW * 1.3);
    const top = (page.h - (rows * tileH + (rows - 1) * gap)) / 2;
    const cells = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const i = r * cols + c;
            cells.push({
                x: margin + c * (tileW + gap),
                y: top + r * (tileH + gap),            // from the top of the page
                w: tileW, h: tileH, blank: blank.includes(i),
            });
        }
    }
    return cells;
}

/**
 * Write a PDF: pages of tiles. Returns the bytes.
 *
 * A page is `{ size, tiles }`, a board drawn on a `size` sheet whose corner is the
 * sheet's top left. By default the file says the page is exactly that sheet
 * (MediaBox [0 0 w h]). A page may also carry
 *   media   the MediaBox [x0 y0 x1 y1]; the board is drawn from its lower left
 *           corner, so a box that doesn't start at (0, 0) moves the drawing too;
 *   crop    a CropBox [x0 y0 x1 y1], the page area a viewer shows (so anything
 *           outside it is hidden, though it is in the file);
 *   rotate  /Rotate: 90, 180 or 270 degrees clockwise;
 *   paper   { colour, bleed }: the sheet filled with a colour before the board is drawn, running `bleed` points
 *           past the sheet on every side (0: to its edges exactly), as a background a designer lets run off the page.
 * A page without those writes the same bytes as before they existed.
 */
function writeBoardPdf(pages) {
    const objects = [];          // index = object number - 1
    const add = (body) => { objects.push(body); return objects.length; };
    const catalogId = add(null);
    const pagesId = add(null);
    const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const pageIds = [];
    for (const page of pages) {
        const images = [];
        const ops = [];
        if (page.paper) {
            const b = page.paper.bleed;
            ops.push(`q ${hex(page.paper.colour).map((v) => num(v / 255)).join(' ')} rg ${num(-b)} ${num(-b)} ${num(page.size.w + 2 * b)} ${num(page.size.h + 2 * b)} re f Q`);
        }
        for (const tile of page.tiles) {
            const yb = page.size.h - tile.y - tile.h;            // bottom edge, PDF y-up
            ops.push(`q 2.5 w ${hex(tile.border).map((v) => num(v / 255)).join(' ')} RG ${num(tile.x)} ${num(yb)} ${num(tile.w)} ${num(tile.h)} re S Q`);
            if (tile.blank) continue;
            const wordBand = tile.h * 0.28;
            const cx = tile.x + tile.w / 2;
            const cy = yb + wordBand + (tile.h - wordBand) / 2;
            const r = Math.min(tile.w, tile.h - wordBand) * 0.3;
            if (tile.picture.raster) {
                const im = rasterPicture(tile.seed);
                const name = `Im${images.length}`;
                images.push({ name, im });
                const s = r * 2;
                ops.push(`q ${num(s)} 0 0 ${num(s)} ${num(cx - r)} ${num(cy - r)} cm /${name} Do Q`);
            } else {
                ops.push(`q ${hex(tile.picture.colour).map((v) => num(v / 255)).join(' ')} rg`);
                ops.push(shapeOps(tile.picture.shape, cx, cy, r));
                ops.push('Q');
            }
            const size = Math.min(22, tile.w / 5);
            const tw = textWidth(tile.word, size);
            ops.push(`BT 0 g /F1 ${num(size)} Tf ${num(cx - tw / 2)} ${num(yb + wordBand * 0.35)} Td (${tile.word}) Tj ET`);
        }
        const media = page.media ?? [0, 0, page.size.w, page.size.h];
        const body = ops.join('\n') + '\n';
        // A MediaBox that doesn't start at (0, 0): draw the board from its corner.
        const content = Buffer.from(media[0] || media[1]
            ? `q 1 0 0 1 ${num(media[0])} ${num(media[1])} cm\n${body}Q\n` : body, 'latin1');
        const contentId = add({ dict: `<< /Length ${content.length} >>`, stream: content });
        const xobjects = images.map(({ name, im }) => {
            const id = add({
                dict: `<< /Type /XObject /Subtype /Image /Width ${im.size} /Height ${im.size} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${im.px.length} >>`,
                stream: im.px,
            });
            return `/${name} ${id} 0 R`;
        });
        const resources = `<< /Font << /F1 ${fontId} 0 R >>${xobjects.length ? ` /XObject << ${xobjects.join(' ')} >>` : ''} >>`;
        const boxes = `/MediaBox [${media.map(num).join(' ')}]`
            + (page.crop ? ` /CropBox [${page.crop.map(num).join(' ')}]` : '')
            + (page.rotate ? ` /Rotate ${page.rotate}` : '');
        pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R ${boxes} /Resources ${resources} /Contents ${contentId} 0 R >>`));
    }
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    const chunks = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    let offset = chunks[0].length;
    const offsets = [];
    objects.forEach((obj, i) => {
        offsets.push(offset);
        const head = Buffer.from(`${i + 1} 0 obj\n`, 'latin1');
        const body = typeof obj === 'string'
            ? Buffer.from(obj + '\n', 'latin1')
            : Buffer.concat([Buffer.from(obj.dict + '\nstream\n', 'latin1'), obj.stream, Buffer.from('\nendstream\n', 'latin1')]);
        const tail = Buffer.from('endobj\n', 'latin1');
        chunks.push(head, body, tail);
        offset += head.length + body.length + tail.length;
    });
    const xref = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n',
        ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    chunks.push(Buffer.from(xref + `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${offset}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(chunks);
}

// ---------------------------------------------------------------- PNG writer

/** A 5x7 bitmap font (capitals, digits and space) for the image-board pages. */
const FONT = {
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
    C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
    D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
    E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
    F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
    G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
    K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
    N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
    O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
    U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
    W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
    X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
    Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
    Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
    '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
    '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
    '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
    '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
    '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
    '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
    '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
    '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
    '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
    ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};
for (const [k, rows] of Object.entries(FONT)) {
    if (rows.length !== 7 || rows.some((r) => r.length !== 5)) throw new Error(`glyph ${k} is not 5 x 7`);
}

/** An indexed-colour raster with a few drawing operations. */
class Raster {
    constructor(w, h, palette) {
        this.w = w; this.h = h; this.palette = palette;
        this.px = new Uint8Array(w * h);           // index 0 = page background
    }
    colour(c) {
        const i = this.palette.indexOf(c);
        if (i < 0) throw new Error(`colour ${c} not in palette`);
        return i;
    }
    fillRect(x, y, w, h, c) {
        const ci = this.colour(c);
        const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h));
        for (let yy = y0; yy < y1; yy++) this.px.fill(ci, yy * this.w + x0, yy * this.w + x1);
    }
    strokeRect(x, y, w, h, t, c) {
        this.fillRect(x, y, w, t, c);
        this.fillRect(x, y + h - t, w, t, c);
        this.fillRect(x, y, t, h, c);
        this.fillRect(x + w - t, y, t, h, c);
    }
    /** Even-odd scanline fill of one or more closed polygons. */
    fillPolygons(polys, c) {
        const ci = this.colour(c);
        const ys = polys.flat().map((p) => p[1]);
        const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(this.h - 1, Math.ceil(Math.max(...ys)));
        for (let y = y0; y <= y1; y++) {
            const sy = y + 0.5;
            const xs = [];
            for (const poly of polys) {
                for (let i = 0; i < poly.length; i++) {
                    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
                    if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
                }
            }
            xs.sort((a, b) => a - b);
            for (let i = 0; i + 1 < xs.length; i += 2) {
                const xa = Math.max(0, Math.round(xs[i])), xb = Math.min(this.w, Math.round(xs[i + 1]));
                if (xb > xa) this.px.fill(ci, y * this.w + xa, y * this.w + xb);
            }
        }
    }
    text(str, cx, top, scale, c) {
        const ci = this.colour(c);
        const w = str.length * 6 * scale - scale;
        let x = Math.round(cx - w / 2);
        for (const ch of str) {
            const g = FONT[ch] || FONT[' '];
            for (let gy = 0; gy < 7; gy++) {
                for (let gx = 0; gx < 5; gx++) {
                    if (g[gy][gx] !== '#') continue;
                    for (let sy = 0; sy < scale; sy++) {
                        const yy = Math.round(top) + gy * scale + sy;
                        if (yy < 0 || yy >= this.h) continue;
                        const xs = x + gx * scale;
                        this.px.fill(ci, yy * this.w + Math.max(0, xs), yy * this.w + Math.min(this.w, xs + scale));
                    }
                }
            }
            x += 6 * scale;
        }
    }
}

function polygonsFor(shape, cx, cy, r) {
    const circle = (x, y, rr, n = 48) => Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 2 * Math.PI;
        return [x + rr * Math.cos(a), y + rr * Math.sin(a)];
    });
    // Raster y grows downwards, so "up" is -r.
    switch (shape) {
        case 'circle': return [circle(cx, cy, r)];
        case 'ring': return [circle(cx, cy, r), circle(cx, cy, r * 0.55)];
        case 'square': return [[[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]];
        case 'triangle': return [[[cx, cy - r], [cx + r, cy + r * 0.8], [cx - r, cy + r * 0.8]]];
        case 'diamond': return [[[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]];
        case 'star': return [Array.from({ length: 10 }, (_, i) => {
            const a = -Math.PI / 2 + (i * Math.PI) / 5;
            const rr = i % 2 ? r * 0.42 : r;
            return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
        })];
        case 'plus': {
            const t = r * 0.34;
            return [[[cx - r, cy - t], [cx + r, cy - t], [cx + r, cy + t], [cx - r, cy + t]],
                [[cx - t, cy - r], [cx + t, cy - r], [cx + t, cy - t], [cx - t, cy - t]],
                [[cx - t, cy + t], [cx + t, cy + t], [cx + t, cy + r], [cx - t, cy + r]]];
        }
        case 'house': return [[[cx - r * 0.8, cy + r], [cx + r * 0.8, cy + r], [cx + r * 0.8, cy - r * 0.1], [cx, cy - r], [cx - r * 0.8, cy - r * 0.1]]];
        case 'bars': {
            const w = r * 0.4;
            return [0, 1, 2].map((i) => {
                const h = r * (0.8 + i * 0.6), x = cx - r + i * w * 1.25;
                return [[x, cy + r - h], [x + w, cy + r - h], [x + w, cy + r], [x, cy + r]];
            });
        }
        case 'arrow': return [[[cx - r, cy + r * 0.25], [cx + r * 0.2, cy + r * 0.25], [cx + r * 0.2, cy + r * 0.7],
            [cx + r, cy], [cx + r * 0.2, cy - r * 0.7], [cx + r * 0.2, cy - r * 0.25], [cx - r, cy - r * 0.25]]];
        default: throw new Error(`unknown shape ${shape}`);
    }
}

function writePng(raster) {
    const { w, h, px, palette } = raster;
    const rows = Buffer.alloc((w + 1) * h);
    for (let y = 0; y < h; y++) {
        rows[y * (w + 1)] = 0;                                   // filter: none
        rows.set(px.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
    }
    const chunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(td));
        return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;   // 8-bit indexed
    const plte = Buffer.from(palette.flatMap(hex));
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('IDAT', zlibStored(rows)), chunk('IEND', Buffer.alloc(0)),
    ]);
}

// ---------------------------------------------------------------- boards

const BORDERS = ['#333333', '#0072B2', '#009E73', '#D55E00'];

/** Fill a layout with words and pictures, starting at word `first`. */
function populate(cells, first, variant = 0, borderBy = 'row', cols = 4) {
    let k = first;
    return cells.map((cell, i) => {
        const border = BORDERS[(borderBy === 'row' ? Math.floor(i / cols) : i) % BORDERS.length];
        if (cell.blank) return { ...cell, border };
        const index = k++;
        return { ...cell, border, word: WORDS[index % WORDS.length], picture: picture(index, variant), seed: 1000 + index };
    });
}

function boardSpecs() {
    const portrait = (cols, rows, opts) => gridLayout(A4, cols, rows, opts);
    const landscape = { w: A4.h, h: A4.w };
    return {
        'a4p-4x4': {
            description: 'A4 portrait, 4 x 4 tiles',
            pages: [{ size: A4, tiles: populate(portrait(4, 4), 0) }],
        },
        'a4l-6x3-blanks': {
            description: 'A4 landscape, 6 x 3 cells, three of them empty frames',
            pages: [{ size: landscape, tiles: populate(gridLayout(landscape, 6, 3, { blank: [4, 9, 17] }), 0, 0, 'row', 6) }],
        },
        'two-page': {
            description: 'Two A4 portrait pages, 3 x 3 tiles each',
            pages: [
                { size: A4, tiles: populate(portrait(3, 3), 0, 0, 'row', 3) },
                { size: A4, tiles: populate(portrait(3, 3), 9, 0, 'row', 3) },
            ],
        },
        'three-page-40': {
            description: 'Three A4 portrait pages, 16 + 16 + 8 tiles',
            pages: [
                { size: A4, tiles: populate(portrait(4, 4), 0) },
                { size: A4, tiles: populate(portrait(4, 4), 16) },
                { size: A4, tiles: populate(portrait(4, 2), 32) },
            ],
        },
        'a4p-4x4-alt': {
            description: 'The A4 portrait 4 x 4 layout and words with different pictures',
            pages: [{ size: A4, tiles: populate(portrait(4, 4), 0, 1) }],
        },
        'slide-16x9': {
            description: 'A 16:9 slide (960 x 540 pt), 4 x 2 tiles',
            pages: [{ size: SLIDE, tiles: populate(gridLayout(SLIDE, 4, 2), 0) }],
        },
    };
}

/**
 * PDFs whose page is not "a MediaBox at the origin, shown whole". The PDF page
 * reader, and every later change to which part of a page becomes the picture, is
 * tested on these. Each is the same 3 x 3 board on an A4 sheet, described to the
 * PDF differently:
 *   - the page area (CropBox) is inset from the sheet by 60 x 120 pt, so the outer
 *     tiles are cut and some artwork is in the file but outside the page;
 *   - the page is rotated (/Rotate) by 90, 180 or 270 degrees;
 *   - the MediaBox starts at (100, 200), not (0, 0);
 *   - the page area starts at (160, 320), not where the MediaBox does;
 *   - and the last two with a rotation.
 *
 * Four more are for looking round a page for the artwork outside it (src/runtime/pdf-sheet.ts):
 *   - only the top of the sheet cut off, so the artwork outside is above the page and nowhere else;
 *   - two pages, of which only the second is cut;
 *   - a page cut out of the middle of a sheet four times its width, so the artwork runs on past where it is looked for;
 *   - a large page cut out of a larger sheet, whose whole would be more than can be drawn.
 */
const AREA_INSET = { x: 60, y: 120 };
const AREA_ORIGIN = { x: 100, y: 200 };

function pageAreaSpecs() {
    const layout = () => populate(gridLayout(A4, 3, 3, { margin: 24, gap: 12 }), 0, 0, 'row', 3);
    const atOrigin = [0, 0, A4.w, A4.h];
    const away = [AREA_ORIGIN.x, AREA_ORIGIN.y, AREA_ORIGIN.x + A4.w, AREA_ORIGIN.y + A4.h];
    const inset = (m) => [m[0] + AREA_INSET.x, m[1] + AREA_INSET.y, m[2] - AREA_INSET.x, m[3] - AREA_INSET.y];
    const spec = (description, media, crop, rotate) => ({
        description,
        pages: [{ size: A4, media, crop, rotate, tiles: layout() }],
    });
    const onPaper = (description, bleed) => ({
        description,
        pages: [{ size: A4, media: atOrigin, tiles: layout(), paper: { colour: '#CFE8FF', bleed } }],
    });
    return {
        'crop-hides-art': spec('A4; the page area is inset 60 x 120 pt, so the outer tiles are cut', atOrigin, inset(atOrigin), 0),
        'rot90': spec('A4 turned 90 degrees clockwise', atOrigin, undefined, 90),
        'rot180': spec('A4 turned 180 degrees', atOrigin, undefined, 180),
        'rot270': spec('A4 turned 270 degrees clockwise', atOrigin, undefined, 270),
        'origin-offset': spec('A4 whose MediaBox starts at (100, 200)', away, undefined, 0),
        'crop-offset': spec('MediaBox from (100, 200); the page area is inset from it, so it starts at (160, 320)', away, inset(away), 0),
        'crop-offset-rot90': spec('crop-offset turned 90 degrees clockwise', away, inset(away), 90),
        'crop-offset-rot180': spec('crop-offset turned 180 degrees', away, inset(away), 180),
        'crop-offset-rot270': spec('crop-offset turned 270 degrees clockwise', away, inset(away), 270),
        'crop-top-only': spec('A4 with its top 120 pt cut off: the outer tiles of the top row are cut, and nothing else', atOrigin, [0, 0, A4.w, A4.h - AREA_INSET.y], 0),
        'crop-second-page': {
            description: 'Two A4 pages: the first shown whole, the second with the page area inset 60 x 120 pt',
            pages: [
                { size: A4, media: atOrigin, tiles: layout() },
                { size: A4, media: atOrigin, crop: inset(atOrigin), tiles: layout() },
            ],
        },
        // A coloured sheet with no page area of its own: the colour stops at the page's edge, runs a hair past it, or
        // runs well past it. Only the last is artwork outside the page.
        'paper-full': onPaper('A4 filled with a colour to its edges exactly: nothing is outside the page', 0),
        'paper-hairline': onPaper('A4 whose colour runs 1.5 pt past every edge, as a background drawn a hair too large', 1.5),
        'paper-bleed': onPaper('A4 whose colour runs 9 pt past every edge: a bleed, in a file that does not say so', 9),
        'crop-deep': squareSpec('A sheet 1200 pt square; the page area is the 300 pt in its middle, a quarter of its width', 1200, 450),
        'crop-large': squareSpec('A sheet 2400 pt square; the page area is inset 450 pt, so it is 1500 pt square', 2400, 450),
    };
}

/** The 3 x 3 board on a square sheet `side` points across, with the page area `inset` points in from every edge. */
function squareSpec(description, side, inset) {
    const size = { w: side, h: side };
    return {
        description,
        pages: [{
            size, media: [0, 0, side, side], crop: [inset, inset, side - inset, side - inset], rotate: 0,
            tiles: populate(gridLayout(size, 3, 3, { margin: 24, gap: 12 }), 0, 0, 'row', 3),
        }],
    };
}

/**
 * What the manifest says about one page-area page: the boxes, the page area pdf.js
 * reads (the CropBox clipped to the MediaBox), that area in the board's own frame
 * (top left, y down, from the MediaBox corner) and, for each tile, whether the
 * page area shows all of it, some of it or none.
 */
function pageAreaFacts(page) {
    const r2 = (box) => box.map((v) => +v.toFixed(2));      // as the file writes them (num)
    const media = r2(page.media);
    const crop = page.crop ? r2(page.crop) : null;
    const view = crop
        ? [Math.max(crop[0], media[0]), Math.max(crop[1], media[1]), Math.min(crop[2], media[2]), Math.min(crop[3], media[3])]
        : media;
    const area = [view[0] - media[0], page.size.h - (view[3] - media[1]), view[2] - media[0], page.size.h - (view[1] - media[1])];
    const shown = (t) => {
        const w = Math.min(t.x + t.w, area[2]) - Math.max(t.x, area[0]);
        const h = Math.min(t.y + t.h, area[3]) - Math.max(t.y, area[1]);
        if (w <= 0 || h <= 0) return 'none';
        return w >= t.w - 0.01 && h >= t.h - 0.01 ? 'all' : 'some';
    };
    return {
        width: page.size.w, height: page.size.h,
        media, crop, rotate: page.rotate ?? 0, view: r2(view),
        area: r2(area),
        ...(page.paper ? { paper: { colour: page.paper.colour, bleed: page.paper.bleed } } : {}),
        tiles: page.tiles.map((t) => ({
            x: +t.x.toFixed(2), y: +t.y.toFixed(2), w: +t.w.toFixed(2), h: +t.h.toFixed(2),
            word: t.blank ? null : t.word,
            picture: t.blank ? null : (t.picture.raster ? 'raster' : `${t.picture.shape} ${t.picture.colour}`),
            shown: shown(t),
        })),
    };
}

const IMAGE_PAGE = { w: 1000, h: 1414 };

function imageBoardPages() {
    const palette = ['#FFFFFF', '#000000', ...new Set([...COLOURS, ...BORDERS])];
    const pages = [];
    for (let p = 0; p < 3; p++) {
        const raster = new Raster(IMAGE_PAGE.w, IMAGE_PAGE.h, palette);
        const cells = populate(gridLayout(IMAGE_PAGE, 3, 3, { margin: 60, gap: 28 }), p * 9, 0, 'row', 3);
        for (const t of cells) {
            raster.strokeRect(t.x, t.y, t.w, t.h, 5, t.border);
            const wordBand = t.h * 0.28;
            const cx = t.x + t.w / 2;
            const cy = t.y + (t.h - wordBand) / 2;
            const r = Math.min(t.w, t.h - wordBand) * 0.3;
            raster.fillPolygons(polygonsFor(t.picture.shape, cx, cy, r), t.picture.colour);
            raster.text(t.word.toUpperCase(), cx, t.y + t.h - wordBand * 0.75, 5, '#000000');
        }
        pages.push({ raster, tiles: cells });
    }
    return pages;
}

/**
 * Stand-alone pictures, as a teacher would upload for one tile ("custom picture")
 * or, from Release 2, as a new picture. Square, with a shape no board tile uses.
 */
function pictures() {
    const palette = ['#FFFFFF', '#000000', ...COLOURS];
    const make = (shape, colour, ring) => {
        const r = new Raster(240, 240, palette);
        r.fillPolygons(polygonsFor(shape, 120, 120, 92), colour);
        if (ring) r.strokeRect(8, 8, 224, 224, 6, ring);
        return r;
    };
    return {
        'pictures/custom-1.png': make('star', '#CC79A7', '#000000'),
        'pictures/custom-2.png': make('ring', '#009E73', null),
    };
}

// ---------------------------------------------------------------- audio

/**
 * A synthetic song. The backing is chords plus a click on every beat (louder on
 * the first beat of a bar); the full track adds a "voice": a sung-note burst at
 * each word onset. Its pitch steps through an 8-note pentatonic cycle, so
 * neighbouring words differ and the pitch repeats every 8 words.
 */
const SONGS = {
    song8: { seconds: 8, bpm: 120, intro: 1.0, every: 1.5, words: 4, chords: 0 },
    song30: { seconds: 30, bpm: 120, intro: 2.0, every: 1.0, words: 26, chords: 0 },
    song180: { seconds: 180, bpm: 120, intro: 4.0, every: 2.8, words: 60, chords: 0 },
    other30: { seconds: 30, bpm: 100, intro: 1.2, every: 1.2, words: 22, chords: 1 },
};
export const onsetsOf = (song) => Array.from({ length: song.words }, (_, i) => +(song.intro + i * song.every).toFixed(3));

const PROGRESSIONS = [
    [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]],
    [[293.66, 369.99, 440.0], [246.94, 311.13, 369.99], [329.63, 415.3, 493.88], [220.0, 277.18, 329.63]],
];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];   // pentatonic steps for the voice

function backingAt(song, t) {
    if (t < 0 || t >= song.seconds) return 0;
    const beat = 60 / song.bpm;
    const bar = beat * 4;
    const chord = PROGRESSIONS[song.chords][Math.floor(t / bar) % 4];
    let v = 0;
    for (const f of chord) v += 0.06 * Math.sin(2 * Math.PI * f * t);
    const b = Math.floor(t / beat);
    const dt = t - b * beat;
    if (dt < 0.04) {
        const amp = b % 4 === 0 ? 0.42 : 0.26;
        v += amp * Math.exp(-dt / 0.006) * Math.sin(2 * Math.PI * 1800 * dt);
    }
    return v;
}

function voiceAt(song, t) {
    // Only the bursts that can still sound at t (each lasts 0.45 s).
    const last = Math.floor((t - song.intro) / song.every);
    let v = 0;
    for (let k = Math.max(0, last - 1); k <= Math.min(song.words - 1, last); k++) {
        const dt = t - (song.intro + k * song.every);
        if (dt < 0 || dt > 0.45) continue;
        const f = 392 * Math.pow(2, SCALE[k % SCALE.length] / 12);
        const env = Math.min(1, dt / 0.01) * Math.exp(-dt / 0.18);
        v += 0.3 * env * (Math.sin(2 * Math.PI * f * dt) + 0.3 * Math.sin(4 * Math.PI * f * dt));
    }
    return v;
}

/** Render `seconds` of mono 16-bit PCM from f(t) at `rate`, as a WAV file. */
function writeWav(seconds, rate, f) {
    const frames = Math.round(seconds * rate);
    const levels = new Float64Array(frames);
    for (let i = 0; i < frames; i++) levels[i] = f(i / rate);
    return Buffer.from(encodeWav(levels, rate));
}

const DRIFT_PPM = 300;
const LATE_SEC = 0.35;
const MISSING = { from: 12, seconds: 8 };

function audioFiles() {
    const files = [];
    const add = (name, seconds, rate, f, about) => files.push({ name: `audio/${name}.wav`, seconds, rate, f, about });
    for (const key of ['song8', 'song30', 'song180', 'other30']) {
        const s = SONGS[key];
        add(`${key}-full-44k`, s.seconds, 44100, (t) => backingAt(s, t) + voiceAt(s, t), 'backing plus voice');
        add(`${key}-backing-44k`, s.seconds, 44100, (t) => backingAt(s, t), 'chords and clicks');
    }
    const s30 = SONGS.song30, s180 = SONGS.song180;
    add('song30-full-48k', 30, 48000, (t) => backingAt(s30, t) + voiceAt(s30, t), 'backing plus voice, 48 kHz');
    add('song30-backing-48k', 30, 48000, (t) => backingAt(s30, t), 'chords and clicks, 48 kHz');
    add('song30-backing-late350-44k', 30, 44100, (t) => backingAt(s30, t - LATE_SEC), `backing ${LATE_SEC * 1000} ms late`);
    // Drift: what the full track plays at time T, this plays at T x (1 + 300e-6).
    add('song30-backing-drift300-44k', 30, 44100, (t) => backingAt(s30, t / (1 + DRIFT_PPM * 1e-6)), `backing ${DRIFT_PPM} ppm slow`);
    add('song180-backing-drift300-44k', 180, 44100, (t) => backingAt(s180, t / (1 + DRIFT_PPM * 1e-6)), `backing ${DRIFT_PPM} ppm slow`);
    add('song30-backing-missing8-44k', 30 - MISSING.seconds, 44100,
        (t) => backingAt(s30, t < MISSING.from ? t : t + MISSING.seconds), `backing with ${MISSING.from}-${MISSING.from + MISSING.seconds} s cut out`);
    return files;
}

// ---------------------------------------------------------------- generate

function sourceHash() {
    return sha256(Buffer.concat([Buffer.from(String(GENERATOR_VERSION)), fs.readFileSync(SELF), fs.readFileSync(WAV_WRITER)]));
}

export function isFresh(outDir = OUT_DIR) {
    try {
        const m = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
        return m.generator === sourceHash() && Object.keys(m.files).every((f) => fs.existsSync(path.join(outDir, f)));
    } catch {
        return false;
    }
}

export function generate(outDir = OUT_DIR) {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(outDir, 'boards'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'pagearea'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'audio'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'pictures'), { recursive: true });
    const files = {};
    const write = (rel, buf) => {
        fs.writeFileSync(path.join(outDir, rel), buf);
        files[rel] = sha256(buf);
    };

    const boards = {};
    for (const [name, spec] of Object.entries(boardSpecs())) {
        const rel = `boards/${name}.pdf`;
        write(rel, writeBoardPdf(spec.pages));
        boards[name] = {
            file: rel, kind: 'pdf', description: spec.description,
            pages: spec.pages.map((p) => ({
                width: p.size.w, height: p.size.h,
                tiles: p.tiles.map((t) => ({
                    x: +t.x.toFixed(2), y: +t.y.toFixed(2), w: +t.w.toFixed(2), h: +t.h.toFixed(2),
                    word: t.blank ? null : t.word,
                    picture: t.blank ? null : (t.picture.raster ? 'raster' : `${t.picture.shape} ${t.picture.colour}`),
                })),
            })),
        };
    }
    const pageAreas = {};
    for (const [name, spec] of Object.entries(pageAreaSpecs())) {
        const rel = `pagearea/${name}.pdf`;
        write(rel, writeBoardPdf(spec.pages));
        pageAreas[name] = { file: rel, kind: 'pdf', description: spec.description, pages: spec.pages.map(pageAreaFacts) };
    }
    const imagePages = imageBoardPages();
    boards['image-3page'] = {
        files: imagePages.map((_, i) => `boards/image-3page-p${i + 1}.png`), kind: 'images',
        description: 'Three PNG pages, 3 x 3 tiles each',
        pages: imagePages.map((p) => ({
            width: IMAGE_PAGE.w, height: IMAGE_PAGE.h,
            tiles: p.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, word: t.word, picture: `${t.picture.shape} ${t.picture.colour}` })),
        })),
    };
    imagePages.forEach((p, i) => write(`boards/image-3page-p${i + 1}.png`, writePng(p.raster)));
    for (const [rel, raster] of Object.entries(pictures())) write(rel, writePng(raster));

    const audio = {};
    for (const a of audioFiles()) {
        write(a.name, writeWav(a.seconds, a.rate, a.f));
        audio[a.name] = { seconds: a.seconds, rate: a.rate, about: a.about };
    }
    const songs = Object.fromEntries(Object.entries(SONGS).map(([k, s]) => [k, { ...s, onsets: onsetsOf(s) }]));

    const manifest = {
        generator: sourceHash(), version: GENERATOR_VERSION,
        variants: { driftPpm: DRIFT_PPM, lateSec: LATE_SEC, missing: MISSING },
        boards, pageAreas, songs, audio, files,
    };
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
}

/** Generate unless the output already matches this generator. Returns the manifest. */
export function ensureFixtures(outDir = OUT_DIR) {
    if (!isFresh(outDir)) return generate(outDir);
    return JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
    const force = process.argv.includes('--force');
    const started = Date.now();
    const fresh = !force && isFresh();
    const m = fresh ? JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'manifest.json'), 'utf8')) : generate();
    console.log(`fixtures ${fresh ? 'up to date' : 'generated'}: ${Object.keys(m.files).length} files in ${Date.now() - started} ms`);
}
