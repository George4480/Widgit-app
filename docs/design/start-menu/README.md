# The start menu

The page the website opens to: the heading "What would you like to do?" and four equal choices, **See Song**, **Rhythm**, **Pitch** and **Notation**. See Song is the app as it is, one selection away. Rhythm, Pitch and Notation are three new areas beside it, not features inside it.

This folder is the visual specification. The page that ships (the site's root page, `index.html`, with `src/hub/`) is built from it and tested against it: `test/e2e/hub.spec.ts` lays the two side by side at 1280 × 720, 768 × 1024 and 390 × 800, and since the band at 1280 × 600 and 820 × 1180 as well, and requires every box to match to within half a pixel and nearly every pixel to agree.

| File | What it is |
|---|---|
| `start-menu-mock.png` | The mock-up, 2920 × 1760 px: a computer window (1280 × 720) and a phone (390 × 800) side by side, rendered from `index.html`. It carries no metadata chunks. It shows the two widths that matter most; the tablet layout (two by two) is specified by the reference page alone. |
| `index.html` | The reference page the mock-up was made from, which opens at any window size: static HTML and CSS, no script. Open it from a checkout, or with `npm run dev` at `/docs/design/start-menu/`. |

**Words and pictures.** The pictures and lines for Rhythm, Pitch and Notation were supplied by the owner; the lines are from the owner's overview of the three areas ("Say, clap and read rhythm patterns", "Solfege, letter names and singing", "Reading music on the staff"). The Pitch line now reads "Solfege, pitch names and singing" (2026-12-16): the owner calls C, D, E … pitches, not letters. The Notation line now reads "Reading music on the stave" (2026-12-22, the owner's word list): the app says stave everywhere else. The mock-up picture was made before that and still shows "letter names". The line under See Song is still a placeholder, written from the site's own description. In this reference page the See Song picture is the logo's mark, cut from the logo master (`docs/brand/seesong-logo.png`) by CSS, so the reference holds no second copy of that artwork; the real page uses a file cut from the same master (step 2).

**Order.** Rhythm, Notation, Pitch, See Song. The owner answered "Rhythm, notation pitch seesong"; this reads it literally, so the app is last and Notation comes before Pitch. It is the third order the owner has given: the overview sheet has Rhythm, Pitch, Notation, and an earlier listing in conversation was Pitch, Rhythm, See Song, Notation. Changing it moves one list item here and the same one in the page that ships, and the tests that name the order (step 2) fail until they follow. Two things to look at on a phone before the menu opens to the public (slice F): See Song becomes the bottom row, so the existing audience scrolls to it; and Notation is second but is built last, so until it has content its tile leads to a placeholder.

## The three lanes' band (2026-12-23)

Over the four choices stands a band: one link, as wide as they are, for the one thing three of them make together, a
tune shown as its rhythm, its notation and its pitch at once. The owner asked for the three lanes to be "the reason and
start option" on 23 December 2026, was sent five pictures of this band, and answered "yes, build the band".

| Part | What it is |
|---|---|
| The picture | A frame of the app's own lanes video: the brief's tune in the middle of its second beat, 16 by 9. `src/hub/lanes-frame.png` is a byte copy of the frame the tests keep (`test/e2e/__goldens__/golden.spec.ts/lanes/360-lanes-beat1.png`), and a test holds the two equal |
| The heading | "See a tune three ways at once" |
| The sentence | "Write a tune once. Its rhythm, its notation and its pitch play together in one video." |
| The button | "Make a three-lane video". It is drawn: the whole band is the link, to Notation's Create |

**Its forms.** The band gives up its own height before the four choices lose theirs.

| Window | The band |
|---|---|
| 1000 px wide or more, about 693 px tall or more | the picture (264 px wide), the heading and the sentence, the button at the right |
| 1000 px wide or more, shorter | the picture smaller, to 128 px; under 620 px tall, no sentence |
| 701 to 999 px wide, 1100 px tall or more | the picture, the words beside it, the button under the words |
| 701 to 999 px wide, shorter | a row: the picture (to 220 px) and the heading |
| 700 px wide or less | a row: the picture (118 px) and the heading, in line with the cards' words |

For a screen reader it is one link, named by its heading and its button's words and described by its sentence. Tab
reaches it before the four cards. Its colours are the cards': the same ground, edge and focus ring, in every look.

`start-menu-mock.png` was made before the band and does not show it. The reference page, `index.html`, has the band
and is the specification the real page is tested against.

## What the real page must do

**Layout.** Four equal square cards in a row (gap 20 to 40 px, at most 1120 px wide) at 1000 px and wider; two by two from 701 to 999 px (at most 560 px wide); below that, four rows with a 128 px card at the left and the words beside it. The heading is centred above them. When the choices are taller than the window the page grows and scrolls, so the heading is never pushed out of reach. Nothing else is on the page: no Teaching Tools layer, dashboard or second menu.

**Cards.** Each choice is one link wrapping the picture, the word and the line, so the whole card is the target. Its name is the word and its description the line ("See Song, link, Turn symbol songboards into karaoke videos"). Nothing inside a card is a second control. One Tab stop per card, in the order Rhythm, Notation, Pitch, See Song; Enter follows the link. **The focus is a 4 px outline round the whole card** (picture and words), in the page's primary colour: 5.9:1 against the light page and 6.9:1 against the dark one. The reference page's soft ring (45% indigo) measures 2.05:1, under the 3:1 a focus indicator needs, so the page deliberately differs from the reference there.

**Look.** The product tokens in `src/ui/tokens.css`: Andika, background `#f0f8ff`, card `#c7c3ff` with a `#9d97ef` edge and a 24 px radius, text `#1b1740` and `#4a4784`, focus: a 4 px outline in the primary colour (above). The pictures use the logo's own look: a white rounded square with a dark outline over its four colour blocks, subjects drawn with a white halo. The page follows the stored theme (`wm-theme`), else the system preference, and has high-contrast and forced-colours rules like the app. Under reduced motion nothing moves on hover.

**Fit.** No sideways scroll at 320 px; targets at least 44 px; text at least 4.5:1 against its background in every theme.

## How it ships (`docs/delivery-plan.md`, slice C)

1. **Step 1, plumbing (no visible change).** The app moves to `/seesong/`, its tokens and fonts move to `src/ui/tokens.css`, and `/` sends visitors to the app unless the address has `?menu`. Nothing a teacher uses changes.
2. **Step 2, the hub: built.** The page itself, from this reference, at `/?menu` and nowhere else, so no bookmark changes until the owner says. Rhythm, Pitch and Notation lead to small placeholder pages (`#rhythm`, `#pitch`, `#notation`: a heading, a sentence and a way back) until the slices that fill them (Rhythm, then Pitch, then Notation) arrive. **Rhythm's page now lists its first three sets** (slice D): one link each to `/seesong/?set=<id>`, a card styled like the menu's, with a sentence above on Full and Backing videos; Pitch and Notation still say "The first sets are being made".
3. **Launch (slice F): done on 2026-12-14, at the owner's instruction.** The `?menu` condition is removed: `/` is the menu, `/?menu` shows the same page, and the menu carries the analytics script the app has. Still open: the app's header has no link back to the menu (the browser's Back button does it), to be placed after the owner has seen a screenshot.

## Where the pictures come from

The Rhythm, Pitch and Notation pictures were supplied by the owner: three pictures kept exactly as supplied (`docs/brand/start-menu-pictures/`), each the logo's frame holding the area's drawing on a lavender plate, with the area's name beneath. `docs/brand/make-hub-icons.py` cuts the frame alone out of each (the plate and the name are left out: the card writes its own word, as text), clears the corners so the card's colour shows there, and scales it to 560 px (`src/hub/icons/`). **The supplied files carry signed content credentials (C2PA). They say that each picture was "Created by Google Generative AI" (digital source type: trained algorithmic media), that an imperceptible SynthID watermark was added, and that the last step was a transcode by Google. They also list input images, several with no credentials of their own, and the files do not say what those were. The cut pictures carry no metadata, and whether they still carry the watermark is not known, so this paragraph, and the provenance records in `src/art/PROVENANCE.json`, are where all this is written down. Which licence the owner holds the pictures under is the owner's to state.** The owner states that no third-party material was an input to any of them (stated 2026-12-12 for the three menu pictures, the seven rhythm cards, the overview sheet and the eight Pitch bell cards; the files do not let anyone check it), and that the site needs no credit for how they were made. How the pictures were prompted is not recorded.

The See Song picture is the logo's mark, cut from the master by `docs/brand/make-hub-mark.py` (`src/hub/seesong-mark.png`). Every picture, sound, video and font under `src/`, `docs/`, `public/` and `seesong/`, or at the repository's root, has a provenance record (creator, date, method, licence, whether it is someone else's work, hash) in `src/art/PROVENANCE.json`, and `npm run lint` fails one without a record or whose file has changed since it was recorded. The licence of the owner's logo, and of the pictures made for them, is recorded as "owner to state" until the owner says which licence it is under.

**Colours (2026-12-14).** The menu and the app have one theme, a mid-dark indigo (`src/ui/tokens.css`); the reference page's colours were updated to it and the mock-up redrawn. The earlier light mock-up is in the history.

**Rhythm (2026-12-14).** The Rhythm tile no longer leads to a page of its own: it opens the board maker, the Rhythm version of the app (`/resource-creator-rhythm/`; on 2026-12-15 the app moved from `/seesong/` to `/resource-creator/`, and the old addresses forward). Pitch and Notation still lead to their placeholder pages.
