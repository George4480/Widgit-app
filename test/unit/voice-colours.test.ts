import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/notation/stave';
import { UI_INK, VOICE_COLORS, VOICE_UI, voiceUi } from '../../src/ui/voice-colours';

describe('the voices\' colours', () => {
    it('in the app, every voice\'s text reads on its colour at WCAG AA (4.5:1 or more)', () => {
        expect(VOICE_UI).toHaveLength(VOICE_COLORS.length);
        for (const [v, { bg, fg }] of VOICE_UI.entries()) expect(contrast(fg, bg), `voice ${v + 1}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });

    it('the text is white or the app\'s ink, whichever reads better on the colour', () => {
        for (const { bg, fg } of VOICE_UI) {
            expect(['#ffffff', UI_INK]).toContain(fg);
            const other = fg === '#ffffff' ? UI_INK : '#ffffff';
            expect(contrast(fg, bg)).toBeGreaterThan(contrast(other, bg));
        }
    });

    it('the video keeps its lane colours; only the red is darker in the app, as neither white nor ink reads on the lanes\' red', () => {
        expect(VOICE_COLORS).toEqual(['#4f46e5', '#ea4335', '#16a34a', '#d97706']);
        for (const [v, { bg }] of VOICE_UI.entries()) if (v !== 1) expect(bg, `voice ${v + 1}`).toBe(VOICE_COLORS[v]);
        expect(Math.max(contrast('#ffffff', VOICE_COLORS[1]), contrast(UI_INK, VOICE_COLORS[1]))).toBeLessThan(4.5);
    });

    it('voices past the fourth take the colours over again, as the lanes do', () => {
        expect(voiceUi(4)).toBe(VOICE_UI[0]);
        expect(voiceUi(5)).toBe(VOICE_UI[1]);
    });
});
