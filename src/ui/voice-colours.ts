// The colours of a round's or a canon's voices.
//
// The video draws each voice's lane in VOICE_COLORS, as it always has. The canon picker puts text on these colours (the
// pressed "Voice 2" button, the V2 to V4 badges on the strips), and text has to read: VOICE_UI gives each voice a
// background and the text colour that reads on it at WCAG AA (4.5:1 or more; test/unit/voice-colours.test.ts checks
// each pair). On the lanes' red neither white (3.9:1) nor ink (4.3:1) reaches it, so voice 2 is a darker red in the UI
// only. The other three keep their lane colour, with white or ink, whichever reads.

/** Each voice's lane colour in the video (voice 1 first). */
export const VOICE_COLORS: readonly string[] = ['#4f46e5', '#ea4335', '#16a34a', '#d97706'];

/** The app's ink (as --pt-ink in resource-creator/index.html). */
export const UI_INK = '#1b1740';

/** Each voice's colour where text sits on it in the app: a background and the text colour that reads on it. */
export const VOICE_UI: readonly { readonly bg: string; readonly fg: string }[] = [
    { bg: '#4f46e5', fg: '#ffffff' },
    { bg: '#c62828', fg: '#ffffff' },
    { bg: '#16a34a', fg: UI_INK },
    { bg: '#d97706', fg: UI_INK },
];

/** A voice's UI colours (voices past the fourth take the colours over again, as the lanes do). */
export const voiceUi = (v: number) => VOICE_UI[v % VOICE_UI.length];
