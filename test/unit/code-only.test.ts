// scripts/lib/code-only.mjs: source with only its code left, for the repository checks that read code.

import { describe, expect, it } from 'vitest';
import { codeOnly } from '../../scripts/lib/code-only.mjs';

describe('code only', () => {
    it('blanks comments, strings, templates and regex literals, but not template code', () => {
        const src = [
            '// document',
            '/* document */',
            "const s = 'document';",
            'const t = `document`;',
            'const r = /document/;',
            'const u = `${document.title}`;',
        ].join('\n');
        expect(codeOnly(src).split('\n').map((l) => l.includes('document'))).toEqual([false, false, false, false, false, true]);
    });

    it('keeps offsets and line breaks', () => {
        const src = "a = 'x\\'y'; // c\nb = `t${c}u` / 2;";
        const code = codeOnly(src);
        expect(code.length).toBe(src.length);
        expect(code.split('\n').length).toBe(2);
        expect(code).toContain('${c}');
        expect(code).toContain('/ 2');
    });

    it('takes a slash after ++ or -- for a division, so what lies between two of them is still read', () => {
        expect(codeOnly('n++ / document / 2')).toContain('document');
        expect(codeOnly('n-- / window / 2')).toContain('window');
        expect(codeOnly('const r = /document/;\nx = a / b;')).not.toContain('document');
    });
});
