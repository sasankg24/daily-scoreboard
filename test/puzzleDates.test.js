import { test } from "node:test";
import assert from "node:assert/strict";
import { puzzleDate, learnedPuzzleZero } from "../src/puzzleDates.js";

test("Wordle and Connections dates come from their fixed starts", () => {
  assert.equal(puzzleDate("wordle", 1), "2021-06-20");
  assert.equal(puzzleDate("wordle", 1000), "2024-03-15");
  assert.equal(puzzleDate("connections", 1), "2023-06-12");
});

test("a share posted after midnight still counts for its puzzle's day", () => {
  const day = puzzleDate("wordle", 1990);
  assert.equal(puzzleDate("wordle", 1991), "2026-12-01");
  assert.notEqual(day, puzzleDate("wordle", 1991));
});

test("other games learn the start from the group's earlier results, by majority", () => {
  const docs = [
    { game: "krillion", puzzle: 116, date: "2026-11-18" },
    { game: "krillion", puzzle: 117, date: "2026-11-19" },
    { game: "krillion", puzzle: 120, date: "2026-11-24" }, // posted a day late
    { game: "dailytens", puzzle: 900, date: "2026-11-18" },
  ];
  assert.equal(puzzleDate("krillion", 125, docs), "2026-11-27");
  assert.equal(puzzleDate("dailytens", 901, docs), "2026-11-19");
});

test("no earlier results and no fixed start means no date", () => {
  assert.equal(learnedPuzzleZero([], "krillion"), null);
  assert.equal(puzzleDate("krillion", 125, []), null);
  assert.equal(puzzleDate("wordle", NaN), null);
});

test("the puzzle number for a day is the reverse of the puzzle's day", async () => {
  const { puzzleForDate } = await import("../src/puzzleDates.js");
  assert.equal(puzzleForDate("wordle", "2024-03-15"), 1000);
  assert.equal(puzzleForDate("krillion", "2026-11-27", [{ game: "krillion", puzzle: 116, date: "2026-11-18" }]), 125);
  assert.equal(puzzleForDate("krillion", "2026-11-27", []), null);
});
