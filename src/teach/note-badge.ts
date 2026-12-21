// The length of a note, drawn as the note that long: the badge a held Pitch card carries in Create's video
// (src/workspace/make-board.ts) and in See Song's lanes (src/lanes/draw.ts), so a bell says how long it is held.
//
// Pure: it draws on the context it is given.

/**
 * The length of a note as the note that is that long, in a white badge with a dark frame: 1 beat a crotchet (a filled head and a stem), 2 a
 * minim (an open head and a stem), 3 a dotted minim, 4 a semibreve (an open head alone). It is drawn, not a picture file.
 */
export function drawNoteBadge(ctx: CanvasRenderingContext2D, beats: number, x: number, y: number, w: number, h: number) {
    const ink = '#1b1740';
    // A white badge in the card's own frame colour, so it reads as part of the card, with the note large and plain inside it.
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = ink;
    ctx.lineWidth = h * 0.045;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h * 0.22);
    ctx.fill();
    ctx.stroke();
    const open = beats >= 2, stem = beats !== 4, dotted = beats === 3;
    const wide = beats === 4;
    const rx = h * (wide ? 0.3 : 0.25), ry = h * (wide ? 0.2 : 0.18), tilt = wide ? -0.15 : -0.42;
    const cx = x + w * (dotted ? 0.38 : wide ? 0.5 : 0.42), cy = y + h * (wide ? 0.5 : 0.7);
    ctx.fillStyle = ink; ctx.strokeStyle = ink;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2);
    if (open) {
        // an open head is the same oval with a slanted hole cut out of it
        ctx.ellipse(cx, cy, rx * 0.58, ry * 0.48, wide ? tilt + 1.2 : tilt - 0.75, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
    } else {
        ctx.fill();
    }
    if (stem) {
        ctx.lineWidth = h * 0.065;
        ctx.beginPath();
        ctx.moveTo(cx + rx * 0.9, cy - ry * 0.2);
        ctx.lineTo(cx + rx * 0.9, y + h * 0.12);
        ctx.stroke();
    }
    if (dotted) {
        ctx.beginPath();
        ctx.arc(cx + rx + h * 0.13, cy + ry * 0.2, h * 0.055, 0, Math.PI * 2);
        ctx.fill();
    }
}
