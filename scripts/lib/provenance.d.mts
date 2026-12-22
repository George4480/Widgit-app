export const RECORDS: string;
export const LICENCES: string[];
export const UNVERIFIED: string;
export function isCovered(file: string): boolean;
export function sha256(bytes: Uint8Array | string): string;
export interface ProvenanceRecord {
    path: string;
    sha256: string;
    creator: string;
    date: string;
    method: string;
    licence: string;
    thirdParty: boolean;
    derivedFrom?: string;
    source?: string;
    attribution?: string;
    note?: string;
    /** Who holds the copyright in the file, or "unverified". */
    copyright: string;
    /** What lets the file be published here, or "unverified". */
    permission: string;
}
/** One folder whose files have no records of their own: the tests' pictures, an example. */
export interface ProvenanceSet {
    where: string;
    what: string;
    creator: string;
    copyright: string;
    permission: string;
    licence: string;
    shows?: string[];
    note?: string;
}
export interface ProvenanceAudit {
    date: string;
    checked: string[];
    notChecked: string[];
}
export interface ProvenanceRecords {
    files?: ProvenanceRecord[];
    sets?: ProvenanceSet[];
    audit?: ProvenanceAudit;
}
export function provenanceProblems(
    records: ProvenanceRecords | undefined,
    files: string[],
    read: (path: string) => Uint8Array | string,
): string[];
export function awaitingOwner(records: ProvenanceRecords | undefined): string[];
export function unverifiedRights(records: ProvenanceRecords | undefined): string[];
