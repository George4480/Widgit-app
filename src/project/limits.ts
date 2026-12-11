// Upper bounds a project file must stay inside. Real projects are far below every
// one of them (a three-page, sixty-step song is the largest reference project);
// they exist so that a damaged or hostile file is refused with a message instead
// of exhausting memory while it is read.

export const LIMITS = {
    pages: 1000,
    tilesPerPage: 5000,
    tiles: 20000,
    steps: 50000,
    /** Largest accepted page width or height, in pixels (the largest canvas side browsers allow). */
    pageSide: 32767,
    /** Longest accepted embedded picture, in characters of its data URL. */
    pictureChars: 48 * 1024 * 1024,
} as const;

/** The size a page takes when the file does not give a usable one. It is what the loader has always used. */
export const FALLBACK_PAGE = { width: 800, height: 1100 } as const;
