// Which mods are the Mods of the week. Everybody with the same mod list gets the same ones, without a server.
import type { Listed } from "./api";

/** Weeks since 1970, changing on Monday, UTC. */
export const weekOf = (at: number) => Math.floor((at / 86_400_000 + 3) / 7);

/** How many of the best-liked mods take turns. */
const TURNS = 25;
/** The most shown in one week. */
const SHOWN = 5;
/** Weeks until all of them had their turn. */
const ROUND = TURNS / SHOWN;

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // The last characters alone must be able to change the order.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
};

/** Confirmed on a runner and broken on none, with a picture and a summary. No loaders: nearly everyone has them. */
const fit = (m: Listed) =>
  !!m.image && !!m.summary && !m.archived && !m.beside && m.source !== "link" && m.category !== "hooks" && m.runners.some((w) => w.status === "yes") && !m.runners.some((w) => w.kind === "broken");

const liked = (m: Listed) => m.stars + m.likes;

export const modsOfWeek = (all: Listed[], week: number): Listed[] => {
  const best = all
    .filter(fit)
    .sort((a, b) => liked(b) - liked(a) || a.uid.localeCompare(b.uid))
    .slice(0, TURNS);
  let left: Listed[] = [];
  let picks: Listed[] = [];
  // Played through from the round's first week, so no mod comes twice in a round.
  for (let w = week - (week % ROUND); w <= week; w++) {
    if (left.length < SHOWN) left = [...best];
    // The highest draws win, so a mod that joins or leaves the list seldom changes the choice.
    const draw = (m: Listed) => hash(`${w} ${m.uid}`);
    left.sort((a, b) => draw(b) - draw(a));
    picks = left.splice(0, SHOWN);
  }
  return picks;
};
