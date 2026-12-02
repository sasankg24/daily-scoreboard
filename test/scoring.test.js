import { test } from "node:test";
import assert from "node:assert/strict";
import { gameWinners, dayResults, monthStandings, monthsWithResults, addEntry } from "../src/scoring.js";

const e = (player, game, result, date = "2026-11-08", failed = false) => ({
  player, game, puzzle: 1, result, failed, date,
});

test("R2: a solo winner gets 2 points", () => {
  assert.deepEqual(gameWinners([e("A", "wordle", 3), e("B", "wordle", 4)]), { winners: ["A"], points: 2 });
});

test("R2: tied winners get 1 point each", () => {
  assert.deepEqual(gameWinners([e("A", "dailytens", 7), e("B", "dailytens", 7), e("C", "dailytens", 5)]), {
    winners: ["A", "B"], points: 1,
  });
});

test("R1: higher wins for Krillion, lower wins for Connections", () => {
  assert.deepEqual(gameWinners([e("A", "krillion", 210), e("B", "krillion", 305)]).winners, ["B"]);
  assert.deepEqual(gameWinners([e("A", "connections", 0), e("B", "connections", 2)]).winners, ["A"]);
});

test("A failed game never wins; if everyone failed there is no winner", () => {
  assert.deepEqual(gameWinners([e("A", "wordle", 7, "2026-11-08", true), e("B", "wordle", 6)]).winners, ["B"]);
  assert.deepEqual(gameWinners([e("A", "wordle", 7, "2026-11-08", true)]), { winners: [], points: 0 });
});

test("R3 and R4: missing a game scores 0; daily winner has the most points", () => {
  const entries = [
    e("A", "wordle", 3), e("B", "wordle", 4),
    e("A", "krillion", 100), e("B", "krillion", 300),
    e("B", "dailytens", 8),
  ];
  const day = dayResults(entries, "2026-11-08");
  assert.deepEqual(day.points, { A: 2, B: 4 });
  assert.deepEqual(day.winners, ["B"]);
});

test("R5: points reset each month", () => {
  const entries = [e("A", "wordle", 3, "2026-10-31"), e("B", "wordle", 3, "2026-11-01"), e("A", "wordle", 5, "2026-11-01")];
  const nov = monthStandings(entries, ["A", "B"], "2026-11");
  assert.equal(nov.overall.find((r) => r.player === "A").points, 0);
  assert.deepEqual(nov.winners, ["B"]);
  assert.deepEqual(nov.games.wordle.winners, ["B"]);
});

test("Monthly standings count points, game wins and day wins", () => {
  const entries = [
    e("A", "wordle", 3, "2026-11-01"), e("B", "wordle", 3, "2026-11-01"),
    e("A", "krillion", 400, "2026-11-02"), e("B", "krillion", 200, "2026-11-02"),
  ];
  const nov = monthStandings(entries, ["A", "B", "C"], "2026-11");
  assert.deepEqual(nov.overall[0], { player: "A", points: 3, wins: 2, dayWins: 2 });
  assert.deepEqual(nov.overall.map((r) => r.player), ["A", "B", "C"]);
  assert.equal(nov.days, 2);
});

test("R6: earlier months stay listed, newest first", () => {
  const entries = [e("A", "wordle", 3, "2026-10-05"), e("A", "wordle", 3, "2026-11-01")];
  assert.deepEqual(monthsWithResults(entries), ["2026-11", "2026-10"]);
});

test("Pasting the same game twice on a day replaces the first entry", () => {
  const once = addEntry([], e("A", "wordle", 5));
  const twice = addEntry(once, e("A", "wordle", 3));
  assert.equal(twice.length, 1);
  assert.equal(twice[0].result, 3);
});

test("Q2: a month tie on points goes to more game wins, and is shared if still tied", () => {
  const entries = [
    e("A", "wordle", 3, "2026-11-01"), e("B", "wordle", 5, "2026-11-01"), e("C", "wordle", 5, "2026-11-01"),
    e("B", "dailytens", 8, "2026-11-02"), e("C", "dailytens", 8, "2026-11-02"), e("A", "dailytens", 6, "2026-11-02"),
    e("B", "krillion", 300, "2026-11-03"), e("C", "krillion", 300, "2026-11-03"), e("A", "krillion", 200, "2026-11-03"),
  ];
  const nov = monthStandings(entries, ["A", "B", "C"], "2026-11");
  // Everyone has 2 points; A won 1 game, B and C won 2 each.
  assert.deepEqual(nov.overall.map((r) => [r.player, r.points, r.wins]), [["B", 2, 2], ["C", 2, 2], ["A", 2, 1]]);
  assert.deepEqual(nov.winners, ["B", "C"]);
});

test("days missed counts days a player posted nothing, overall or for one game", async () => {
  const { daysMissed } = await import("../src/scoring.js");
  const entries = [
    e("A", "wordle", 3, "2026-12-02"), e("A", "krillion", 200, "2026-12-03"),
    e("B", "wordle", 4, "2026-12-02"),
  ];
  assert.deepEqual(daysMissed(entries, ["A", "B"], "2026-12-02", "2026-12-04"), { A: 1, B: 2 });
  assert.deepEqual(daysMissed(entries, ["A", "B"], "2026-12-02", "2026-12-04", "wordle"), { A: 2, B: 2 });
  assert.deepEqual(daysMissed(entries, ["A"], "2026-12-02", "2026-12-01"), { A: 0 });
});

test("scores show the way players write them", async () => {
  const { describeResult } = await import("../src/parsers.js");
  assert.equal(describeResult({ game: "dailytens", result: 7 }), "7/10");
  assert.equal(describeResult({ game: "wordle", result: 3 }), "3/6");
  assert.equal(describeResult({ game: "wordle", result: 7, failed: true }), "X/6");
  assert.equal(describeResult({ game: "connections", result: 1 }), "1 mistake");
  assert.equal(describeResult({ game: "connections", result: 4, failed: true }), "Failed");
  assert.equal(describeResult({ game: "krillion", result: 1210 }), "1,210");
});

test("a game's monthly average counts only finished games, written like the game's scores", async () => {
  const { averageResults } = await import("../src/scoring.js");
  const { describeAverage } = await import("../src/parsers.js");
  const entries = [e("A", "wordle", 3), e("A", "wordle", 4), e("A", "wordle", 7, "2026-11-09", true), e("B", "dailytens", 7)];
  const avg = averageResults(entries, ["A", "B"], "wordle");
  assert.deepEqual(avg, { A: 3.5, B: null });
  assert.equal(describeAverage("wordle", avg.A), "3.5/6");
  assert.equal(describeAverage("wordle", avg.B), "–");
  assert.equal(describeAverage("dailytens", 7.25), "7.3/10");
  assert.equal(describeAverage("krillion", 1049.6), "1,050");
});

test("Connections: most groups solved wins, then fewest mistakes; a failed game can still win", () => {
  const c = (player, solved, mistakes) => ({ player, game: "connections", result: mistakes, failed: solved < 4, solved });
  // Everyone failed: the one who solved the most groups wins.
  assert.deepEqual(gameWinners([c("A", 2, 4), c("B", 1, 4), c("C", 0, 4)]).winners, ["A"]);
  // Same groups solved: fewer mistakes wins.
  assert.deepEqual(gameWinners([c("A", 4, 3), c("B", 4, 1)]).winners, ["B"]);
  // A finished game beats a failed one with fewer mistakes.
  assert.deepEqual(gameWinners([c("A", 4, 3), c("B", 3, 4)]).winners, ["A"]);
  // Tied on both: both win.
  assert.deepEqual(gameWinners([c("A", 3, 4), c("B", 3, 4)]), { winners: ["A", "B"], points: 1 });
  // Nobody solved a group: no winner.
  assert.deepEqual(gameWinners([c("A", 0, 4), c("B", 0, 4)]).winners, []);
  // Old results with no groups count: finished = 4, failed = 0.
  assert.deepEqual(gameWinners([{ player: "A", game: "connections", result: 4, failed: true }, c("B", 1, 4)]).winners, ["B"]);
});
