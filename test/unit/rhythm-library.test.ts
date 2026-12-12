// The Rhythm page of the start menu (index.html, #view-rhythm) lists the sets by hand, as plain HTML with no
// script. This keeps that list and the catalogue (src/teach/catalogue.ts) the same: a link for every set,
// a set for every link, and the same words.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { schedule } from '../../src/music/rhythm';
import { RHYTHM_SETS } from '../../src/teach/catalogue';

const html = fs.readFileSync('index.html', 'utf8');
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const section = (id: string) => {
    const start = html.indexOf(`<section id="${id}"`);
    return html.slice(start, html.indexOf('</section>', start));
};
const rhythm = section('view-rhythm');

interface Listed { id: string; title: string; about: string; meta: string; labelledby: string; describedby: string }
const listed: Listed[] = [...rhythm.matchAll(/<a class="set" href="\/seesong\/\?set=([^"]+)" aria-labelledby="([^"]+)" aria-describedby="([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => {
    const span = (cls: string) => decode((m[4].match(new RegExp(`<span class="${cls}" id="[^"]+">([\\s\\S]*?)</span>`)) ?? [])[1] ?? '');
    return { id: m[1], labelledby: m[2], describedby: m[3], title: span('set-title'), about: span('set-about'), meta: span('set-meta') };
});

describe('the Rhythm page lists the sets', () => {
    it('with a link for every set in the catalogue, in its order, and no other', () => {
        expect(listed.map((l) => l.id)).toEqual(RHYTHM_SETS.map((s) => s.id));
    });

    it('in the catalogue\'s own words: its title, its line, and its version and length', () => {
        listed.forEach((l, i) => {
            const set = RHYTHM_SETS[i];
            expect(l.title, set.id).toBe(set.title);
            expect(l.about, set.id).toBe(set.about);
            expect(l.meta, set.id).toBe(`${set.version} · ${Math.round(schedule(set.definition).endsAt)} seconds`);
        });
    });

    it('with each link named by its title and described by its line and its length, all of which exist', () => {
        for (const l of listed) {
            expect(l.labelledby).toBe(`s-${l.id}`);
            expect(l.describedby).toBe(`d-${l.id} m-${l.id}`);
            for (const id of [l.labelledby, ...l.describedby.split(' ')]) expect(rhythm, id).toContain(`id="${id}"`);
        }
    });

    it('as a labelled list, with a way back, and no script, so the menu stays light', () => {
        expect(rhythm).toContain('<ul class="sets" aria-label="Rhythm sets">');
        expect(rhythm).toContain('<a class="back" href="#">Back to the menu</a>');
        expect(rhythm).not.toMatch(/<script/i);
        expect(rhythm).not.toContain('The first sets are being made.');
        // The other two areas still say theirs.
        expect(section('view-pitch')).toContain('The first sets are being made.');
        expect(section('view-notation')).toContain('The first sets are being made.');
    });
});
