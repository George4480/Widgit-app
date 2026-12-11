import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { codeOnly, unsafeGetDocumentCalls } from '../../scripts/lib/pdf-eval-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lines = (src: string) => unsafeGetDocumentCalls(src).map((f) => f.line);

describe('pdf.js getDocument check', () => {
    it('accepts calls that pass isEvalSupported: false', () => {
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: false })')).toEqual([]);
        expect(lines('pdfjs.getDocument({\n  data: buf,\n  isEvalSupported : false,\n}).promise')).toEqual([]);
        expect(lines('pdfjs.getDocument({ ...base, isEvalSupported: false },)')).toEqual([]);
    });

    it('reports calls without it, or that could turn it back on', () => {
        expect(lines('const a = 1;\npdfjs.getDocument({ data: arrayBuffer }).promise;')).toEqual([2]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: true })')).toEqual([1]);
        expect(lines('pdfjs.getDocument(params)')).toEqual([1]);
        expect(lines('pdfjs.getDocument({ isEvalSupported: false, ...options })')).toEqual([1]);
        expect(lines('pdfjs.getDocument({ isEvalSupported: false }, other)')).toEqual([1]);
        expect(lines('pdfjs.getDocument ({ url })')).toEqual([1]);
    });

    it('reports any use that hides the call: an alias, a rename, .call, ?.() or a name in a string', () => {
        expect(lines('const open = pdfjs.getDocument;\nopen({ data });')).toEqual([1]);
        expect(lines('const { getDocument: open } = pdfjs;\nopen({ data });')).toEqual([1]);
        expect(lines("import { getDocument as open } from 'pdfjs-dist';\nopen({ data });")).toEqual([1]);
        expect(lines('pdfjs.getDocument.call(pdfjs, { data, isEvalSupported: false })')).toEqual([1]);
        expect(lines('pdfjs.getDocument.bind(pdfjs)({ data })')).toEqual([1]);
        expect(lines('pdfjs.getDocument?.({ data, isEvalSupported: false })')).toEqual([1]);
        expect(lines('pdfjs.getDocument!({ data })')).toEqual([1]);
        expect(lines('wrap(a, pdfjs.getDocument)')).toEqual([1]);
        expect(lines("x;\npdfjs['getDocument']({ data })")).toEqual([2]);
        expect(lines('Reflect.get(pdfjs, `getDocument`)')).toEqual([1]);
    });

    it('accepts a binding that keeps the name, and checks the calls made through it', () => {
        expect(lines('const { getDocument } = pdfjs;\ngetDocument({ data, isEvalSupported: false });')).toEqual([]);
        expect(lines("import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';")).toEqual([]);
        expect(lines('const { getDocument } = pdfjs;\ngetDocument({ data });')).toEqual([2]);
        expect(lines('let task: ReturnType<typeof pdfjs.getDocument>;')).toEqual([]);
        expect(lines("cdp.send('DOM.getDocument', {})")).toEqual([]);
    });

    it('reads only the last top-level isEvalSupported, which must be exactly false', () => {
        expect(lines('pdfjs.getDocument({ data, extra: { isEvalSupported: false } })')).toEqual([1]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: false || allowEval })')).toEqual([1]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: debug ? true : false })')).toEqual([1]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: false, isEvalSupported: true })')).toEqual([1]);
        expect(lines("pdfjs.getDocument({ data, 'isEvalSupported': false })")).toEqual([]);
        expect(lines('pdfjs.getDocument({ isEvalSupported: false, url, httpHeaders: { ...headers } })')).toEqual([]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: false /* CVE-2024-4367 */ })')).toEqual([]);
        expect(lines('pdfjs.getDocument({ data, isEvalSupported: false } as DocumentInitParameters)')).toEqual([]);
        expect(lines('pdfjs.getDocument({ data } as DocumentInitParameters)')).toEqual([1]);
    });

    it('ignores comments, strings, templates and regex literals, but not template code', () => {
        const src = [
            '// getDocument({ data })',
            '/* getDocument({ data }) */',
            "const s = 'getDocument({ data })';",
            'const t = `getDocument({ data })`;',
            'const r = /getDocument\\({ data }\\)/;',
            'const u = `${pdfjs.getDocument({ data })}`;',
        ].join('\n');
        expect(lines(src)).toEqual([6]);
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

    it('passes on the app source', () => {
        for (const file of ['index.tsx', ...fs.readdirSync(path.join(ROOT, 'src')).map((f) => `src/${f}`)]) {
            const p = path.join(ROOT, file);
            if (!fs.statSync(p).isFile()) continue;
            expect(unsafeGetDocumentCalls(fs.readFileSync(p, 'utf8')), file).toEqual([]);
        }
    });
});
