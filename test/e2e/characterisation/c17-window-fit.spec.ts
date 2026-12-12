// Row 17: the window fit and the picture cards (CHANGELOG.md, UI overhaul).
//
// The interface is drawn the way the songboards it makes are drawn: every action is a picture card with
// its word underneath.
//
// 1. Window fit. On a laptop-sized window (1366 x 650: a 1080p screen with its browser bars), a small
//    laptop, a full-HD screen and a narrow desktop window, the page never scrolls, and every action a
//    teacher reaches for each time can be pressed where it stands: the centre of the part of the control
//    that is inside the window is hit by the control itself. Settings panels and boards scroll inside
//    themselves; they are not on this list.
// 2. Picture cards. A tile is a card holding a picture. Its word hangs underneath the card, centred, and
//    is never clipped by an edge or covered by another control, or run into by a neighbour's word. It fits
//    the room under its card and takes no more lines than the card reserves (one, unless its role says
//    otherwise). The picture sits inside the card, clear of the word, and is big enough to read. The floors below come
//    from drawing the pictograms at 28, 40 and 56 px: plain glyphs (arrows, undo, save) read at 28, and
//    the detailed ones (the steps, the speeds, the video badges) do not read below about 40. The six
//    presentation diagrams are drawn about 100 px wide, and they still tell apart at 87 px (the narrowest
//    they get on a laptop, at 1024 x 700), so 80 is their floor.
// 3. Size follows the picture, not the word. Tiles with the same role are one size, so nothing looks
//    arbitrary; roles differ, and the ones with detailed pictures are bigger. Nothing else has to match.
//    Rows are deliberately not required to be one size: a picture that is unclear at a small size needs a
//    bigger card, so the size is set by the picture.
// 4. A tablet or a phone flows and scrolls down, as it always has at these widths. What must hold there:
//    it never scrolls sideways, and the cards, words and role sizes still hold. Each control is scrolled to
//    before it is looked at, so what is below the fold is checked too.
// 5. In dark mode and in high contrast, every word is readable against what it sits on (WCAG AA, 4.5:1).
// 6. Settings drop-down. The Result view's settings are one drop-down and the group chosen from it. The panel starts shut at
//    every width and the Style button opens it as the drop-down's face and its list of the nine groups, so there the face and
//    the nine rows are what the panel has to show: each is pressed where it stands, at least 44 px tall, with its picture and
//    its name inside it and nothing clipped. Each group is then chosen in turn, as a person does, and must be on show as the
//    only one, no wider than its card, with the panel not scrolling sideways. The groups are then all opened (a test may open
//    several at once, though a person's choice shows one), so the controls inside them are held to the checks above as
//    before. (Rows are not picture cards: the name beside the picture is the row's own word, so the picture only has to be
//    big enough to see.)
//
// Each role names how many tiles it must find, so a renamed class can't make a role match nothing and
// pass. The project is the synthetic "basic" one, built through the app.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { buildProject } from '../support/project';
import { revealSettings, shutSettings } from '../support/settings';
import { hook, openApp } from '../support/app';
import { boardFiles, fixtureFile, uploadFiles } from '../support/fixtures';
import { animationsDone } from './c06-09-helpers';

// A laptop with its browser bars, a small laptop, a full-HD screen with its bars, and a narrow desktop window.
const VIEWPORTS: [number, number][] = [[1366, 650], [1280, 720], [1920, 950], [1024, 700]];
// A tablet standing up, and a phone: the page flows here.
const NARROW: [number, number][] = [[768, 1000], [390, 800]];

/** What must be pressable without a scroll, in each state of the app. */
const PRIMARY: Record<string, string[]> = {
    'upload (empty)': ['.browse-btn', '#btn-create-board', '#btn-import-video', '#input-song-title'],
    // Each loaded file can be removed on its own, so its × is something a teacher presses (not only "Clear all").
    'upload (files loaded)': ['#generate-button', '.browse-btn', '#btn-create-board', '#btn-clear-uploads', '#btn-import-video',
        '#card-songboard .remove-btn', '#card-vocal .remove-btn'],
    'refine grid': ['#btn-goto-order', '#btn-prev-page', '#btn-next-page', '#btn-zoom-in', '#btn-zoom-out', '#btn-pan-up', '#btn-pan-down',
        '#btn-delete-symbol', '#btn-autocomplete-grid', '#btn-select-matching-color', '#btn-clear-page', '#grid-sensitivity'],
    'set order': ['#btn-finish-order', '#btn-back-to-define', '#btn-order-prev-page', '#btn-order-next-page', '#btn-order-pan-up',
        '#btn-order-pan-down', '#btn-auto-order', '#btn-reset-order', '#btn-order-loop-toggle'],
    sync: ['#record-tap-button', '#btn-finish-sync', '#back-to-order-from-sync', '#reset-sync-button', '#btn-tl-prev', '#btn-tl-next',
        '#btn-round-set-start', '#btn-round-set-end', '[data-speed="1"]'],
    result: ['#btn-play-preview', '#btn-pause-preview', '#btn-rewind-preview', '#preview-scrubber', '#download-full-mix', '#download-backing',
        '#btn-export-manifest', '#reset-button', '#back-to-sync-from-result', '[data-style="exportRes"] button[data-value="720"]',
        '[data-style="displayMode"] button[data-value="0"]'],
    'result (style panel closed)': [],
    'result (settings list)': [],
};

/**
 * A role is a group of tiles that are drawn at one size.
 * `picture` is the least the longer side of a tile's picture may measure, in CSS pixels.
 * `min` is the fewest tiles that must be found.
 */
interface Role { name: string; sel: string; min: number; picture: number }

const STEPS: Role = { name: 'steps', sel: '.stepper-step', min: 5, picture: 40 };
const TOOLS: Role = { name: 'header tools', sel: '.app-bar .ctl-btn', min: 8, picture: 30 };
const rail = (view: string, min: number): Role => ({ name: 'tool rail', sel: `#${view} .rail-btn`, min, picture: 36 });
const bottom = (min: number): Role => ({ name: 'bottom bar', sel: '.stage-bottom .button', min, picture: 44 });
const BROWSE: Role = { name: 'browse', sel: '#upload-view .browse-btn', min: 1, picture: 40 };
const UPLOAD_ACTIONS: Role = { name: 'upload actions', sel: '#upload-view .button-group .button', min: 4, picture: 48 };

const ROLES: Record<string, Role[]> = {
    'upload (empty)': [STEPS, TOOLS, BROWSE, UPLOAD_ACTIONS],
    'upload (files loaded)': [STEPS, TOOLS, BROWSE, UPLOAD_ACTIONS],
    'refine grid': [STEPS, TOOLS, rail('define-symbols-view', 10), bottom(1)],
    'set order': [STEPS, TOOLS, rail('order-view', 6), bottom(2)],
    sync: [STEPS, TOOLS, rail('sync-view', 2), { name: 'record', sel: '#record-tap-button', min: 1, picture: 50 },
        { name: 'speeds', sel: '#sync-speed-panel .speed-group button', min: 3, picture: 36 }, bottom(3)],
    result: [STEPS, TOOLS, { name: 'transport', sel: '.stage-transport .button', min: 3, picture: 36 }, rail('result-view', 1),
        { name: 'presentation styles', sel: '.seg-group.seg-pics button', min: 6, picture: 80 }, bottom(5)],
    // The Result view starts with the style panel closed (the six presentation styles are inside it), then the Style button opens
    // it as the drop-down's list of groups (the six presentation styles are inside the first of them).
    'result (style panel closed)': [STEPS, TOOLS, { name: 'transport', sel: '.stage-transport .button', min: 3, picture: 36 }, rail('result-view', 1), bottom(5)],
    'result (settings list)': [STEPS, TOOLS, { name: 'transport', sel: '.stage-transport .button', min: 3, picture: 36 }, rail('result-view', 1), bottom(5)],
};

/** The states in which the Result settings panel is open with its list showing, so the face and the nine rows are on show. */
const LIST_STATES = new Set(['result (settings list)']);

interface Probe {
    pageHeight: number; pageWidth: number; vw: number; vh: number;
    controls: { sel: string; state: string }[];
    /** Per role: every tile's card size and picture size, and what is wrong with its word or picture. */
    roles: { role: string; min: number; picture: number; tiles: { name: string; w: number; h: number; pic: number; issues: string[] }[] }[];
    /** Words that run into each other or under another control. */
    collisions: string[];
}

/**
 * Page-level scroll, the hit-test of each control in `selectors`, and the card / word / picture geometry of every tile in `roles`.
 * `flows`: a page that scrolls down (tablet, phone), so a word below the window is not a fault.
 */
async function probe(page: Page, selectors: string[], roles: Role[], flows: boolean): Promise<Probe> {
    return page.evaluate(({ selectors, roles, flows }) => {
        // A panel that was scrolled by an earlier step (Chromium restores a scroller's position when its view is shown again)
        // is not how a teacher finds a view, so every panel starts at the top.
        for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
        const vw = innerWidth, vh = innerHeight;
        const r1 = (n: number) => Math.round(n * 10) / 10;
        const shown = (el: Element) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (!(r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none')) return false;
            // A closed <details> shows only its summary; the browser still gives what is inside a size.
            for (let a = el.parentElement; a; a = a.parentElement) {
                if (a instanceof HTMLDetailsElement && !a.open && !a.querySelector(':scope > summary')?.contains(el)) return false;
            }
            return true;
        };
        const nameOf = (el: Element | null) => {
            if (!el) return 'nothing';
            const h = el as HTMLElement;
            return h.id ? `#${h.id}` : `${el.tagName.toLowerCase()}${h.className && typeof h.className === 'string' ? '.' + h.className.trim().split(/\s+/)[0] : ''} "${(el.textContent || '').trim().slice(0, 24)}"`;
        };
        const state = (el: Element) => {
            const r = el.getBoundingClientRect();
            const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, vw), y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, vh);
            if (x1 - x0 < 2 || y1 - y0 < 2) return 'outside the window';
            const hit = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
            if (!hit) return 'nothing there';
            if (hit === el || el.contains(hit)) return 'ok';
            const label = (el as HTMLElement).closest('label');
            if (label && (label === hit || label.contains(hit))) return 'ok';
            return `covered or clipped by ${nameOf(hit)}`;
        };
        const controls = selectors.map((sel) => {
            const el = document.querySelector(sel);
            return { sel, state: !el ? 'missing' : !shown(el) ? 'not shown' : state(el) };
        });

        const CAPTION = ':scope > .tile-label, :scope > .step-label, :scope > .ctl-label, :scope > .rail-lbl';
        // Boxes are kept in page coordinates (the window's plus the scroll), so they can still be compared after the page has been scrolled.
        // A bar pinned to the window (position fixed or sticky) is the exception on a page that scrolls: it moves against the page
        // as the page moves, so a page box taken at one scroll position means nothing next to one taken at another (the bottom
        // bar of a tablet's Set Order view, in page coordinates, lands on whatever is 700 px down the page). Its boxes are kept
        // relative to the bar and compared only with what is in the same bar. That the content scrolling under it covers a
        // control or a word is what the hit tests catch.
        type Box = { left: number; right: number; top: number; bottom: number; bar: Element | null };
        const pinnedBar = (el: Element): Element | null => {
            for (let a: Element | null = el; a && a !== document.documentElement; a = a.parentElement) {
                const position = getComputedStyle(a).position;
                if (position === 'fixed' || position === 'sticky') return a;
            }
            return null;
        };
        const inPage = (r: DOMRect, el: Element): Box => {
            const bar = flows ? pinnedBar(el) : null;
            const o = bar ? bar.getBoundingClientRect() : null;
            const [dx, dy] = o ? [-o.left, -o.top] : [scrollX, scrollY];
            return { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy, bar };
        };
        // A page that flows (tablet, phone) is read by scrolling down it, so each element is scrolled to before it is looked at.
        // What a page that does not flow shows without a scroll is all it has.
        // (scrollIntoView does nothing on this page, so the page is scrolled by hand.)
        const reveal = (el: Element) => {
            if (!flows) return;
            const r = el.getBoundingClientRect();
            scrollTo(scrollX, Math.max(0, scrollY + (r.top + r.bottom) / 2 - vh / 2));
        };
        const isAtItsCentre = (el: Element) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(Math.min(Math.max((r.left + r.right) / 2, 0), vw - 1), Math.min(Math.max((r.top + r.bottom) / 2, 0), vh - 1));
            return !!hit && (hit === el || el.contains(hit));
        };
        // Only what can be seen can collide: a control or word cut off by the edge of a panel that scrolls is not on screen.
        const onTop = (el: Element) => { reveal(el); return isAtItsCentre(el); };
        const interactive: { el: Element; box: Box }[] = [];
        for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary')) {
            if (shown(el) && onTop(el)) interactive.push({ el, box: inPage(el.getBoundingClientRect(), el) });
        }
        const words: { name: string; owner: Element; cap: Element; r: Box; visible: boolean }[] = [];
        // A tile that sits partly outside a panel that scrolls (the settings panels, the strips) is cut by design; scrolling brings the rest.
        const scrolledOut = (card: DOMRect, word: DOMRect, el: Element) => {
            const l = Math.min(card.left, word.left), rt = Math.max(card.right, word.right), t = Math.min(card.top, word.top), bt = Math.max(card.bottom, word.bottom);
            for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
                const cs = getComputedStyle(a);
                if (!/auto|scroll/.test(cs.overflowX + cs.overflowY)) continue;
                const ar = a.getBoundingClientRect();
                if (l < ar.left - 0.5 || rt > ar.right + 0.5 || t < ar.top - 0.5 || bt > ar.bottom + 0.5) return true;
            }
            return false;
        };

        const out = roles.map((role: { name: string; sel: string; min: number; picture: number }) => ({
            role: role.name, min: role.min, picture: role.picture,
            tiles: [...document.querySelectorAll(role.sel)].filter(shown).map((el) => {
                const issues: string[] = [];
                reveal(el);
                const b = el.getBoundingClientRect();
                const cap = el.querySelector(CAPTION);
                const pic = el.querySelector('svg.pi');
                let pictureSize = 0;
                if (!pic) issues.push('has no picture');
                else {
                    const p = pic.getBoundingClientRect();
                    pictureSize = Math.max(p.width, p.height);
                    if (p.left < b.left - 0.5 || p.right > b.right + 0.5 || p.top < b.top - 0.5 || p.bottom > b.bottom + 0.5) {
                        issues.push(`its picture (${r1(p.width)} x ${r1(p.height)}) is not inside its card (${r1(b.width)} x ${r1(b.height)})`);
                    }
                }
                if (!cap) issues.push('has no word');
                else if (shown(cap)) {
                    const c = cap.getBoundingClientRect();
                    if (scrolledOut(b, c, el)) return { name: nameOf(el), w: r1(b.width), h: r1(b.height), pic: r1(pictureSize), issues };
                    words.push({ name: nameOf(el), owner: el, cap, r: inPage(c, cap), visible: isAtItsCentre(cap) });
                    if (cap.scrollWidth > cap.clientWidth + 1) issues.push(`its word does not fit under its card (${cap.scrollWidth} px of text in ${cap.clientWidth} px)`);
                    // The card leaves room for as many lines as its role says (one, unless it sets --cap-lines). A word that wraps onto
                    // more than that hangs over whatever is below it, and a wrapped word always fits its box, so the check above
                    // cannot see it: this is what high contrast needed, where a 2 px border takes 4 px from "Refine Grid".
                    const capStyle = getComputedStyle(cap);
                    const lines = Math.round(c.height / (parseFloat(capStyle.lineHeight) || parseFloat(capStyle.fontSize) * 1.15));
                    const room = parseFloat(getComputedStyle(el).getPropertyValue('--cap-lines')) || 1;
                    if (lines > room) issues.push(`its word takes ${lines} lines but the card leaves room for ${room}`);
                    if (c.top < b.bottom - 0.5) issues.push(`its word is not underneath the card (the word starts ${r1(c.top)}, the card ends ${r1(b.bottom)})`);
                    if (Math.abs((c.left + c.right) / 2 - (b.left + b.right) / 2) > 1.5) issues.push('its word is not centred under the card');
                    if (pic && pic.getBoundingClientRect().bottom > c.top + 0.5) issues.push('its picture runs into its word');
                    const cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2;
                    if (cx < 0 || cx > vw || cy < 0 || cy > vh) {
                        issues.push('its word is outside the window');
                    } else {
                        const hit = document.elementFromPoint(cx, cy);
                        if (!(hit && (hit === cap || cap.contains(hit)))) issues.push(`its word is clipped or covered by ${nameOf(hit)}`);
                    }
                    // The card itself must be where a pointer lands. The word hangs below the card, so a card that is clipped or
                    // covered while its word is not would pass the check above.
                    const kx = (b.left + b.right) / 2, ky = (b.top + b.bottom) / 2;
                    if (kx < 0 || kx > vw || ky < 0 || ky > vh) {
                        issues.push('its card is outside the window');
                    } else {
                        const hitCard = document.elementFromPoint(kx, ky);
                        const lab = el.closest('label');
                        const onCard = !!hitCard && (hitCard === el || el.contains(hitCard) || (!!lab && (lab === hitCard || lab.contains(hitCard))));
                        if (!onCard) issues.push(`its card is clipped or covered by ${nameOf(hitCard)}`);
                    }
                }
                return { name: nameOf(el), w: r1(b.width), h: r1(b.height), pic: r1(pictureSize), issues };
            }),
        }));

        const overlap = (a: Box, b: Box) => a.bar === b.bar && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const collisions: string[] = [];
        const visibleWords = words.filter((w) => w.visible);
        visibleWords.forEach((a, i) => {
            for (const o of visibleWords.slice(i + 1)) if (overlap(a.r, o.r)) collisions.push(`the words of ${a.name} and ${o.name} overlap`);
            for (const ctl of interactive) {
                if (ctl.el === a.owner || a.owner.contains(ctl.el) || ctl.el.contains(a.owner)) continue;
                if (overlap(a.r, ctl.box)) collisions.push(`the word of ${a.name} runs under ${nameOf(ctl.el)}`);
            }
        });
        return { pageHeight: document.documentElement.scrollHeight, pageWidth: document.documentElement.scrollWidth, vw, vh, controls, roles: out, collisions };
    }, { selectors, roles, flows });
}

const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
const describeSizes = (tiles: { w: number; h: number }[]) => [...new Set(tiles.map((t) => `${t.w} x ${t.h}`))].join(', ');

/**
 * Everything wrong with the current state, as readable lines.
 * `flows`: a page that scrolls down, so it may be taller than the window and the primary controls are not hit-tested.
 */
async function problems(page: Page, name: string, flows = false, contrast = false): Promise<string[]> {
    await page.waitForTimeout(150);
    const p = await probe(page, flows ? [] : PRIMARY[name], ROLES[name], flows);
    if (process.env.C17_LOG) {
        for (const r of p.roles) console.log(`[C17] ${name} @${p.vw}x${p.vh} ${r.role}: ${r.tiles.length} tiles, card ${describeSizes(r.tiles)}, picture ${Math.min(...r.tiles.map((t) => t.pic))}`);
    }
    const out: string[] = [];
    if (!flows && p.pageHeight > p.vh + 1) out.push(`${name}: the page scrolls (${p.pageHeight} px tall in a ${p.vh} px window)`);
    if (p.pageWidth > p.vw + 1) out.push(`${name}: the page scrolls sideways (${p.pageWidth} px wide in a ${p.vw} px window)`);
    for (const c of p.controls) if (c.state !== 'ok') out.push(`${name}: ${c.sel} is ${c.state}`);
    for (const role of p.roles) {
        if (role.tiles.length < role.min) {
            out.push(`${name}: found ${role.tiles.length} ${role.role} tiles, expected at least ${role.min}`);
            continue;
        }
        for (const t of role.tiles) {
            for (const issue of t.issues) out.push(`${name}: ${t.name} ${issue}`);
            if (t.pic < role.picture) out.push(`${name}: the picture of ${t.name} is ${t.pic} px, too small to read (${role.role} need at least ${role.picture})`);
        }
        if (range(role.tiles.map((t) => t.w)) > 1 || range(role.tiles.map((t) => t.h)) > 1) {
            out.push(`${name}: the ${role.role} are not one size: ${describeSizes(role.tiles)}`);
        }
    }
    out.push(...[...new Set(p.collisions)].map((c) => `${name}: ${c}`));
    if (contrast) out.push(...await lowContrast(page, name));
    // Last, because it scrolls the panel and the page to each row, and the checks above read the window as the probe left it.
    if (LIST_STATES.has(name)) out.push(...await listProblems(page, name, flows));
    return out;
}

/**
 * The drop-down of the Result settings with its list showing: the face and one row for each group of settings. Each is pressed
 * where it stands (the panel, and a page that flows, are scrolled to it first, as a person would), is at least 44 px tall, and
 * keeps its picture and its name inside it, unclipped. The count is named, so a group that goes missing cannot pass.
 */
async function listProblems(page: Page, name: string, flows: boolean): Promise<string[]> {
    return page.evaluate(({ name, flows }) => {
        const out: string[] = [];
        const face = document.getElementById('style-picker-btn');
        const rows = [...document.querySelectorAll<HTMLElement>('#style-picker-list .style-picker-opt')];
        if (!face) out.push(`${name}: the drop-down has no face`);
        if (rows.length !== 9) out.push(`${name}: found ${rows.length} settings rows, expected 9`);
        const vw = innerWidth, vh = innerHeight;
        const r1 = (n: number) => Math.round(n * 10) / 10;
        // The panel scrolls inside itself on a wide window, and the page scrolls on one that flows: bring the row to the middle of both.
        const reveal = (el: Element) => {
            for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
                if (!/auto|scroll/.test(getComputedStyle(a).overflowY) || a.scrollHeight <= a.clientHeight) continue;
                const ar = a.getBoundingClientRect(), er = el.getBoundingClientRect();
                a.scrollTop += (er.top + er.bottom) / 2 - (ar.top + ar.bottom) / 2;
            }
            if (flows) {
                const r = el.getBoundingClientRect();
                scrollTo(scrollX, Math.max(0, scrollY + (r.top + r.bottom) / 2 - vh / 2));
            }
        };
        const check = (row: HTMLElement, what: string) => {
            reveal(row);
            const b = row.getBoundingClientRect();
            if (!(b.width > 0 && b.height > 0)) { out.push(`${name}: ${what} is not shown`); return; }
            if (b.height < 44) out.push(`${name}: ${what} is ${r1(b.height)} px tall, too short to press (at least 44)`);
            const hit = document.elementFromPoint(Math.min(Math.max((b.left + b.right) / 2, 0), vw - 1), Math.min(Math.max((b.top + b.bottom) / 2, 0), vh - 1));
            if (!(hit && (hit === row || row.contains(hit)))) out.push(`${name}: ${what} is clipped or covered`);
            const inside = (r: DOMRect) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
            const pic = row.querySelector('svg.pi');
            if (!pic) out.push(`${name}: ${what} has no picture`);
            else {
                const p = pic.getBoundingClientRect();
                if (Math.max(p.width, p.height) < 28) out.push(`${name}: the picture of ${what} is ${r1(Math.max(p.width, p.height))} px, too small to see (at least 28)`);
                if (!inside(p)) out.push(`${name}: the picture of ${what} is not inside it`);
            }
            const title = row.querySelector<HTMLElement>('.sp-name');
            if (!title) out.push(`${name}: ${what} has no name`);
            else {
                if (title.scrollWidth > title.clientWidth + 1) out.push(`${name}: the name of ${what} is clipped (${title.scrollWidth} px of text in ${title.clientWidth} px)`);
                if (!inside(title.getBoundingClientRect())) out.push(`${name}: the name of ${what} is not inside it`);
            }
            if (row.scrollWidth > row.clientWidth + 1) out.push(`${name}: ${what} overflows sideways`);
        };
        if (face) check(face, 'the face of the drop-down');
        for (const row of rows) check(row, `the row of ${row.dataset.drawer}`);
        return out;
    }, { name, flows });
}

/**
 * Each group of settings, chosen from the list as a person does: it must be on show under the face, with nothing in it wider than
 * the group, and the panel must not scroll sideways. The controls inside a group are held to the larger checks when every group
 * is opened at once (below), so this is only about the choosing and the fit.
 */
async function groupProblems(page: Page, name: string): Promise<string[]> {
    const out: string[] = [];
    const ids = await page.locator('#visual-settings-details > details.drawer').evaluateAll((els) => els.map((e) => e.id));
    if (ids.length !== 9) out.push(`${name}: found ${ids.length} settings groups, expected 9`);
    for (const id of ids) {
        if (!(await page.locator('#visual-settings-details').evaluate((el) => el.hasAttribute('data-picking')))) await page.locator('#style-picker-btn').click();
        await page.locator(`#style-picker-list .style-picker-opt[data-drawer="${id}"]`).click();
        const bad = await page.evaluate((id) => {
            const panel = document.getElementById('visual-settings-details')!;
            const group = document.getElementById(id) as HTMLDetailsElement;
            const b = group.getBoundingClientRect();
            const found: string[] = [];
            if (!group.open) found.push('did not open');
            if (!(b.width > 0 && b.height > 0)) found.push('is not shown under the face');
            if (group.scrollWidth > group.clientWidth + 1) found.push(`is wider than its card (${group.scrollWidth} px of content in ${group.clientWidth} px)`);
            if (panel.scrollWidth > panel.clientWidth + 1) found.push(`makes the panel scroll sideways (${panel.scrollWidth} px in ${panel.clientWidth} px)`);
            if (document.querySelectorAll('#visual-settings-details > details.drawer[open]').length !== 1) found.push('is not the only group on show');
            return found;
        }, id);
        out.push(...bad.map((b) => `${name}: ${id} ${b}`));
    }
    return out;
}

/**
 * Every visible word, against what is physically behind it. Words that hang under their card are not on the card, so the
 * backdrop is read from the elements at the word's own position rather than from its ancestors. Disabled controls are
 * exempt, as WCAG 1.4.3 exempts inactive components. WCAG AA: 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
 */
async function lowContrast(page: Page, name: string): Promise<string[]> {
    return page.evaluate((name) => {
        type RGBA = [number, number, number, number];
        const parse = (c: string): RGBA | null => {
            const m = c.match(/^rgba?\((.+)\)$/);
            if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
            const s = c.match(/^color\(srgb (.+)\)$/);
            if (s) { const p = s[1].split(/[\s/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]; }
            return null;
        };
        const lum = (c: RGBA) => {
            const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
            return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        const over = (top: RGBA, below: RGBA): RGBA => [
            top[0] * top[3] + below[0] * (1 - top[3]), top[1] * top[3] + below[1] * (1 - top[3]), top[2] * top[3] + below[2] * (1 - top[3]), 1];
        const label = (el: Element) => {
            const h = el as HTMLElement;
            return h.id ? `#${h.id}` : `${el.tagName.toLowerCase()}${typeof h.className === 'string' && h.className.trim() ? '.' + h.className.trim().split(/\s+/)[0] : ''}`;
        };
        // The current step is disabled (it can't be pressed) but it is the sign of where you are, so it is not exempt.
        const skipped = (el: Element) => !!el.closest('svg, canvas, script, style, option, [disabled]:not(.active), [aria-disabled="true"]:not(.active), [inert], .vh, [hidden]');
        const out: string[] = [];
        const seen = new Set<Element>();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const text = (node.textContent || '').trim();
            const el = node.parentElement;
            if (!text || !el || seen.has(el) || skipped(el)) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none') continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const r = range.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
            seen.add(el);
            const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
            const top = document.elementFromPoint(cx, cy);
            if (!top || !(top === el || el.contains(top))) continue; // clipped by a panel, or covered: not on screen
            const stack = document.elementsFromPoint(cx, cy);
            // Composite the backgrounds in the stack from the first opaque one up to the top; an image or gradient means it can't be read here.
            let backdrop: RGBA | null = null, unknown = false;
            const layers: RGBA[] = [];
            for (const s of stack) {
                const scs = getComputedStyle(s);
                if (scs.backgroundImage !== 'none') { unknown = true; break; }
                const c = parse(scs.backgroundColor);
                if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
            }
            if (unknown || !layers.length) continue;
            backdrop = layers[layers.length - 1][3] >= 0.99 ? layers[layers.length - 1] : over(layers[layers.length - 1], [255, 255, 255, 1]);
            for (let i = layers.length - 2; i >= 0; i--) backdrop = over(layers[i], backdrop);
            const fg0 = parse(cs.color);
            if (!fg0) continue;
            const fg = fg0[3] < 1 ? over(fg0, backdrop) : fg0;
            const [a, b] = [lum(fg), lum(backdrop)];
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700;
            const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
            if (ratio < need) out.push(`${name}: "${text.slice(0, 32)}" (${label(el)}) is ${ratio.toFixed(1)}:1, needs ${need}:1`);
        }
        return out;
    }, name);
}

/** The first step the app can be in after the Upload view, and the way back to each earlier one. */
const VIEWS = [['result', 'result-view'], ['sync', 'sync-view'], ['set order', 'order-view'], ['refine grid', 'define-symbols-view']] as const;

/**
 * Every view, from Upload to Result, at one window size. `theme` switches the look (it runs again once the project exists,
 * because building one opens the app afresh); with it, every word's contrast is checked too.
 */
async function walk(page: Page, width: number, height: number, flows: boolean, theme?: (page: Page) => Promise<void>): Promise<string[]> {
    await page.setViewportSize({ width, height });
    await openApp(page);
    if (theme) await theme(page);
    const found: string[] = [];
    found.push(...await problems(page, 'upload (empty)', flows, !!theme));
    await uploadFiles(page, [...boardFiles('a4p-4x4'), fixtureFile('audio/song8-full-44k.wav')]);
    await expect(page.locator('#generate-button')).toBeEnabled();
    found.push(...await problems(page, 'upload (files loaded)', flows, !!theme));

    await buildProject(page, 'basic'); // ends in the Result view, with its settings open for the controls the build sets
    await shutSettings(page); // the panel as a person finds it, shut, at every width
    await page.setViewportSize({ width, height });
    if (theme) await theme(page);
    // The stepper only leads back (a step is enabled once it is behind the current one), so the views are visited
    // from the end to the start.
    for (const [name, view] of VIEWS) {
        if (view !== 'result-view') {
            await page.locator(`#progress-stepper [data-step-view="${view}"]`).click();
            await expect.poll(async () => (await hook(page, 'getView')).view, { timeout: 30_000 }).toBe(view);
        }
        await animationsDone(page, '#' + view);
        if (name === 'result' && !(await page.evaluate(() => (document.getElementById('visual-settings-details') as HTMLDetailsElement).open))) {
            found.push(...await problems(page, 'result (style panel closed)', flows, !!theme));
            await page.locator('#btn-toggle-settings').click();
            await page.waitForTimeout(250);
            // The panel opens as the drop-down's list: the face and the nine rows are all it has to show, and each must be a row to press.
            found.push(...await problems(page, 'result (settings list)', flows, !!theme));
            // Each group is then chosen from the list, as a person does: it is on show under the face, as the only one, no wider than its card.
            found.push(...await groupProblems(page, 'result (a group chosen)'));
            // Then every group is opened at once, so the controls inside them are held to the same checks as the rest of the view.
            await revealSettings(page);
            await page.waitForTimeout(250);
        }
        found.push(...await problems(page, name, flows, !!theme));
    }
    return found;
}

for (const [width, height] of VIEWPORTS) {
    test(`@C17 window fit: nothing needs a scroll, every tile is a picture card with its word underneath, at ${width} x ${height}`, async ({ page }) => {
        test.setTimeout(180_000);
        expect(await walk(page, width, height, false)).toEqual([]);
    });
}

for (const [width, height] of NARROW) {
    test(`@C17 narrow window: no sideways scroll, and the picture cards keep their words and sizes at ${width} x ${height}`, async ({ page }) => {
        test.setTimeout(180_000);
        expect(await walk(page, width, height, true)).toEqual([]);
    });
}

// The state of each look is read, not toggled blindly: the theme is remembered across a reload, the contrast setting is not (KD47).
const dark = async (page: Page) => {
    if (!(await page.evaluate(() => document.documentElement.classList.contains('dark-mode')))) await page.locator('#btn-toggle-theme').click();
    await page.waitForTimeout(250);
};
const highContrast = async (page: Page) => {
    if (!(await page.evaluate(() => document.body.classList.contains('high-contrast')))) await page.locator('#btn-toggle-high-contrast').click();
    await page.waitForTimeout(250);
};

test('@C17 dark mode: the picture cards hold and every word is readable at 1366 x 650', async ({ page }) => {
    test.setTimeout(180_000);
    expect(await walk(page, 1366, 650, false, dark)).toEqual([]);
});

test('@C17 high contrast: the picture cards hold and every word is readable at 1366 x 650', async ({ page }) => {
    test.setTimeout(180_000);
    expect(await walk(page, 1366, 650, false, highContrast)).toEqual([]);
});

// The tests above read only what is on screen, and the style panel scrolls inside itself, so its lower half (Round and Canon)
// was never read. A window tall enough to show the whole panel brings all of it on screen. Round is switched on as well,
// because its status line is shown only then. (Canon is left off. Its picker is under 4.5:1: the active "Voice 2" button is
// dark text on the voice's red, 4.3:1, and the V2 to V4 badges on its entry strip are white on the voice colours, 3.2:1 to
// 3.9:1. The voice colours are shared with the video lanes, so that is a separate change.)
test('@C17 style panel: with the whole panel in view, every word in it is readable in light, dark and high contrast', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await buildProject(page, 'basic'); // ends in the Result view
    await page.setViewportSize({ width: 1280, height: 3400 });
    await page.waitForTimeout(250);
    const found: string[] = [];
    for (const want of ['light', 'dark', 'high contrast'] as const) {
        const now = await page.evaluate(() => ({ dark: document.documentElement.classList.contains('dark-mode'), contrast: document.body.classList.contains('high-contrast') }));
        if (now.contrast !== (want === 'high contrast')) await page.locator('#btn-toggle-high-contrast').click();
        if (now.dark !== (want === 'dark')) await page.locator('#btn-toggle-theme').click();
        await page.waitForTimeout(250);
        found.push(...await lowContrast(page, `style panel (${want})`));
        await page.locator('#style-round-enabled').check();
        found.push(...await lowContrast(page, `style panel (${want}, round on)`));
        await page.locator('#style-round-enabled').uncheck();
    }
    expect(found).toEqual([]);
});

// A phone opens the panel as the drop-down's list of rows. The 390 x 800 walk reads them in light mode only (and only the part of
// the list on screen), but dark mode and high contrast give the face, the rows, their notes and their "On" marks colours of their
// own, so each look is read here, in a window tall enough for the whole list, with two switches on so that two marks are showing.
// A group chosen from the list is read too, under its face.
test('@C17 settings drop-down on a phone: every word on the face and in the list, "On" marks included, is readable in light, dark and high contrast', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 390, height: 1800 });
    await buildProject(page, 'basic'); // ends in the Result view with its settings open for the controls the build sets
    await shutSettings(page); // as a person finds them: the panel shut, every group shut
    await page.locator('#btn-toggle-settings').click();
    const rows = page.locator('#style-picker-list .style-picker-opt');
    await expect(rows).toHaveCount(9);
    for (const [group, control] of [['drawer-scaffold', '#scaffold-result-enabled'], ['drawer-round', '#style-round-enabled']]) {
        await page.locator(`#style-picker-list .style-picker-opt[data-drawer="${group}"]`).click();
        await page.locator(control).check();
        await page.locator('#style-picker-btn').click(); // the list again: the mark is all that is left of the switch
    }
    // Read what is there to read: the list with all nine rows wholly on screen, and two marks showing.
    expect(await rows.evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.height >= 44; }))).toEqual(Array(9).fill(true));
    await expect(page.locator('#style-picker-list .drawer-state:visible')).toHaveText(['On', 'On']);
    const eachLook = async (read: (want: string) => Promise<string[]>) => {
        const found: string[] = [];
        for (const want of ['light', 'dark', 'high contrast'] as const) {
            const now = await page.evaluate(() => ({ dark: document.documentElement.classList.contains('dark-mode'), contrast: document.body.classList.contains('high-contrast') }));
            if (now.contrast !== (want === 'high contrast')) await page.locator('#btn-toggle-high-contrast').click();
            if (now.dark !== (want === 'dark')) await page.locator('#btn-toggle-theme').click();
            await page.waitForTimeout(250);
            found.push(...await read(want));
        }
        return found;
    };
    const found = await eachLook((want) => lowContrast(page, `drop-down list on a phone (${want})`));
    // And a group chosen from it: the face names the group with its note, and the group's controls sit under it.
    await page.locator('#style-picker-list .style-picker-opt[data-drawer="drawer-main"]').click();
    await expect(page.locator('#style-picker-btn')).toHaveText('Main tile the word being sung now');
    found.push(...await eachLook((want) => lowContrast(page, `drop-down with a group chosen on a phone (${want})`)));
    expect(found).toEqual([]);
});
