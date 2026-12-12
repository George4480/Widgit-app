export const RECORDS: string;
export const LICENCES: string[];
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
}
export function provenanceProblems(
    records: { files?: ProvenanceRecord[] } | undefined,
    files: string[],
    read: (path: string) => Uint8Array | string,
): string[];
export function awaitingOwner(records: { files?: ProvenanceRecord[] } | undefined): string[];
