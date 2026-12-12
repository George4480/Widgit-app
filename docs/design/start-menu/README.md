# The start menu

The page the website opens to: the heading "What would you like to do?" and four equal choices, **See Song**, **Rhythm**, **Pitch** and **Notation**. See Song is the app as it is, one selection away. Rhythm, Pitch and Notation are three new areas beside it, not features inside it.

This folder is the visual specification. The page that ships (the site's root page, `index.html`, with `src/hub/`) is built from it and tested against it: `test/e2e/hub.spec.ts` lays the two side by side at 1280 × 720, 768 × 1024 and 390 × 800 and requires every box to match to within half a pixel and nearly every pixel to agree.

| File | What it is |
|---|---|
| `start-menu-mock.png` | The mock-up, 2920 × 1760 px: a computer window (1280 × 720) and a phone (390 × 800) side by side, rendered from `index.html`. It carries no metadata chunks. It shows the two widths that matter most; the tablet layout (two by two) is specified by the reference page alone. |
| `index.html` | The reference page the mock-up was made from, which opens at any window size: static HTML and CSS, no script. Open it from a checkout, or with `npm run dev` at `/docs/design/start-menu/`. |

**Words and pictures.** The pictures and lines for Rhythm, Pitch and Notation were supplied by the owner; the lines are from the owner's overview of the three areas ("Say, clap and read rhythm patterns", "Solfege, letter names and singing", "Reading music on the staff"). The line under See Song is still a placeholder, written from the site's own description. In this reference page the See Song picture is the logo's mark, cut from the logo master (`docs/brand/seesong-logo.png`) by CSS, so the reference holds no second copy of that artwork; the real page uses a file cut from the same master (step 2).

**Order.** See Song, Rhythm, Pitch, Notation: the app that exists first, then the three new areas in the order of the owner's overview (rhythm, then pitch, then the staff). The owner's own listing in conversation was Pitch, Rhythm, See Song, Notation; which order ships is the owner's call, and changing it moves one list item.

## What the real page must do

**Layout.** Four equal square cards in a row (gap 20 to 40 px, at most 1120 px wide) at 1000 px and wider; two by two from 701 to 999 px (at most 560 px wide); below that, four rows with a 128 px card at the left and the words beside it. The heading is centred above them. When the choices are taller than the window the page grows and scrolls, so the heading is never pushed out of reach. Nothing else is on the page: no Teaching Tools layer, dashboard or second menu.

**Cards.** Each choice is one link wrapping the picture, the word and the line, so the whole card is the target. Its name is the word and its description the line ("See Song, link, Turn symbol songboards into karaoke videos"). Nothing inside a card is a second control. One Tab stop per card, in the order See Song, Rhythm, Pitch, Notation; Enter follows the link. **The focus is a 4 px outline round the whole card** (picture and words), in the page's primary colour: 5.9:1 against the light page and 6.9:1 against the dark one. The reference page's soft ring (45% indigo) measures 2.05:1, under the 3:1 a focus indicator needs, so the page deliberately differs from the reference there.

**Look.** The product tokens in `src/ui/tokens.css`: Andika, background `#f0f8ff`, card `#c7c3ff` with a `#9d97ef` edge and a 24 px radius, text `#1b1740` and `#4a4784`, focus: a 4 px outline in the primary colour (above). The pictures use the logo's own look: a white rounded square with a dark outline over its four colour blocks, subjects drawn with a white halo. The page follows the stored theme (`wm-theme`), else the system preference, and has high-contrast and forced-colours rules like the app. Under reduced motion nothing moves on hover.

**Fit.** No sideways scroll at 320 px; targets at least 44 px; text at least 4.5:1 against its background in every theme.

## How it ships (`docs/delivery-plan.md`, slice C)

1. **Step 1, plumbing (no visible change).** The app moves to `/seesong/`, its tokens and fonts move to `src/ui/tokens.css`, and `/` sends visitors to the app unless the address has `?menu`. Nothing a teacher uses changes.
2. **Step 2, the hub: built.** The page itself, from this reference, at `/?menu` and nowhere else, so no bookmark changes until the owner says. Rhythm, Pitch and Notation lead to small placeholder pages (`#rhythm`, `#pitch`, `#notation`: a heading, a sentence and a way back) until the slices that fill them (Rhythm, then Pitch, then Notation) arrive.
3. **Launch (slice F).** The `?menu` condition is removed, only when the owner says. Then the menu is the entry page, so it also needs the analytics script the app has, and the app's header needs its way back to the menu (a small link, placed after the owner has seen a screenshot).

## Where the pictures come from

The Rhythm, Pitch and Notation pictures were supplied by the owner: three pictures kept exactly as supplied (`docs/brand/start-menu-pictures/`), each the logo's frame holding the area's drawing on a lavender plate, with the area's name beneath. `docs/brand/make-hub-icons.py` cuts the frame alone out of each (the plate and the name are left out: the card writes its own word, as text), clears the corners so the card's colour shows there, and scales it to 560 px (`src/hub/icons/`). **The supplied files carry signed content credentials (C2PA). They say that each picture was "Created by Google Generative AI" (digital source type: trained algorithmic media), that an imperceptible SynthID watermark was added, and that the last step was a transcode by Google. They also list input images, several with no credentials of their own, and the files do not say what those were. The cut pictures carry no metadata, and whether they still carry the watermark is not known, so this paragraph, and the provenance records in `src/art/PROVENANCE.json`, are where all this is written down. Which licence the owner holds the pictures under, and whether the site should say how they were made, are the owner's to state.** Nothing in them is known to come from a third-party printable, symbol set or board, but the input images are not recorded, so the owner is asked to confirm it; how the pictures were prompted is not recorded either.

The See Song picture is the logo's mark, cut from the master by `docs/brand/make-hub-mark.py` (`src/hub/seesong-mark.png`). Every picture, sound, video and font under `src/`, `docs/`, `public/` and `seesong/`, or at the repository's root, has a provenance record (creator, date, method, licence, whether it is someone else's work, hash) in `src/art/PROVENANCE.json`, and `npm run lint` fails one without a record or whose file has changed since it was recorded. The licence of the owner's logo, and of the pictures made for them, is recorded as "owner to state" until the owner says which licence it is under.
