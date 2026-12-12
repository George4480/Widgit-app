# The start menu

The page the website opens to: the heading "What would you like to do?" and four equal choices, **See Song**, **Rhythm**, **Pitch** and **Notation**. See Song is the app as it is, one selection away. Rhythm, Pitch and Notation are three new areas beside it, not features inside it.

This folder is the visual specification. The page that ships is built from it and tested against it.

| File | What it is |
|---|---|
| `start-menu-mock.png` | The mock-up, 2920 × 1760 px: a computer window (1280 × 720) and a phone (390 × 800) side by side, rendered from `index.html`. It carries no metadata chunks. It shows the two widths that matter most; the tablet layout (two by two) is specified by the reference page alone. |
| `index.html` | A reference page that renders the mock-up at any window size: static HTML and CSS, no script. Open it from a checkout, or with `npm run dev` at `/docs/design/start-menu/`. |

**Words and pictures.** The pictures and lines for Rhythm, Pitch and Notation were supplied by the owner; the lines are from the owner's overview of the three areas ("Say, clap and read rhythm patterns", "Solfege, letter names and singing", "Reading music on the staff"). The line under See Song is still a placeholder, written from the site's own description. In this reference page the See Song picture is the logo's mark, cut from the logo master (`docs/brand/seesong-logo.png`) by CSS, so the reference holds no second copy of that artwork; the real page uses a file cut from the same master (step 2).

**Order.** Rhythm, Notation, Pitch, See Song. The owner answered "Rhythm, notation pitch seesong"; this reads it literally, so the app is last and Notation comes before Pitch. It is the third order the owner has given: the overview sheet has Rhythm, Pitch, Notation, and an earlier listing in conversation was Pitch, Rhythm, See Song, Notation. Changing it moves one list item here and the same one in the page that ships, and the tests that name the order (step 2) fail until they follow. Two things to look at on a phone before the menu opens to the public (slice F): See Song becomes the bottom row, so the existing audience scrolls to it; and Notation is second but is built last, so until it has content its tile leads to a placeholder.

## What the real page must do

**Layout.** Four equal square cards in a row (gap 20 to 40 px, at most 1120 px wide) at 1000 px and wider; two by two from 701 to 999 px (at most 560 px wide); below that, four rows with a 128 px card at the left and the words beside it. The heading is centred above them. When the choices are taller than the window the page grows and scrolls, so the heading is never pushed out of reach. Nothing else is on the page: no Teaching Tools layer, dashboard or second menu.

**Cards.** Each choice is one link wrapping the picture, the word and the line, so the whole card is the target. Its name is the word and its description the line ("See Song, link, Turn symbol songboards into karaoke videos"). Nothing inside a card is a second control. One Tab stop per card, in the order Rhythm, Notation, Pitch, See Song; Enter follows the link; the focus ring is drawn on the card.

**Look.** The product tokens in `src/ui/tokens.css`: Andika, background `#f0f8ff`, card `#c7c3ff` with a `#9d97ef` edge and a 24 px radius, text `#1b1740` and `#4a4784`, focus ring `rgba(79, 70, 229, 0.45)`. The pictures use the logo's own look: a white rounded square with a dark outline over its four colour blocks, subjects drawn with a white halo. The page follows the stored theme (`wm-theme`), else the system preference, and has high-contrast and forced-colours rules like the app. Under reduced motion nothing moves on hover.

**Fit.** No sideways scroll at 320 px; targets at least 44 px; text at least 4.5:1 against its background in every theme.

## How it ships (`docs/delivery-plan.md`, slice C)

1. **Step 1, plumbing (no visible change).** The app moves to `/seesong/`, its tokens and fonts move to `src/ui/tokens.css`, and `/` sends visitors to the app unless the address has `?menu`. Nothing a teacher uses changes.
2. **Step 2, the hub.** The page itself, from this reference. It shows at `/?menu` and nowhere else, so no bookmark changes until the owner says. Rhythm, Pitch and Notation lead to small placeholder pages until the slices that fill them (Rhythm, then Pitch, then Notation) arrive.
3. **Launch (slice F).** The `?menu` condition is removed, only when the owner says. Then the menu is the entry page, so it also needs the analytics script the app has, and the app's header needs its way back to the menu (a small link, placed after the owner has seen a screenshot).

## Where the pictures come from

The Rhythm, Pitch and Notation pictures were supplied by the owner: three pictures kept exactly as supplied (`docs/brand/start-menu-pictures/`), each the logo's frame holding the area's drawing on a lavender plate, with the area's name beneath. `docs/brand/make-hub-icons.py` cuts the frame alone out of each (the plate and the name are left out: the card writes its own word, as text), clears the corners so the card's colour shows there, and scales it to 560 px (`src/hub/icons/`). **The supplied files carry signed content credentials (C2PA). They say that each picture was "Created by Google Generative AI" (digital source type: trained algorithmic media), that an imperceptible SynthID watermark was added, and that the last step was a transcode by Google. They also list input images, several with no credentials of their own, and the files do not say what those were. The cut pictures carry no metadata, and whether they still carry the watermark is not known, so this paragraph, and the provenance records that arrive with step 2, are where all this is written down. Which licence the owner holds the pictures under is the owner's to state.** The owner states that no third-party material was an input to any of them (stated 2026-12-12 for the three menu pictures, the seven rhythm cards, the overview sheet and the eight Pitch bell cards; the files do not let anyone check it), and that the site needs no credit for how they were made. How the pictures were prompted is not recorded.

Before any picture ships under `src/`, it gets a provenance record (creator, date, method, licence, hash) in `src/art/PROVENANCE.json`, and a check fails the build for one without a record (step 2).
