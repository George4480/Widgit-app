// How loud each of the app's sounds is, as a share of its own peak: one table for the ready-made activities
// (src/exercises/sound.ts) and for the videos Create makes (src/teach/compile.ts and its partners), so a pupil hears the
// same beat and the same clap in both. Until this table each path had its own numbers: the beat was one level (0.35)
// in the activities, accented only by the click's own sound, and two (0.3 and 0.4) in the videos; a clap was 0.6 in one
// and 0.5 in the other. (A third clap level, 0.45, was in compile() of src/teach/compile.ts, which makes a whole rhythm
// project and which no page calls: it takes the table's too, so its tracks changed where a board's and a tune's did not.)
//
// Sounds are added together, so the levels are chosen by what can sound at once, and the track stays under 1:
// - a clap on the first beat of a bar: clap + accent;
// - a bell on the first beat of a bar with the bell before it still ringing: twice bellOverBeat + accent.
// That second sum is why a bell in a video is quieter than a bell heard by itself in an activity, where no beat is
// under it and each bell is heard alone. They are the same bell (src/audio/synth.ts); only the level differs, and it
// is named here twice so the difference is in one place.
//
// Pure: numbers only.

export const LEVELS = {
    /** A click on a beat. */
    click: 0.3,
    /** A click on the first beat of a bar, which is also the brighter click (synth.ts, click(true)). */
    accent: 0.4,
    /** A clap, or another instrument struck on a rhythm's sounds. */
    clap: 0.5,
    /** A bell (or another pitched sound) with the beat under it: a video's tune. */
    bellOverBeat: 0.3,
    /** A bell heard by itself: a round's notes in the activities. */
    bellAlone: 0.55,
    /** A woodblock's knock: a count-in that is longer than its pattern, and the pupil's own tap. */
    knock: 0.5,
    /** A hummed note, for a rhythm with notes held longer than a beat. */
    hum: 0.45,
} as const;

/** The level of a click: the first beat of a bar is accented. */
export const clickLevel = (accent: boolean): number => (accent ? LEVELS.accent : LEVELS.click);
