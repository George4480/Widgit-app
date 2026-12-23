# What the app asks of the network

See Song is built to do its work in the browser: a board, a recording or a picture brought in from disk is read
there, and a video or a project file is made there. This page is the evidence for that, and its limits.

There are three kinds of evidence here, and they are kept apart:

1. **A test that runs with every change,** on the production build served from this machine.
2. **One look at the live site,** on one day.
3. **A reading of the code,** which is not an observation of anything.

## 1. The test: `test/e2e/network-trace.spec.ts`

**How it works**

- It builds the site as `npm run build` builds it and serves it from disk under an address of its own.
- It records every request a page makes: its host, its path, its method, its kind and the bytes it carries.
- A request to any other address is refused, and counted.
- It is driven through the page alone. The production build has no test hook.
- The files it brings in are the generated fixtures (`test/fixtures/generate.mjs`), under names made for the test,
  and the song has a made-up title. A name, a title or a run of bytes that turned up in a request could have come from
  nowhere else.

**What it walks**

| Walk | What happens in it | Requests when this was written |
|---|---|---|
| Every page | The start menu and each section, reached by the pages' own links; Resources' three lists and eight of its activity pages, a round begun where the page has one to begin; the six Create pages; See Song and its help | 319, over 20 page loads |
| A board of cards | Pitch's Create: cards placed, the video made, the Full video and the project file saved | 32 |
| A whole See Song job | A PDF board and two recordings brought in; the board read; ordered; timed; the Full and Backing videos, the project file, the package and the manifest saved | 14 |
| Pictures and a package | Three pictures brought in as a board's pages with a recording; the package from the job before opened again with Load | 21 |

**What must hold, in each walk**

- Every request is to the build's own address.
- Every request is a GET with no body. Nothing is posted, put or sent as a beacon.
- No socket is opened and no service worker is registered.
- The only thing asked of the host's own corner of the site (`/_vercel/`) is its page-view script.
- No request's address or body holds a file's name, the mark every made-up name shares, or the song's title, as
  written or as an address would write it.
- No request's body holds sixty-four bytes in a row of any file brought in or of any file made, taken from three
  places in the file.
- No page throws an error.

**The watch is itself tested**

- A fifth test makes the requests the others must not see: a post that carries a file's name and bytes, a request to
  another address with the title in it, and a beacon. Each check catches the one meant for it.
- Seven leaks were put into the app on purpose, one at a time, and each failed the test:
  - each file's name sent to the host as it is brought in;
  - each file's bytes posted to the site;
  - the title sent to another address when the project is saved;
  - a picture asked of another address when a board of cards is saved;
  - a second script asked of the host;
  - a font's stylesheet asked of another address on the start menu;
  - a file's name in the address of a picture asked of the site itself.

**To see the raw record:** `TRACE_OUT=<a folder> npm run test:e2e -- network-trace` writes each walk's requests there
as a file.

## 2. The live site, looked at once

On 22 December 2026 at 22:19 UTC, with the live site built from commit `cd007cd`: one automated Chromium opened the
start menu, then carried the same See Song job through with the same made-up files, as far as the Full video and the
project file.

- **25 requests, every one to `www.seesong.co.uk`.**
- **Every one a GET with no body.**
- **No request's address held a file's name or the title.**
- **The host's page-view script was fetched** (`/_vercel/insights/script.js`, answered 200).
- **No page view was sent, so this look does not show one being collected.** The script, as served that day (it calls
  itself version 0.1.3), stops at once in a browser that says it is automated, and this one does.

This is one look, from one browser. It is not run again by any test: a test must not depend on the live site, nor
add to its visits.

**To see a page view for yourself:** open the site in an ordinary browser with its network panel open, and look for
a request named `view`. Its status says whether it was taken, and its body is what was sent.

## 3. What the code says, which is not an observation

- **The page-view script,** by its own text that day: a page view is a post to `/_vercel/insights/view` holding the
  page's address, the script's and its package's versions, and the address the visitor came from when that is
  another site. Nothing of the page's contents is in it. What the host then keeps is the host's to say:
  [Vercel's page on it](https://vercel.com/docs/analytics/privacy-policy).
- **The app's own code names no other site.** `www.seesong.co.uk` is the only one, in each page's own description.
- **The libraries it uses name a few, in ways that ask nothing:** licence notes, the names of file formats, and
  made-up addresses used to take other addresses apart. Two could ask, and neither path is taken:
  - the PDF maker can fetch a viewer from `cdnjs.cloudflare.com`, only for a way of showing a PDF that the app never
    uses (it saves the file);
  - the page-view package can fetch a script from `va.vercel-scripts.com`, only in a development build.
- **The PDF reader is given no address to fetch fonts or character maps from.** A PDF that wants one is drawn
  without it.

## What none of this shows

- **Other browsers.** Chromium only. Firefox and Safari were not traced.
- **Paths not walked:** bringing in a video and rebuilding a board from it; a round or a canon; staged videos; a
  board's PDF; the tapping activities played through to their end; what happens when something fails.
- **What the live site's host records.** Any web host sees the address and time of each page and file asked of it.
  That is how the web works, and it is outside the app.
- **A page view being collected,** as section 2 says.
- **The browser itself, its extensions, and the network between.**
