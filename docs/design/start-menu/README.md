# The start menu

The page the website opens to: the heading "What would you like to do?" and three equal choices, **See Song**, **Rhythm** and **Notation**. See Song is the app as it is, one selection away. Rhythm and Notation are two new areas beside it, not features inside it.

This folder is the visual specification. The page that ships is built from it and tested against it.

| File | What it is |
|---|---|
| `start-menu-mock.png` | The approved mock-up, 2920 × 1760 px: a computer window (1280 × 720) and a phone (390 × 800) side by side. It carries no metadata chunks. |
| `index.html` | A reference page that renders the mock-up at any window size: static HTML and CSS, no script. Open it from a checkout, or with `npm run dev` at `/docs/design/start-menu/`. |

**Placeholders.** The words under Rhythm and Notation and their two pictures show the structure; the owner chooses the final ones. The See Song picture is the logo's mark, cut from the logo master (`docs/brand/seesong-logo.png`) by CSS, so there is no second copy of the artwork.

## What the real page must do

**Layout.** Three equal square cards in a row (gap 20 to 48 px, at most 960 px wide) above 700 px; below it, three rows with a 128 px card at the left and the words beside it. The heading is centred above them. Nothing else is on the page: no Teaching Tools layer, dashboard or second menu.

**Cards.** Each choice is one link wrapping the picture, the word and the line, so the whole card is the target. Its name is the word and its description the line ("See Song, link, Turn a songboard into a song video"). Nothing inside a card is a second control. One Tab stop per card, in the order See Song, Rhythm, Notation; Enter follows the link; the focus ring is drawn on the card.

**Look.** The product tokens in `src/ui/tokens.css`: Andika, background `#f0f8ff`, card `#c7c3ff` with a `#9d97ef` edge and a 24 px radius, text `#1b1740` and `#4a4784`, focus ring `rgba(79, 70, 229, 0.45)`. The pictures use the logo's own look: a white rounded square with a dark outline over its four colour blocks, subjects drawn with a white halo. The page follows the stored theme (`wm-theme`), else the system preference, and has high-contrast and forced-colours rules like the app. Under reduced motion nothing moves on hover.

**Fit.** No sideways scroll at 320 px; targets at least 44 px; text at least 4.5:1 against its background in every theme.

## How it ships (`docs/delivery-plan.md`, slice C)

1. **Step 1, plumbing (no visible change).** The app moves to `/seesong/`, its tokens and fonts move to `src/ui/tokens.css`, and `/` sends visitors to the app unless the address has `?menu`. Nothing a teacher uses changes.
2. **Step 2, the hub.** The page itself, from this reference. It shows at `/?menu` and nowhere else, so no bookmark changes until the owner says. Rhythm and Notation lead to small placeholder pages until slices D and E fill them.
3. **Launch (slice F).** The `?menu` condition is removed, only when the owner says. Then the menu is the entry page, so it also needs the analytics script the app has, and the app's header needs its way back to the menu (a small link, placed after the owner has seen a screenshot).

## Where the pictures come from

The Rhythm drum and the Notation stave are hand-written SVG made for this mock-up in the logo's outline-and-halo style. They use nothing from any third-party printable, symbol set or board, and nothing was traced. Before any picture ships under `src/`, it gets a provenance record (creator, date, method, licence, hash) in `src/art/PROVENANCE.json`, and a check fails the build for one without a record (step 2).
