// Full-screen overlays hold the page still.
//
// The video-import pickers, "Analysing video…", a render's progress screen and the
// app's own confirmations are fixed layers over a page that, on a phone, scrolls.
// Nothing told the page behind them to stay put: a swipe on the dim backdrop, or
// one that ran past the end of a dialog, scrolled the page underneath, and a
// pull-down at the top of the page can reload it, which throws away an import in
// progress.
//
// While any of those layers is showing, <html> carries `overlay-open`, and
// resource-creator/index.html turns that into "the page does not scroll". This file only keeps the
// class right, whichever way a layer is shown (the page's own overlays toggle an
// inline display; confirmations are added to and removed from <body>), and
// catches the one thing CSS can't be trusted with: a touch drag that starts on a
// backdrop, which some browsers still turn into a page scroll or a pull-to-refresh.

/** Every full-screen layer. A new one only has to match this to be held still. */
export const OVERLAY_SELECTOR = '.warning-modal-overlay, .load-report-overlay, .export-message-overlay, #video-processing-overlay, #rendering-overlay';
/** What a dialog's own contents can scroll inside; touches here are left to the browser. */
const DIALOG_SELECTOR = '.warning-modal-content';
/** Set on <html> while an overlay is showing. */
export const OPEN_CLASS = 'overlay-open';

/**
 * Start keeping `overlay-open` on <html> in step with the overlays, and stop touch
 * drags on a backdrop from reaching the page. Returns a function that undoes it.
 */
export function installOverlayLock(doc: Document = document): () => void {
    const root = doc.documentElement;
    const view = doc.defaultView!;

    const anyOpen = () => Array.from(doc.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR))
        .some((el) => view.getComputedStyle(el).display !== 'none');
    const sync = () => { root.classList.toggle(OPEN_CLASS, anyOpen()); };

    // The overlays in the page are shown and hidden through their inline display; the
    // confirmations are children of <body> that come and go. Watching those two
    // things (and nothing else, so playback's constant style updates cost nothing)
    // catches every way an overlay opens or closes.
    const watcher = new MutationObserver(sync);
    doc.querySelectorAll(OVERLAY_SELECTOR).forEach((el) => {
        watcher.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    });
    watcher.observe(doc.body, { childList: true });

    // A drag that starts on a backdrop, "Analysing video…" or the render screen has
    // nothing to scroll: stop it here rather than let it reach the page. Drags inside
    // a dialog are left alone, so a long picker still scrolls (CSS stops it passing
    // on to the page at either end).
    const onTouchMove = (e: TouchEvent) => {
        if (!e.cancelable || !root.classList.contains(OPEN_CLASS)) return;
        const target = e.target;
        if (target instanceof Element && target.closest(DIALOG_SELECTOR)) return;
        e.preventDefault();
    };
    doc.addEventListener('touchmove', onTouchMove, { passive: false });

    sync();
    return () => {
        watcher.disconnect();
        doc.removeEventListener('touchmove', onTouchMove);
        root.classList.remove(OPEN_CLASS);
    };
}
