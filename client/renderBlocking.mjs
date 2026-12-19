/**
 * Makes an episode's entry script render-blocking, so its page is not painted before the script's first part has run:
 * the slide from another game's title (`src/mini/titleSlide.ts`) must hear the page's `pagereveal`. The page shows
 * nothing but its background until its script builds the title, so this costs no picture.
 *
 * Vite writes the built entry tag afresh and drops attributes it does not know, so this runs after it.
 */
export function renderBlockingEntry() {
  return {
    name: "render-blocking-entry",
    transformIndexHtml: {
      order: "post",
      handler: html => html.replace(/<script type="module"(?![^>]*@vite)([^>]*\ssrc=)/, '<script type="module" blocking="render"$1'),
    },
  };
}
