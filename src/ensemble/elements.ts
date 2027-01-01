// What the Ensemble page and its Export sheet are put together from (src/ensemble/page.ts, src/ensemble/export-sheet.ts):
// elements, the pictures on them, and the tiles they make; how their lanes look; and how a file is given to the device.
// One place, so that a tile is the same tile on both. The sheet is fetched by itself, when it is first asked for, and what
// it needs of the page it is given: it does not ask the page.

import { cardPicture, lanePicture } from '../lanes/pictures';
import type { Section } from '../teach/place';
import type { FrameLook } from './frame';
import { pictureMarkup, type Picture } from './pictures';

/** How a piece's lanes look, on the page and in a video: on white, with the cards and the logos that have loaded. */
export const LOOK: FrameLook = { background: '#ffffff', card: cardPicture, icon: (section: Section) => lanePicture(section) };

export type Kid = Node | string | null | false | undefined;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Readonly<Record<string, string | number | boolean>> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
        if (value === false) continue;
        if (name === 'class') node.className = String(value);
        else if (name === 'text') node.textContent = String(value);
        else node.setAttribute(name, value === true ? '' : String(value));
    }
    for (const kid of kids) if (kid !== null && kid !== false && kid !== undefined) node.append(kid);
    return node;
}

/** A picture, from the markup it is written as: an SVG is not made as the page's other elements are. */
export function drawing(markup: string): Element {
    const made = document.createElement('template');
    made.innerHTML = markup;
    return made.content.firstElementChild!;
}
/** Words for a screen reader alone. */
export const quiet = (text: string): HTMLSpanElement => el('span', { class: 'ens-visually-hidden', text });
/** What is on a tile's card: one of the page's pictures, by its name; an image, by its address; or a drawing of its own. */
export type Pictured = Picture | { readonly src: string } | Element;
/** What a tile shows: a picture on a card, and one word under it. */
export const face = (picture: Pictured, ...word: Kid[]): Kid[] => [
    el('span', { class: 'ens-card' }, typeof picture === 'string' ? drawing(pictureMarkup(picture)) : picture instanceof Element ? picture : el('img', { class: 'ens-pic', src: picture.src, alt: '', draggable: 'false' })), ...word,
];
/**
 * A tile's whole name, for a reader and under the pointer, where it is more than the word on it. What is under the pointer
 * is given to a reader as a description too, after the name: the same words again, so the description is said to be none.
 */
export const wholeName = (word: string, name: string): Record<string, string> => (name === word ? {} : { 'aria-label': name, title: name, 'aria-description': '' });
/**
 * A picture tile, as the app's other pages have them: a picture on a card, and one word under it. `name` is what it does
 * in full, and has the word in it, so that a teacher who says the word they see reaches it.
 */
export function tile(picture: Pictured, word: string, name: string, attrs: Readonly<Record<string, string | number | boolean>> = {}): HTMLButtonElement {
    const { class: cls, ...rest } = attrs;
    return el('button', { type: 'button', class: `ens-tile${cls ? ` ${cls}` : ''}`, ...wholeName(word, name), ...rest }, ...face(picture, el('span', { class: 'ens-word', text: word })));
}

/** How long what is fetched is waited for, in seconds. */
const SILENT = 15;
/** What a fetch gives; or undefined, where it fails or has not come in SILENT seconds: a line can be silent, and then it does neither. */
export const fetched = <T>(coming: Promise<T>): Promise<T | undefined> => Promise.race([
    coming.catch(() => undefined),
    new Promise<undefined>((give) => { setTimeout(give, SILENT * 1000); }),
]);

/**
 * Give a file to the device, as a download. It is let go of after `keep` seconds, and not at once: a device may ask first
 * whether the file is wanted, and take it only when it has been told.
 */
export function handOver(file: Blob, name: string, keep = 30): void {
    const url = URL.createObjectURL(file);
    const link = el('a', { href: url, download: name, hidden: true });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), keep * 1000);
}
