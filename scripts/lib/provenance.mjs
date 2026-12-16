// Where every picture, sound and font that ships came from
// (docs/delivery-plan.md, process rule 4). src/art/PROVENANCE.json has one record
// for each such file under src/, docs/, public/, seesong/ and resource-creator/, or at the repository's
// root: who made it, when it was added, how,
// under which licence, and whether it is someone else's. scripts/check-repo.mjs
// fails a file with no record, a record with no file, and a file that has
// changed since it was recorded, so a picture cannot arrive without its origin
// written down, and the origin cannot go stale unseen.
import crypto from 'node:crypto';

export const RECORDS = 'src/art/PROVENANCE.json';

/** The pictures, sounds, video and fonts a record is needed for, by file ending. */
const MEDIA = /\.(?:png|apng|jpe?g|gif|webp|avif|bmp|tiff?|heic|svgz?|ico|wav|mp3|ogg|oga|ogv|opus|m4a|aac|flac|aiff?|midi?|mp4|m4v|webm|mov|woff2?|ttf|otf|eot)$/i;

/**
 * The files that need a record: those pictures, sounds and fonts anywhere under src/, docs/, public/ (what the
 * build copies as it is) or seesong/ and resource-creator/ (the app's pages), or at the repository's root. Not tests' fixtures and
 * goldens (test/), nor the examples (examples/), which document their own origin.
 */
export const isCovered = (file) =>
    (/^(?:src|docs|public|seesong|resource-creator)\//.test(file) || !file.includes('/')) && MEDIA.test(file);

/**
 * A licence is one this list knows. "owner to state" is the honest value for the
 * repository owner's own artwork, and for artwork made for them, until they say
 * which licence it is under; it is never allowed on someone else's work.
 */
export const LICENCES = ['MIT', 'CC0-1.0', 'SIL OFL 1.1', 'owner to state'];
const FIELDS = new Set(['path', 'sha256', 'creator', 'date', 'method', 'licence', 'thirdParty', 'derivedFrom', 'source', 'attribution', 'note']);
const text = (v) => typeof v === 'string' && v.trim().length >= 3;

export const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/**
 * What is wrong with the records, given the files that exist (their paths) and a
 * way to read one's bytes. An empty list means the records are complete and current.
 */
export function provenanceProblems(records, files, read) {
    const problems = [];
    const list = Array.isArray(records?.files) ? records.files : [];
    if (!Array.isArray(records?.files)) problems.push(`${RECORDS} has no "files" list.`);
    const seen = new Map();
    for (const r of list) {
        const where = `${RECORDS}: ${r?.path ?? '(a record with no path)'}`;
        if (!text(r?.path)) { problems.push(`${where}: "path" is missing.`); continue; }
        if (seen.has(r.path)) problems.push(`${where}: recorded twice.`);
        seen.set(r.path, r);
        for (const key of Object.keys(r)) if (!FIELDS.has(key)) problems.push(`${where}: unknown field "${key}".`);
        if (!/^[0-9a-f]{64}$/.test(r.sha256 ?? '')) problems.push(`${where}: "sha256" must be 64 hex digits.`);
        if (!text(r.creator)) problems.push(`${where}: "creator" is missing.`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '')) problems.push(`${where}: "date" must be YYYY-MM-DD.`);
        if (!text(r.method)) problems.push(`${where}: "method" is missing.`);
        if (!LICENCES.includes(r.licence)) problems.push(`${where}: "licence" must be one of ${LICENCES.join(', ')}.`);
        if (typeof r.thirdParty !== 'boolean') problems.push(`${where}: "thirdParty" must be true or false.`);
        if (r.thirdParty === true) {
            if (r.licence === 'owner to state') problems.push(`${where}: someone else's work needs a licence of its own, not "owner to state".`);
            if (!text(r.source)) problems.push(`${where}: someone else's work needs a "source".`);
            if (!text(r.attribution)) problems.push(`${where}: someone else's work needs an "attribution".`);
        }
    }
    for (const r of list) {
        if (r?.derivedFrom !== undefined && !seen.has(r.derivedFrom)) {
            problems.push(`${RECORDS}: ${r.path}: "derivedFrom" names ${r.derivedFrom}, which has no record.`);
        }
    }
    const present = new Set(files);
    for (const file of files) {
        if (isCovered(file) && !seen.has(file)) problems.push(`${file} has no provenance record in ${RECORDS}.`);
    }
    for (const r of list) {
        if (!text(r?.path)) continue;
        if (!present.has(r.path)) { problems.push(`${RECORDS}: ${r.path} is recorded, but there is no such file.`); continue; }
        if (/^[0-9a-f]{64}$/.test(r.sha256 ?? '') && sha256(read(r.path)) !== r.sha256) {
            problems.push(`${r.path} has changed since it was recorded: update its record (who made this version, and how) in ${RECORDS}.`);
        }
    }
    return problems;
}

/** The files whose licence only the owner can state yet. */
export const awaitingOwner = (records) =>
    (Array.isArray(records?.files) ? records.files : []).filter((r) => r?.licence === 'owner to state').map((r) => r.path);
