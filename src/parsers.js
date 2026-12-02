// Parsers: share text in, { game, puzzle, result, failed } out (see PLAN.md, "Games").
// Each game also says which results are better, so scoring never needs game-specific code.

const CONNECTIONS_SQUARE = /[🟨🟩🟦🟪]/gu;

export const GAMES = {
  wordle: {
    name: "Wordle",
    url: "https://www.nytimes.com/games/wordle/index.html",
    unit: "guesses",
    lowerIsBetter: true,
  },
  connections: {
    name: "Connections",
    url: "https://www.nytimes.com/games/connections",
    unit: "mistakes",
    lowerIsBetter: true,
    // Most groups solved wins, then fewest mistakes. So a failed game can still win, if it
    // solved at least one group and nobody did better.
    rank: (e) => solvedOf(e) * 10 - e.result,
    canWin: (e) => solvedOf(e) >= 1,
  },
  dailytens: {
    name: "Daily Tens",
    url: "https://dailytens.com/",
    unit: "right",
    lowerIsBetter: false,
  },
  krillion: {
    name: "Krillion",
    url: "https://krillion.io/",
    unit: "points",
    lowerIsBetter: false,
  },
};

/**
 * Connections groups solved (0-4). Results saved before this was stored count a finished game as
 * 4 and a failed one as 0.
 */
export function solvedOf(entry) {
  return Number.isInteger(entry.solved) ? entry.solved : entry.failed ? 0 : 4;
}

/** Wordle 1,234 3/6 (X/6 = failed; a trailing * marks hard mode). */
function parseWordle(text) {
  const m = text.match(/Wordle\s+([\d,.\s]*\d)\s+([1-6Xx])\/6\*?/);
  if (!m) {
    return null;
  }
  const puzzle = Number(m[1].replace(/[,.\s]/g, ""));
  const failed = m[2].toUpperCase() === "X";
  return { game: "wordle", puzzle, result: failed ? 7 : Number(m[2]), failed };
}

/** Connections / Puzzle #512 / one row of four colored squares per guess. */
function parseConnections(text) {
  const m = text.match(/Connections\s*\n?\s*Puzzle\s*#\s*([\d,]+)/i);
  if (!m) {
    return null;
  }
  const rows = text
    .split("\n")
    .map((line) => line.match(CONNECTIONS_SQUARE) || [])
    .filter((squares) => squares.length === 4);
  if (rows.length === 0) {
    return null;
  }
  const solved = rows.filter((row) => row.every((sq) => sq === row[0])).length;
  const mistakes = rows.length - solved;
  return {
    game: "connections",
    puzzle: Number(m[1].replace(/,/g, "")),
    result: mistakes,
    failed: solved < 4,
    solved,
  };
}

/** DailyTens #916, then one 🏆 (right) or ❌ (wrong) per question. */
function parseDailyTens(text) {
  const m = text.match(/Daily\s*Tens\s*#\s*(\d+)/i);
  if (!m) {
    return null;
  }
  const right = (text.match(/🏆/gu) || []).length;
  const wrong = (text.match(/❌/gu) || []).length;
  if (right + wrong === 0) {
    return null;
  }
  return { game: "dailytens", puzzle: Number(m[1]), result: right, failed: false };
}

/** Krillion #116 🦐, then the score on the next line. */
function parseKrillion(text) {
  const m = text.match(/Krillion\s*#\s*(\d+)[^\n]*\n\s*([\d,]+)/i);
  if (!m) {
    return null;
  }
  return {
    game: "krillion",
    puzzle: Number(m[1]),
    result: Number(m[2].replace(/,/g, "")),
    failed: false,
  };
}

const PARSERS = [parseWordle, parseConnections, parseDailyTens, parseKrillion];

/**
 * Reads one pasted share. Returns { game, puzzle, result, failed }, or null if the text is not a
 * share from a known game. Extra lines (links, emoji rows) are ignored.
 */
export function parseShare(text) {
  if (typeof text !== "string") {
    return null;
  }
  const clean = text.replace(/\r\n?/g, "\n");
  for (const parse of PARSERS) {
    const parsed = parse(clean);
    if (parsed && Number.isFinite(parsed.puzzle) && Number.isFinite(parsed.result)) {
      return parsed;
    }
  }
  return null;
}

/**
 * The score as players write it: "3/6" or "X/6" (Wordle), "1 mistake" (Connections),
 * "7/10" (Daily Tens), "210" (Krillion). A failed Connections shows "Failed, 2/4 groups".
 */
export function describeResult(entry) {
  switch (entry.game) {
    case "wordle":
      return entry.failed ? "X/6" : `${entry.result}/6`;
    case "connections":
      if (entry.failed) {
        return Number.isInteger(entry.solved) ? `Failed, ${entry.solved}/4 groups` : "Failed";
      }
      return `${entry.result} ${entry.result === 1 ? "mistake" : "mistakes"}`;
    case "dailytens":
      return `${entry.result}/10`;
    case "krillion":
      return Number(entry.result).toLocaleString("en-US");
    default:
      return String(entry.result);
  }
}

/** An average score written like the game's own scores: "3.8/6", "7.5/10", "1.2 mistakes", "1,050". */
export function describeAverage(game, average) {
  if (average === null || average === undefined) {
    return "–";
  }
  const one = (n) => (Math.round(n * 10) / 10).toString();
  switch (game) {
    case "wordle":
      return `${one(average)}/6`;
    case "dailytens":
      return `${one(average)}/10`;
    case "connections":
      return `${one(average)} ${average === 1 ? "mistake" : "mistakes"}`;
    default:
      return Math.round(average).toLocaleString("en-US");
  }
}
