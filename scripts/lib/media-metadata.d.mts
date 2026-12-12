// Types for media-metadata.mjs, for the TypeScript files that import it.
export const SUPPLIED_ORIGINALS: string[];
export function pngMetadata(bytes: Uint8Array): string[];
export function jpegMetadata(bytes: Uint8Array): string[];
export function pngSuppliedMetadata(bytes: Uint8Array): string[];
export function jpegSuppliedMetadata(bytes: Uint8Array): string[];
export function mediaMetadataProblems(files: string[], read: (file: string) => Uint8Array): string[];
