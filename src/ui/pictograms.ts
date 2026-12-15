// The app's pictograms: small drawings kept in one SVG sprite at the top of
// resource-creator/index.html (one <symbol id="pi-NAME"> each). Controls carry a picture the way a
// songboard tile does, instead of an emoji, which looks different on every
// computer. scripts/check-repo.mjs checks that every name used here and in
// resource-creator/index.html exists in the sprite.

/** Markup for the pictogram called `name`, ready to go inside a button. */
export function pi(name: string): string {
    return `<svg class="pi" aria-hidden="true" focusable="false"><use href="#pi-${name}"/></svg>`;
}
