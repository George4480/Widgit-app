// pdf.js must be at least 6.2.108.
//
// Two published flaws let a crafted PDF run script in the page when it is opened:
// - CVE-2024-4367 (GHSA-wgrm-67xf-hhpq), in every pdf.js before 4.2.67: it compiled some font outlines into functions
//   with eval. The app opened every PDF with isEvalSupported: false while it used pdf.js 3.11, and a lint rule held
//   every call to that; pdf.js 5 and 6 have no such option, as they compile nothing.
// - GHSA-hq66-cqwq-w95j, in pdf.js 5.6.83 up to 6.2.108.
// So the guard is the version: both the range package.json asks for and the copy installed must be at or above the
// floor, so that neither a downgrade nor a stale node_modules brings a hole back. A flaw found later is npm audit's to
// report; when one is fixed, the floor moves up to the fixed version.

export const PDFJS_FLOOR = '6.2.108';

/** A version's numbers ([4, 2, 67] for '4.2.67'), or null for anything that is not one. */
export function versionOf(text) {
    const m = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?\s*$/.exec(String(text));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Negative, zero or positive as version a is below, at or above version b. */
export function compareVersions(a, b) {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
}

/**
 * The lowest version a package.json range lets in: '5.7.284', '^5.7.284', '~5.7.284' or '>=5.7.284' give 5.7.284.
 * Anything else (a tag, a URL, an OR of ranges, an upper bound alone) gives null: it can't be shown to keep the floor.
 */
export function lowestAllowed(range) {
    const m = /^\s*(?:\^|~|>=)?\s*(v?\d+\.\d+\.\d+(?:[-+][^\s]*)?)\s*$/.exec(String(range ?? ''));
    return m ? versionOf(m[1]) : null;
}

/** What is wrong, if anything, with the pdf.js package.json asks for (`declared`) and the one installed (`installed`). */
export function pdfjsVersionProblems({ declared, installed }) {
    const floor = versionOf(PDFJS_FLOOR);
    const problems = [];
    const lowest = lowestAllowed(declared);
    if (!lowest) problems.push(`package.json asks for pdfjs-dist "${declared ?? '(nothing)'}": give a version or a ^, ~ or >= range of one, at least ${PDFJS_FLOOR}`);
    else if (compareVersions(lowest, floor) < 0) problems.push(`package.json lets in pdfjs-dist ${lowest.join('.')}, below ${PDFJS_FLOOR}`);
    const have = versionOf(installed);
    if (!have) problems.push(`the installed pdfjs-dist has no version ("${installed ?? '(not installed)'}")`);
    else if (compareVersions(have, floor) < 0) problems.push(`the installed pdfjs-dist is ${have.join('.')}, below ${PDFJS_FLOOR}`);
    return problems;
}
