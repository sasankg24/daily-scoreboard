// Readings: checks what the AI model says it saw in a screenshot, before anything is saved.
// The model is asked for a JSON list; nothing it returns is trusted until it passes these checks.
// Plain functions, no Firebase, so they can be tested with node --test.

import { GAMES } from "./parsers.js";

/** The instructions sent to the model with each screenshot. */
export const READING_PROMPT = `You read screenshots of daily word and number games.
Look for results from these games only: Wordle, Connections, Daily Tens (also written "DailyTens"), Krillion.
Return a JSON array, one object per game result you can clearly see, with these fields:
- "game": one of "wordle", "connections", "dailytens", "krillion"
- "puzzle": the puzzle number as an integer, or null if it is not shown
- "wordle_guesses": for Wordle, guesses used 1-6, or null if the player failed (X/6)
- "connections_mistakes": for Connections, mistakes made 0-4
- "connections_solved": for Connections, groups solved 0-4
- "dailytens_right": for Daily Tens, questions right 0-10
- "krillion_score": for Krillion, the score as an integer
Leave out fields that do not apply. If you are not sure about a number, leave that result out.
If there are no game results, return [].`;

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/**
 * Turns the model's raw text into results shaped like parseShare's output
 * ({ game, puzzle, result, failed }), dropping anything that doesn't check out.
 * Returns { results, dropped } where dropped counts the items that were refused.
 */
export function checkReading(text) {
  let items;
  try {
    items = JSON.parse(String(text).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return { results: [], dropped: 0, unreadable: true };
  }
  if (!Array.isArray(items)) {
    items = [items];
  }
  const results = [];
  let dropped = 0;
  for (const item of items) {
    const r = checkOne(item);
    if (r) {
      results.push(r);
    } else {
      dropped += 1;
    }
  }
  return { results, dropped, unreadable: false };
}

function checkOne(item) {
  if (!item || typeof item !== "object" || !GAMES[item.game]) {
    return null;
  }
  const puzzle = item.puzzle === null || item.puzzle === undefined ? null : item.puzzle;
  if (puzzle !== null && !isInt(puzzle, 1, 100000)) {
    return null;
  }
  switch (item.game) {
    case "wordle":
      if (item.wordle_guesses === null) {
        return { game: "wordle", puzzle, result: 7, failed: true };
      }
      return isInt(item.wordle_guesses, 1, 6) ? { game: "wordle", puzzle, result: item.wordle_guesses, failed: false } : null;
    case "connections": {
      const mistakes = item.connections_mistakes;
      const solved = item.connections_solved ?? (mistakes < 4 ? 4 : null);
      if (!isInt(mistakes, 0, 4) || !isInt(solved, 0, 4)) {
        return null;
      }
      return { game: "connections", puzzle, result: mistakes, failed: solved < 4, solved };
    }
    case "dailytens":
      return isInt(item.dailytens_right, 0, 10) ? { game: "dailytens", puzzle, result: item.dailytens_right, failed: false } : null;
    case "krillion":
      return isInt(item.krillion_score, 0, 1000000) ? { game: "krillion", puzzle, result: item.krillion_score, failed: false } : null;
    default:
      return null;
  }
}
