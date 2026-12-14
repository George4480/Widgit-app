// The percussion a teacher can choose for the sounds a class makes (the syllables of each card). Five, each a
// voice from src/audio/synth.ts; a few variants of each take turns so a run of the same sound is not a machine.
// Pure: no page, no audio context.

import { clap, claves, drum, shaker, woodblock, type Voice } from '../audio/synth';

export interface Instrument {
    /** Names it for good, and is what a setting stores. */
    readonly id: 'clap' | 'woodblock' | 'claves' | 'drum' | 'shaker';
    readonly name: string;
    /** The voices that take turns, in order (a single one if there is no variation). */
    voices(): Voice[];
}

export const INSTRUMENTS: readonly Instrument[] = [
    { id: 'clap', name: 'Clap', voices: () => Array.from({ length: 4 }, (_, i) => clap(i + 1)) },
    { id: 'woodblock', name: 'Wood block', voices: () => [woodblock()] },
    { id: 'claves', name: 'Claves', voices: () => [claves()] },
    { id: 'drum', name: 'Hand drum', voices: () => [drum()] },
    { id: 'shaker', name: 'Shaker', voices: () => [shaker(1), shaker(2), shaker(3)] },
];

export const DEFAULT_INSTRUMENT = INSTRUMENTS[0].id;

/** The instrument with this id, or undefined (an unknown id never reaches a voice). */
export function instrumentFor(id: string): Instrument | undefined {
    return INSTRUMENTS.find((i) => i.id === id);
}
