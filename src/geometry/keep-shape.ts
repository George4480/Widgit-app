// The shape of a picture tile's box, kept while it is drawn out or resized (Define view, "Keep picture shape").
//
// A box is a tile's rectangle on the page. A picture has a shape of its own, its width divided by its height
// (`ratio`). These two functions say what box keeps that shape. Pure numbers: no page, no canvas.

export interface Box { x: number; y: number; width: number; height: number }

const usable = (ratio: number) => Number.isFinite(ratio) && ratio > 0;

/** The largest box of the picture's shape that fits inside `box`, centred in it. A shape that is not a positive number leaves the box as it is. */
export function fitInside(box: Box, ratio: number): Box {
    if (!usable(ratio)) return { ...box };
    let width = box.width;
    let height = width / ratio;
    if (height > box.height) {
        height = box.height;
        width = height * ratio;
    }
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

/**
 * Drag the bottom-right handle by (dx, dy), the top-left corner staying where it is and the shape staying the
 * picture's. The axis that was dragged further (relative to the box's own size) decides the size, and neither
 * side goes below `min`. A shape that is not a positive number resizes freely, as if the lock were off.
 */
export function resizeKeepingRatio(box: Box, dx: number, dy: number, ratio: number, min: number): Box {
    if (!usable(ratio)) {
        return { ...box, width: Math.max(min, box.width + dx), height: Math.max(min, box.height + dy) };
    }
    const relX = box.width > 0 ? Math.abs(dx) / box.width : Infinity;
    const relY = box.height > 0 ? Math.abs(dy) / box.height : Infinity;
    const wanted = relX >= relY ? box.width + dx : (box.height + dy) * ratio;
    const width = Math.max(wanted, min, min * ratio);
    return { x: box.x, y: box.y, width, height: width / ratio };
}
