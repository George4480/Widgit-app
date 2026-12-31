// The piece the Ensemble's tests are run on: four parts over eight beats, each doing something different, so that one
// repeats, one waits, one has finished and a held note sounds on, all within two bars. It was what an empty Ensemble
// page offered to look at until a song took its place (arrangement-song.ts). For the tests the page's hook puts it under
// the Example tile; a built page does not hold it.
//
//   Drum    a pattern of four beats (ta, ta-di, ta-a) on one line, for a hand drum, that repeats: it is played twice
//   Tune    eight beats on the stave in G: G, A held two beats, F sharp held two beats over the bar line, a rest, G held two
//   Bells   do and sol, two beats each, in the key of C: they wait four beats and come in on beat five
//   Fruit   four beats of fruit characters, played once: they have finished after beat four
//
// On beat five the tune's F sharp is still sounding, struck once on beat four, as the bells come in. On beat six the drum
// has the two quavers of its second time through, the tune has a rest, the first bell is still sounding and the fruit
// have finished.
//
// The four boards are written out here as Create writes them (the same tables say which sounds each card is), and
// brought in as any board is (partOf), so the example is a piece like any other. Pure: no page, no file.

import { parseArrangement, versionOf, type Arrangement, type Part } from '../music/arrangement';
import { NEW_TUNE, write, type StaveTune } from '../notation/stave-board';
import type { BoardResource } from '../project/resources';
import { partOf } from './arrangement';
import { staveMusicOf } from './compile-stave';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES } from './resource-sets';

/** A board of rhythm cards as Create keeps its music: each card an event, its sounds its card's. */
export const rhythmBoard = (set: string, title: string, cards: readonly string[], instrument: string, tempo = 80): BoardResource => ({
    id: 'board', kind: 'rhythm', set,
    definition: {
        version: 1, id: 'my-board', title, tempo, beatsPerBar: 4, countIn: 4,
        events: cards.map((card, i) => ({ id: `card-${i + 1}`, beats: CARD_LENGTH[card] ?? 1, onsets: CARD_BEATS[card] })),
    },
    sound: { instrument, beat: true },
});

/** A board of bells as Create keeps its music: each card a scale point held for its beats, do on `tonic`. */
export const bellBoard = (title: string, cards: readonly (readonly [string, number])[], tonic: number, tempo = 80): BoardResource => ({
    id: 'board', kind: 'pitch', set: 'pitch',
    definition: {
        version: 1, id: 'my-board', title, tempo, beatsPerBar: 4, countIn: 4, tonic,
        events: cards.map(([card, beats], i) => ({ id: `card-${i + 1}`, ...CARD_NOTES[card], beats })),
    },
    sound: { sound: 'bell', beat: true },
});

/** The tune: two bars of 4/4 in G. G4, A4 for two beats, F sharp 4 for two beats over the bar line, a rest, G4 for two beats. */
export function demoTune(): StaveTune {
    let tune: StaveTune = { ...NEW_TUNE, tonic: 55 };
    let at = 0;
    for (const [step, beats] of [[2, 1], [3, 2], [1, 2], [null, 1], [2, 2]] as const) {
        tune = write(tune, at, step, beats);
        at += beats;
    }
    return tune;
}

/** The four boards the example is made of, as Create would save them. */
export const demoBoards = (): { readonly drum: BoardResource; readonly tune: BoardResource; readonly bells: BoardResource; readonly fruit: BoardResource } => ({
    drum: rhythmBoard('syllables', 'Drum pattern', ['ta', 'ta-di', 'ta-a'], 'drum'),
    tune: staveMusicOf(demoTune(), { title: 'Tune', tempo: 80, sound: 'bell' }),
    bells: bellBoard('Two bells', [['do', 2], ['sol', 2]], 60),
    fruit: rhythmBoard('rhythm', 'Fruit', ['beet', 'cherry', 'shh', 'avocado'], 'woodblock'),
});

/** The example piece: the drum repeating, the tune once, the bells coming in on beat five, the fruit once. */
export function demoArrangement(id = 'example-piece'): Arrangement {
    const boards = demoBoards();
    const placed = (part: Part, at: number, whenShorter: Part['entry']['whenShorter']): Part => ({ ...part, entry: { at, whenShorter } });
    const parts = [
        placed(partOf(boards.drum, { id: 'part-1', name: 'Drum' }), 0, 'ostinato'),
        placed(partOf(boards.tune, { id: 'part-2', name: 'Tune' }), 0, 'once'),
        placed(partOf(boards.bells, { id: 'part-3', name: 'Bells' }), 4, 'once'),
        placed(partOf(boards.fruit, { id: 'part-4', name: 'Fruit' }), 0, 'once'),
    ];
    return parseArrangement({ version: versionOf({ parts }), id, title: 'Example piece', tempo: 80, countIn: 4, time: 4, beat: true, parts });
}
