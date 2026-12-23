// Which key goes on which button. Palm's page and the plugin both use it, so the picture in Palm is what the deck shows.

/** `slots`: a key's id, or null for a button left empty. When they need more than one page, or `least` asks for more, the last
 * button leads on and the first one of the bottom row leads back. Gives the place in `slots` for each button, or "more", or "back". */
export function deckPage(slots, buttons, cols, page, least = 1) {
  const used = slots.findLastIndex((s) => s !== null) + 1;
  // The first page gives up one button, the last one too, those between two.
  const pages = Math.max(least, used <= buttons ? 1 : 2 + Math.max(0, Math.ceil((used - 2 * (buttons - 1)) / (buttons - 2))));
  const now = Math.min(Math.max(page, 0), pages - 1);
  let next = now ? buttons - 1 + (now - 1) * (buttons - 2) : 0;
  const at = Array.from({ length: buttons }, (_, i) => (now < pages - 1 && i === buttons - 1 ? "more" : now && i === buttons - cols ? "back" : next++));
  return { page: now, pages, at };
}
