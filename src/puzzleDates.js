// Puzzle dates: which day a result counts for (PLAN.md Q3, settled Nov 30: the puzzle's own day,
// so a share posted after midnight still counts for the day it was played).
// Plain functions, no Firebase, so they can be tested with node --test.

const DAY_MS = 86_400_000;

/**
 * The date of puzzle #0 for games that number their puzzles from a fixed start, one per day.
 * Wordle #1 was June 20, 2021; Connections #1 was June 12, 2023.
 */
export const PUZZLE_ZERO = {
  wordle: "2021-06-19",
  connections: "2023-06-11",
};

function dayNumber(isoDate) {
  return Math.round(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);
}

function isoDate(dayNum) {
  return new Date(dayNum * DAY_MS).toISOString().slice(0, 10);
}

/**
 * For games without a known start (Daily Tens, Krillion), learns puzzle #0's day from the group's
 * earlier results: the most common (date - puzzle number). Returns a day number, or null if there
 * are no earlier results for that game.
 */
export function learnedPuzzleZero(resultDocs, game) {
  const counts = new Map();
  for (const d of resultDocs || []) {
    if (!d || d.game !== game || typeof d.date !== "string" || !Number.isFinite(d.puzzle)) {
      continue;
    }
    const zero = dayNumber(d.date) - d.puzzle;
    if (Number.isFinite(zero)) {
      counts.set(zero, (counts.get(zero) || 0) + 1);
    }
  }
  let best = null;
  let bestCount = 0;
  for (const [zero, count] of counts) {
    if (count > bestCount) {
      best = zero;
      bestCount = count;
    }
  }
  return best;
}

/**
 * The day ("YYYY-MM-DD") a puzzle belongs to, or null if it can't be worked out. Fixed starts
 * win; otherwise the group's earlier results are used.
 */
export function puzzleDate(game, puzzle, resultDocs = []) {
  if (!Number.isFinite(puzzle)) {
    return null;
  }
  const zero = PUZZLE_ZERO[game] ? dayNumber(PUZZLE_ZERO[game]) : learnedPuzzleZero(resultDocs, game);
  return zero === null ? null : isoDate(zero + puzzle);
}

/**
 * The other way round: which puzzle number a game had on a given day, or null if unknown.
 * Used when a screenshot shows the score but not the puzzle number.
 */
export function puzzleForDate(game, date, resultDocs = []) {
  const zero = PUZZLE_ZERO[game] ? dayNumber(PUZZLE_ZERO[game]) : learnedPuzzleZero(resultDocs, game);
  return zero === null ? null : dayNumber(date) - zero;
}
