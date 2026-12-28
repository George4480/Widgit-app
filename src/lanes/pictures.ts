// The pictures a lanes video draws that are not the board's own: the cards of the tune (the files Create's boards are
// made from, src/workspace/card-art.ts) and the three sections' pictures for the lanes' labels (the menu's own). Each is
// loaded once and kept; a frame draws what has loaded, and a video waits for all of them before its first frame.

import { CARD_FILES } from '../workspace/card-art';
import rhythmIcon from '../hub/icons/rhythm.png?url';
import notationIcon from '../hub/icons/notation.png?url';
import pitchIcon from '../hub/icons/pitch.png?url';
import type { Picture } from './draw';
import type { LaneName } from './layout';

const ICONS: Readonly<Record<LaneName, string>> = { rhythm: rhythmIcon, notation: notationIcon, pitch: pitchIcon };

const loaded = new Map<string, Picture>();
const loading = new Map<string, Promise<void>>();

/**
 * Load a picture once, decoded, so the frame that first draws it draws all of it. A picture that cannot be loaded is
 * left out, as a step's picture that cannot be made is (its card is drawn empty), and is tried again when it is next
 * asked for, as an export asks before its first frame.
 */
function load(key: string, url: string): Promise<void> {
    let p = loading.get(key);
    if (!p) {
        const img = new Image();
        img.src = url;
        p = img.decode().then(
            () => { loaded.set(key, { image: img, width: img.naturalWidth, height: img.naturalHeight }); },
            (e: unknown) => {
                console.warn(`A picture for the lanes (${key}) could not be loaded; it is left out.`, e);
                loading.delete(key);
            },
        );
        loading.set(key, p);
    }
    return p;
}

/** A card's picture, once it has loaded. */
export const cardPicture = (id: string): Picture | undefined => loaded.get(`card:${id}`);

/** Where a section's picture is, for a page that shows it beside a lane and not in a frame. */
export const lanePictureUrl = (lane: LaneName): string => ICONS[lane];

/** A section's picture, once it has loaded. */
export const lanePicture = (lane: LaneName): Picture | undefined => loaded.get(`lane:${lane}`);

/**
 * Load the cards `cards` (ids of src/workspace/card-art.ts) and the sections' pictures, and the font the labels are
 * written in. Resolves once each has loaded or failed to; never rejects.
 */
export async function loadLanePictures(cards: readonly string[]): Promise<void> {
    const jobs = [
        ...cards.filter((id) => CARD_FILES[id]).map((id) => load(`card:${id}`, CARD_FILES[id].url)),
        ...(Object.keys(ICONS) as LaneName[]).map((lane) => load(`lane:${lane}`, ICONS[lane])),
    ];
    const fonts = typeof document !== 'undefined' && document.fonts
        ? [document.fonts.load('700 16px Andika'), document.fonts.load('400 16px Andika')].map((f) => f.catch(() => []))
        : [];
    await Promise.all([...jobs, ...fonts]);
}
