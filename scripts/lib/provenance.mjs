// Where every picture, sound and font that ships came from
// (docs/delivery-plan.md, process rule 4). src/art/PROVENANCE.json has one record
// for each such file under src/, docs/, public/, seesong/ and resource-creator/, or at the repository's
// root: who made it, when it was added, how,
// under which licence, and whether it is someone else's. scripts/check-repo.mjs
// fails a file with no record, a record with no file, and a file that has
// changed since it was recorded, so a picture cannot arrive without its origin
// written down, and the origin cannot go stale unseen.
//
// The rights in a file are recorded apart from how it was made: who holds its
// copyright, and what lets it be published here. Neither follows from the code's
// licence, nor from what a file's own credentials say of how it was made, so each
// is "unverified" until someone who can say has said. The folders the records do
// not list file by file (the tests' pictures, the examples) each have one entry
// under "sets", and "audit" says what a reading of the whole checked, and did not.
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

/**
 * What a record says of a right nobody has yet established: who holds the copyright in a file, or what lets it be
 * published here. It is the honest value until the person who can state it has, and it is never allowed on someone
 * else's work, whose holder and licence must be known before the file arrives.
 */
export const UNVERIFIED = 'unverified';

const FIELDS = new Set([
    'path', 'sha256', 'creator', 'date', 'method', 'licence', 'thirdParty', 'derivedFrom', 'source', 'attribution', 'note',
    'copyright', 'permission',
]);
const SET_FIELDS = new Set(['where', 'what', 'creator', 'copyright', 'permission', 'licence', 'shows', 'note']);
const AUDIT_FIELDS = new Set(['date', 'checked', 'notChecked']);
const text = (v) => typeof v === 'string' && v.trim().length >= 3;
const texts = (v) => Array.isArray(v) && v.length > 0 && v.every(text);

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
        if (!text(r.copyright)) problems.push(`${where}: "copyright" is missing: who holds it, or "${UNVERIFIED}".`);
        if (!text(r.permission)) problems.push(`${where}: "permission" is missing: what lets the file be published here, or "${UNVERIFIED}".`);
        // A licence nobody has stated gives no permission, and a permission needs a licence that says so.
        if (text(r.permission) && LICENCES.includes(r.licence) && (r.licence === 'owner to state') !== (r.permission === UNVERIFIED)) {
            problems.push(r.licence === 'owner to state'
                ? `${where}: with the licence "owner to state", "permission" can only be "${UNVERIFIED}".`
                : `${where}: "permission" is "${UNVERIFIED}", but the licence is ${r.licence}: say what the licence allows, or make the licence "owner to state".`);
        }
        if (r.thirdParty === true) {
            if (r.licence === 'owner to state') problems.push(`${where}: someone else's work needs a licence of its own, not "owner to state".`);
            if (r.copyright === UNVERIFIED) problems.push(`${where}: someone else's work needs its copyright holder named, not "${UNVERIFIED}".`);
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
    problems.push(...setProblems(records, files, seen), ...auditProblems(records));
    return problems;
}

/**
 * What is wrong with the sets: one entry for each folder whose files have no records of their own (the tests'
 * pictures, the examples), saying what the files are, who made them and what is known of the rights in them.
 * A set is not a way round a record: a folder with a file that needs its own cannot be a set.
 * And the sets leave nothing out: once a record has sets, every other picture, sound or font must be in one of them.
 */
function setProblems(records, files, recorded) {
    if (records?.sets === undefined) return [];
    if (!Array.isArray(records.sets)) return [`${RECORDS}: "sets" must be a list.`];
    const problems = [];
    const seen = new Set();
    for (const s of records.sets) {
        const where = `${RECORDS}: the set ${s?.where ?? '(with no "where")'}`;
        if (!text(s?.where) || !s.where.endsWith('/')) { problems.push(`${where}: "where" must be a folder, ending in "/".`); continue; }
        if (seen.has(s.where)) problems.push(`${where}: recorded twice.`);
        seen.add(s.where);
        for (const key of Object.keys(s)) if (!SET_FIELDS.has(key)) problems.push(`${where}: unknown field "${key}".`);
        for (const key of ['what', 'creator', 'copyright', 'permission', 'licence']) {
            if (!text(s[key])) problems.push(`${where}: "${key}" is missing.`);
        }
        const inside = files.filter((f) => f.startsWith(s.where));
        if (!inside.length) problems.push(`${where}: there are no files in that folder.`);
        const own = inside.find((f) => isCovered(f));
        if (own) problems.push(`${where}: ${own} needs a record of its own, so its folder cannot be a set.`);
        if (s.shows !== undefined) {
            if (!texts(s.shows)) problems.push(`${where}: "shows" must be a list of recorded files or their folders.`);
            else for (const shown of s.shows) {
                const known = recorded.has(shown) || (shown.endsWith('/') && [...recorded.keys()].some((p) => p.startsWith(shown)));
                if (!known) problems.push(`${where}: "shows" names ${shown}, which has no record.`);
            }
        }
    }
    // Nothing is left out: a picture, sound or font that needs no record of its own is still in a folder a set names.
    // Said once for each folder, with how many of its files and the first of them.
    const loose = new Map();
    for (const f of files) {
        if (!MEDIA.test(f) || isCovered(f) || [...seen].some((folder) => f.startsWith(folder))) continue;
        const folder = f.slice(0, f.lastIndexOf('/') + 1);
        loose.set(folder, [...(loose.get(folder) ?? []), f]);
    }
    for (const [folder, inside] of loose) {
        problems.push(`${RECORDS}: ${inside[0]}${inside.length > 1 ? ` and ${inside.length - 1} more` : ''} in ${folder} ${inside.length > 1 ? 'are' : 'is'} in no set: add a set for the folder, saying what the files are, who made them and what is known of the rights in them.`);
    }
    return problems;
}

/** What is wrong with the audit note: the day of a reading of the whole record, what it checked and what it did not. */
function auditProblems(records) {
    const a = records?.audit;
    if (a === undefined) return [];
    const where = `${RECORDS}: "audit"`;
    if (a === null || typeof a !== 'object' || Array.isArray(a)) return [`${where} must be an object.`];
    const problems = [];
    for (const key of Object.keys(a)) if (!AUDIT_FIELDS.has(key)) problems.push(`${where}: unknown field "${key}".`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? '')) problems.push(`${where}: "date" must be YYYY-MM-DD.`);
    if (!texts(a.checked)) problems.push(`${where}: "checked" must list what was checked.`);
    if (!texts(a.notChecked)) problems.push(`${where}: "notChecked" must list what was not: an audit that names nothing it left out is not believed.`);
    return problems;
}

/** The files whose licence only the owner can state yet. */
export const awaitingOwner = (records) =>
    (Array.isArray(records?.files) ? records.files : []).filter((r) => r?.licence === 'owner to state').map((r) => r.path);

/** The files and sets in which a right is still unverified: the copyright holder, or what lets them be published here. */
export const unverifiedRights = (records) => [
    ...(Array.isArray(records?.files) ? records.files : []).map((r) => ({ at: r?.path, r })),
    ...(Array.isArray(records?.sets) ? records.sets : []).map((r) => ({ at: r?.where, r })),
].filter(({ r }) => r?.copyright === UNVERIFIED || r?.permission === UNVERIFIED).map(({ at }) => at);
