// Source code with everything that is not code blanked: comments, string and template text, and regex literals
// become spaces, newlines kept, so offsets and line numbers still match the source. The repository checks that read
// code (scripts/lib/layers.mjs, and the tests that look for a name in the app's code) use it so that a word in a
// comment or a message is not taken for a use. A name built at run time is beyond any check like this.

/** Code characters after which a `/` starts a regex literal, not a division. */
const BEFORE_REGEX = new Set([...'(,=:[!&|?{};+-*%<>~^']);
/** `n++ /` and `n-- /`: a slash after an increment or decrement divides, whatever character it follows. */
const AFTER_UPDATE = /(?:\+\+|--)\s*$/;
const KEYWORD_BEFORE_REGEX = /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/;

/**
 * The source with comments, string and template text and regex literals blanked
 * to spaces. Newlines are kept, so offsets and line numbers match the source.
 */
export function codeOnly(src) {
    const out = src.split('');
    const blank = (from, to) => {
        for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
    };
    // A template literal's ${ } holds code: the brace depth at each open one.
    const templates = [];
    let depth = 0;
    let i = 0;
    let last = ''; // the last code character that isn't white space

    const skipQuoted = (quote) => {
        const start = ++i;
        while (i < src.length && src[i] !== quote && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1;
        blank(start, i);
        i++;
        last = quote;
    };
    // From inside a template literal to its closing backtick or its next ${.
    const skipTemplate = () => {
        const start = i;
        while (i < src.length && src[i] !== '`') {
            if (src[i] === '\\') { i += 2; continue; }
            if (src[i] === '$' && src[i + 1] === '{') {
                blank(start, i);
                templates.push(depth++);
                i += 2;
                last = '{';
                return;
            }
            i++;
        }
        blank(start, i);
        i++;
        last = '`';
    };
    const skipRegex = () => {
        const start = ++i;
        let inClass = false;
        while (i < src.length && src[i] !== '\n') {
            if (src[i] === '\\') { i += 2; continue; }
            if (src[i] === '[') inClass = true;
            else if (src[i] === ']') inClass = false;
            else if (src[i] === '/' && !inClass) break;
            i++;
        }
        blank(start, i);
        i++;
        last = '/';
    };

    while (i < src.length) {
        const c = src[i];
        const next = src[i + 1];
        if (c === '/' && next === '/') {
            const end = src.indexOf('\n', i);
            const stop = end === -1 ? src.length : end;
            blank(i, stop);
            i = stop;
        } else if (c === '/' && next === '*') {
            const end = src.indexOf('*/', i + 2);
            const stop = end === -1 ? src.length : end + 2;
            blank(i, stop);
            i = stop;
        } else if (c === '"' || c === "'") {
            skipQuoted(c);
        } else if (c === '`') {
            i++;
            skipTemplate();
        } else if (c === '/' && !AFTER_UPDATE.test(src.slice(Math.max(0, i - 8), i))
            && (last === '' || BEFORE_REGEX.has(last) || KEYWORD_BEFORE_REGEX.test(src.slice(Math.max(0, i - 16), i).trimEnd()))) {
            skipRegex();
        } else if (c === '}' && templates.length && depth - 1 === templates[templates.length - 1]) {
            // The end of a template literal's ${ }: back into its text.
            templates.pop();
            depth--;
            i++;
            skipTemplate();
        } else {
            if (c === '{') depth++;
            else if (c === '}') depth--;
            if (!/\s/.test(c)) last = c;
            i++;
        }
    }
    return out.join('');
}
