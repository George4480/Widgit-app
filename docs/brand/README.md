# Brand files

The logo is the owner's (supplied by the owner; who made it is for the owner to state): the eyes-and-quavers mark over "SeeSong". These are the pictures made from it, and the pictures the owner supplied for the start menu.

| File | What it is | Used by |
|---|---|---|
| `docs/brand/seesong-logo.png` | The master: the whole logo, transparent, 1056 × 1360 px. ".co.uk" is taken out, "SeeSong" is centred under the mark, and the off-white background is transparent. | Slides and print. The app does not load it. |
| `src/assets/brand/seesong-logo-light.png` | The master cut to its artwork plus 6 px, scaled to 320 × 420 px, held to 256 colours (about 16 KB; full colour is about 93 KB). | The app bar, on the light theme. |
| `src/assets/brand/seesong-logo-dark.png` | The same, with the wordmark's navy "See" and purple "Song" changed to the app's dark text colour (`#efeeff`) and a lighter purple (`#a99cff`), so they can be read on a dark bar. The mark is unchanged. | The app bar, on the dark theme and in high contrast (whose bar is always dark). |
| `src/assets/brand/favicon-32.png` | The mark's 974 × 974 px square, scaled to 32 × 32 px. | The browser tab. |
| `src/assets/brand/apple-touch-icon.png` | The mark at 140 × 140 px, centred on a 180 × 180 px square of the logo's own off-white (`#f5f3fe`). | A tablet's home screen. |
| `src/hub/seesong-mark.png` | The mark alone, without the wordmark, cut to its artwork, 560 × 560 px, held to 256 colours (about 23 KB). Made by `make-hub-mark.py`. | The start menu's See Song card. |
| `docs/brand/start-menu-pictures/{rhythm,pitch,notation}.jpg` | The three pictures the owner supplied for the start menu, 2048 px square, kept exactly as supplied (about 1 MB in all, so the content credentials in each file can still be verified). Each is the logo's frame holding the area's drawing on a lavender plate, with the area's name beneath. Not made from the logo: their credentials say they were created by Google Generative AI. | Cut into the three pictures below by `make-hub-icons.py`. |
| `src/hub/icons/{rhythm,pitch,notation}.png` | The frame alone, without the plate and the name, corners clear, 560 × 560 px, held to 256 colours (23 to 27 KB). Made by `make-hub-icons.py`. | The start menu's Rhythm, Pitch and Notation cards. |
| `docs/brand/rhythm-cards/{beet,cherry,pineapple,avocado,shh}.jpg` | The five rhythm cards the owner supplied for the first Rhythm sets, 2048 px square, kept exactly as supplied (about 1.8 MB in all, so the content credentials in each file can still be verified). Each is a white frame on a lavender plate holding a character, its note shape and its syllables: Beet (a crotchet, *ta*), Cherry (two quavers, *ta di*), Pineapple (a triplet, *ta ki da*), Avocado (four semiquavers, *ta ka di mi*) and Shh (a bell with a finger to its lips: a beat of silence). The fruit characters are the early years version of the rhythm syllables. | Not loaded by the app: `make-card-art.py` makes the copies it draws from them. |
| `docs/brand/pitch-cards/{do,re,mi,fa,sol,la,ti,do-high}.jpg` | The eight bell cards the owner supplied for Pitch, 2048 px square, kept exactly as supplied (about 2.7 MB in all, content credentials intact). Each is a white frame on a peach plate holding a bell character and its solfege word: do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink, and a high do, red with a gold crown. | Not loaded by the app: `make-card-art.py` makes the copies it draws from them. |
| `docs/brand/rhythm-cards/{ta,ta-di,ta-ka-di-mi,ta-ka-di,ta-di-mi,ta-mi,ta-a,ta-a-a-a}.jpg`, `docs/brand/pitch-cards/hand-{do,re,mi,fa,sol,la,ti,do-high}.jpg` | The syllable cards (a note shape and its syllables, black on white in a lavender plate) and the hand-sign cards (a coloured hand and its solfege word, on a peach plate) the owner supplied on 2026-12-16, 2048 px square, kept exactly as supplied. | Not loaded by the app: `make-card-art.py` makes the copies it draws from them (`src/teach/cards/<name>.jpg`, 1024 px, for the syllables and hand signs too). |
| `docs/brand/pitch-cards/hand-{do,re,mi,fa,sol,la,ti,do-high}-bare.jpg` | The same eight hand signs with no word beneath them, supplied by the owner on 2026-12-16, 2048 px square, kept as supplied; `src/teach/cards/hand-<n>-bare.jpg` are their 1024 px copies. | The hand-signs screen's "Show the word" box, off. |
| `src/teach/cards/{do,re,mi,fa,sol,la,ti,do-high}.jpg` | The whole of each bell card, scaled to 1024 × 1024 px, JPEG at quality 88, no metadata (about 90 to 98 KB each). Made by `make-card-art.py`. | The Pitch board maker: a tile's picture. |
| `src/teach/cards/{beet,cherry,pineapple,avocado,shh}.jpg` | The whole of each card, scaled to 1024 × 1024 px, JPEG at quality 88 with full-resolution colour (92 to 155 KB), no metadata. Made by `make-card-art.py`. | Every Rhythm set: a tile's picture. |

On a dark page, use `seesong-logo-dark.png`; the master's navy "See" cannot be seen on one.

## If the artwork changes

Replace `seesong-logo.png`, then make the two app-size pictures again with `make-app-logos.py` and the start menu's
See Song picture with `make-hub-mark.py`. To change a rhythm card, put the new supplied file in `rhythm-cards/` (as supplied, not re-saved) and run `make-card-art.py`, which needs only Pillow. To change a Rhythm, Pitch or Notation picture on the start menu, put the new supplied file in
`start-menu-pictures/` (as supplied, not re-saved) and run `make-hub-icons.py`, which checks that the three are laid out
alike and that each cut comes out as these did. The command is at the top of each script; they need Pillow (and the hub scripts NumPy),
and are not part of the build. Every picture, sound, video and font under `src/`, `docs/`, `public/` and `seesong/` (and at the repository's
root) has a record of where it came from in `src/art/PROVENANCE.json`, which `npm run lint` checks, so a changed
picture needs its record changed in the same commit. Test C18 checks the two app-size pictures against the master
(same size, the light one the master made smaller, the dark one the same mark with a light wordmark) and reads the
wordmark's contrast against each bar, so a picture that has drifted from the master or cannot be read on its bar fails
the suite. It does not look at the start menu's mark: that is held to its record's SHA-256, and to the start menu's
comparison with its reference page (`test/e2e/hub.spec.ts`). The two small icons are made once with a Lanczos scaler
and are not regenerated by the script.

A picture that ships carries only its picture: no EXIF, XMP, content credentials, comment, colour profile or thumbnail, and nothing hidden between its scans or after its end. The files the owner supplied are kept exactly as supplied in `start-menu-pictures/`, `rhythm-cards/` and `pitch-cards/`, so their credentials still verify, but they are not exempt: they may carry only what the supplied files carry (a JFIF header, EXIF limited to the generator's name, the size, an image id and a plain thumbnail, and the credentials), so a location, a camera or its owner, a date, a comment, XMP, an e-mail address or a picture hidden in the credentials fails. The copies made from them carry none of it, which is why each copy's record in `PROVENANCE.json` says what its source's credentials say. `npm run lint` checks every picture under `src/`, `docs/`, `public/` and `seesong/` and at the root (`scripts/lib/media-metadata.mjs`).
