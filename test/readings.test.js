import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReading } from "../src/readings.js";

test("a good reading becomes results shaped like a pasted share", () => {
  const text = JSON.stringify([
    { game: "wordle", puzzle: 1992, wordle_guesses: 3 },
    { game: "dailytens", puzzle: 932, dailytens_right: 8 },
    { game: "connections", puzzle: 900, connections_mistakes: 1, connections_solved: 4 },
    { game: "krillion", puzzle: 130, krillion_score: 1210 },
  ]);
  assert.deepEqual(checkReading(text).results, [
    { game: "wordle", puzzle: 1992, result: 3, failed: false },
    { game: "dailytens", puzzle: 932, result: 8, failed: false },
    { game: "connections", puzzle: 900, result: 1, failed: false, solved: 4 },
    { game: "krillion", puzzle: 130, result: 1210, failed: false },
  ]);
});

test("failed games are recognised", () => {
  const { results } = checkReading(JSON.stringify([
    { game: "wordle", puzzle: 1, wordle_guesses: null },
    { game: "connections", puzzle: 2, connections_mistakes: 4, connections_solved: 2 },
  ]));
  assert.deepEqual(results.map((r) => r.failed), [true, true]);
});

test("anything impossible or unknown is dropped, not saved", () => {
  const { results, dropped } = checkReading(JSON.stringify([
    { game: "wordle", puzzle: 5, wordle_guesses: 9 },
    { game: "dailytens", puzzle: 5, dailytens_right: 11 },
    { game: "chess", puzzle: 5 },
    { game: "krillion", puzzle: -3, krillion_score: 100 },
    { game: "krillion", puzzle: null, krillion_score: 100 },
  ]));
  assert.equal(dropped, 4);
  assert.deepEqual(results, [{ game: "krillion", puzzle: null, result: 100, failed: false }]);
});

test("text that isn't JSON is reported as unreadable", () => {
  assert.equal(checkReading("I see a cat").unreadable, true);
  assert.equal(checkReading("```json\n[]\n```").results.length, 0);
});
