// What a pitched note sounds like: the choice a teacher makes for a Pitch board's notes. Each is a voice from
// src/audio/synth.ts made for a pitch (in hertz) and for how long the note is held (in seconds), so a sound that
// sustains (the organ) lasts as long as the card says and one that rings and dies (the bell, the xylophone) rings
// from the start of the note. Pure: no page, no audio context.

import { bell, organ, xylophone, type Voice } from '../audio/synth';

export interface PitchSound {
    /** Names it for good, and is what a setting stores. */
    readonly id: 'bell' | 'xylophone' | 'organ';
    readonly name: string;
    /** Whether a note sounds for as long as it is held. One that does not is the same sound however long its note is. */
    readonly sustains: boolean;
    voice(hz: number, seconds: number): Voice;
}

export const PITCH_SOUNDS: readonly PitchSound[] = [
    { id: 'bell', name: 'Bell', sustains: false, voice: (hz) => bell(hz) },
    { id: 'xylophone', name: 'Xylophone', sustains: false, voice: (hz) => xylophone(hz) },
    { id: 'organ', name: 'Soft organ (held)', sustains: true, voice: (hz, seconds) => organ(hz, seconds) },
];

export const DEFAULT_PITCH_SOUND = PITCH_SOUNDS[0].id;

/** The sound with this id, or undefined (an unknown id never reaches a voice). */
export function pitchSoundFor(id: string): PitchSound | undefined {
    return PITCH_SOUNDS.find((s) => s.id === id);
}
