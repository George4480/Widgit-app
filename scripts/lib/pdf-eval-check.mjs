// Every pdf.js getDocument call must pass isEvalSupported: false.
//
// pdf.js 3.x compiles some font outlines into functions with eval unless told
// not to, and a crafted PDF can use that to run script in the page
// (CVE-2024-4367, GHSA-wgrm-67xf-hhpq; fixed in pdf.js 4.2.67). The published
// workaround for 3.x is isEvalSupported: false.
//
// This check reads code only: comments, strings and regex literals are blanked
// first. Each use of the name getDocument must be one of:
//   - a direct call, getDocument(...) or lib.getDocument(...), whose one
//     argument is an object literal (a type assertion after it is allowed) whose
//     last top-level isEvalSupported property is exactly false, with no spread
//     after that property;
//   - a binding that keeps the name, as in { getDocument } (then each call made
//     through it is checked as a direct call);
//   - a typeof.
// Anything else (an alias, a renaming destructure or import, .call or .bind,
// an optional or non-null call) is reported, because the options passed
// through it can't be seen here. So is a string that is exactly 'getDocument',
// which can only serve to look the function up by name. A name built at run
// time can't be seen by a check like this one.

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

/** The index of the bracket that closes the one at `open`, or -1. */
function closing(code, open) {
    let depth = 0;
    for (let k = open; k < code.length; k++) {
        if ('([{'.includes(code[k])) depth++;
        else if (')]}'.includes(code[k]) && --depth === 0) return k;
    }
    return -1;
}

/** The top-level properties of the object literal from `open` to `close`: [start, end] pairs. */
function properties(code, open, close) {
    const props = [];
    let depth = 0;
    let start = open + 1;
    for (let k = open + 1; k < close; k++) {
        if ('([{'.includes(code[k])) depth++;
        else if (')]}'.includes(code[k])) depth--;
        else if (code[k] === ',' && depth === 0) {
            props.push([start, k]);
            start = k + 1;
        }
    }
    if (code.slice(start, close).trim()) props.push([start, close]);
    return props;
}

/** Why a direct call's arguments are unsafe, or null if they are safe. */
function unsafeArguments(src, code, open) {
    const close = closing(code, open);
    const argStart = code.slice(open + 1).search(/\S/) + open + 1;
    const objEnd = code[argStart] === '{' ? closing(code, argStart) : -1;
    // One object literal, then only a type assertion and an optional trailing comma.
    if (close === -1 || objEnd === -1
        || !/^\s*(?:(?:as|satisfies)\s+[^,()]+?)?\s*,?\s*$/.test(code.slice(objEnd + 1, close))) {
        return 'getDocument must be given one object literal that sets isEvalSupported: false';
    }
    const props = properties(code, argStart, objEnd);
    // A key is read from the source, so a quoted key counts; its value from code.
    const keyOf = ([a, b]) => {
        const colon = code.indexOf(':', a);
        if (colon === -1 || colon >= b) return null;
        const key = /^\s*(['"]?)([\w$]+)\1\s*$/.exec(src.slice(a, colon));
        return key ? { key: key[2], value: code.slice(colon + 1, b) } : null;
    };
    const last = props.findLastIndex((p) => keyOf(p)?.key === 'isEvalSupported');
    if (last === -1 || !/^\s*false\s*$/.test(keyOf(props[last]).value)) {
        return 'getDocument is called without isEvalSupported: false';
    }
    if (props.slice(last + 1).some(([a, b]) => /^\s*\.\.\./.test(code.slice(a, b)))) {
        return 'a spread after isEvalSupported: false can turn it back on; put the flag last';
    }
    return null;
}

/** Unsafe uses of getDocument in one file's source: [{ line, message }]. */
export function unsafeGetDocumentCalls(src) {
    const code = codeOnly(src);
    const found = [];
    const lineAt = (index) => code.slice(0, index).split('\n').length;
    const indirect = 'call getDocument directly, as getDocument({ ... }), so this check can see its options';
    for (let m, name = /\bgetDocument\b/g; (m = name.exec(code));) {
        const before = code.slice(0, m.index).trimEnd();
        const after = code.slice(m.index + m[0].length);
        const paren = /^\s*\(/.exec(after);
        if (paren) {
            const message = unsafeArguments(src, code, m.index + m[0].length + paren[0].length - 1);
            if (message) found.push({ line: lineAt(m.index), message });
        } else if (/[{,]$/.test(before) && /^\s*[,}]/.test(after)) {
            // { getDocument }: the name is kept, so its calls are checked as direct calls.
        } else if (!/\btypeof\s+(?:[\w$]+\s*\??\.\s*)*$/.test(before)) {
            found.push({ line: lineAt(m.index), message: indirect });
        }
    }
    // A string in code (codeOnly keeps its quotes) that is exactly the name, as
    // in lib['getDocument'] or Reflect.get(lib, 'getDocument').
    for (let m, quoted = /(['"`])getDocument\1/g; (m = quoted.exec(src));) {
        if (code[m.index] === m[1]) found.push({ line: lineAt(m.index), message: indirect });
    }
    return found.sort((a, b) => a.line - b.line);
}
