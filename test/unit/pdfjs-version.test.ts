// scripts/lib/pdfjs-version.mjs: pdf.js at or above 6.2.108, where the two published flaws that let a crafted PDF run
// script (CVE-2024-4367 before 4.2.67; GHSA-hq66-cqwq-w95j from 5.6.83) are both fixed, as package.json asks for it
// and as installed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compareVersions, lowestAllowed, PDFJS_FLOOR, pdfjsVersionProblems, versionOf } from '../../scripts/lib/pdfjs-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('the pdf.js version floor', () => {
    it('reads versions and compares them number by number', () => {
        expect(versionOf('5.7.284')).toEqual([5, 7, 284]);
        expect(versionOf('v4.2.67-beta.1')).toEqual([4, 2, 67]);
        expect(versionOf('latest')).toBeNull();
        expect(compareVersions([4, 10, 38], [4, 2, 67])).toBeGreaterThan(0);
        expect(compareVersions([4, 2, 66], [4, 2, 67])).toBeLessThan(0);
        expect(compareVersions([4, 2, 67], [4, 2, 67])).toBe(0);
    });

    it('takes the lowest version a range lets in, and refuses a range it cannot read', () => {
        for (const range of ['5.7.284', '^5.7.284', '~5.7.284', '>=5.7.284', ' ^5.7.284 ']) expect(lowestAllowed(range), range).toEqual([5, 7, 284]);
        for (const range of ['latest', '*', '<6.0.0', '^3.11.174 || ^5.7.284', 'https://example.com/pdf.tgz', '', undefined]) expect(lowestAllowed(range), String(range)).toBeNull();
    });

    it('passes a range and an installed copy at or above the floor', () => {
        expect(pdfjsVersionProblems({ declared: '^6.5.438', installed: '6.5.438' })).toEqual([]);
        expect(pdfjsVersionProblems({ declared: `^${PDFJS_FLOOR}`, installed: PDFJS_FLOOR })).toEqual([]);
    });

    it('fails 3.11 and 5.7 (each has a flaw), a range that lets them in, a stale installed copy, and anything it cannot read', () => {
        expect(pdfjsVersionProblems({ declared: '^3.11.174', installed: '6.5.438' })).toEqual(['package.json lets in pdfjs-dist 3.11.174, below 6.2.108']);
        expect(pdfjsVersionProblems({ declared: '^6.5.438', installed: '5.7.284' })).toEqual(['the installed pdfjs-dist is 5.7.284, below 6.2.108']);
        expect(pdfjsVersionProblems({ declared: '>=6.2.107', installed: '6.2.107' })).toHaveLength(2);
        expect(pdfjsVersionProblems({ declared: 'latest', installed: undefined })).toHaveLength(2);
    });

    it('passes on this repository: package.json and node_modules', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        const installed = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/pdfjs-dist/package.json'), 'utf8')).version;
        expect(pdfjsVersionProblems({ declared: pkg.dependencies?.['pdfjs-dist'] ?? pkg.devDependencies?.['pdfjs-dist'], installed })).toEqual([]);
    });
});
