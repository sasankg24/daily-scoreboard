import { test } from "node:test";
import assert from "node:assert/strict";
import { newGroupCode, readGroupCode, groupNameProblem, groupEntries, groupPlayers, groupGames, gamesToAdd } from "../src/records.js";

test("group codes are 6 unambiguous characters", () => {
  const code = newGroupCode([0, 1, 2, 3, 31, 32]);
  assert.equal(code, "ABCD9A");
  assert.equal(readGroupCode(code), code);
  assert.match(newGroupCode(Array.from({ length: 6 }, (_, i) => i * 7919)), /^[A-HJ-NP-Z2-9]{6}$/);
});

test("a code can be typed loosely or pasted as a whole invite link", () => {
  assert.equal(readGroupCode(" k7q-2px "), "K7Q2PX");
  assert.equal(readGroupCode("https://sasankg24.github.io/daily-scoreboard/#join=K7Q2PX"), "K7Q2PX");
  assert.equal(readGroupCode("K7Q2P"), "");
  assert.equal(readGroupCode("K7Q2P0"), "", "0 is never in a code");
});

test("group names need 1 to 30 characters", () => {
  assert.equal(groupNameProblem("  "), "Give the group a name.");
  assert.match(groupNameProblem("x".repeat(31)), /30 characters/);
  assert.equal(groupNameProblem("The Wordle Crew"), "");
});

test("a group scores only its members' results, from the day it started", () => {
  const group = { members: ["a", "b"], startDate: "2026-12-01" };
  const entries = [
    { uid: "a", game: "wordle", date: "2026-12-01" },
    { uid: "b", game: "wordle", date: "2026-12-02" },
    { uid: "c", game: "wordle", date: "2026-12-02" },
    { uid: "a", game: "wordle", date: "2026-11-30" },
  ];
  assert.deepEqual(groupEntries(entries, group), [entries[0], entries[1]]);
});

test("group players are the members' current names", () => {
  assert.deepEqual(groupPlayers({ members: ["a", "b", "z"] }, { a: "Sasank", b: "Ben", c: "Blake" }), ["Ben", "Sasank"]);
});

test("a new group has no games; an older group with no list plays them all", () => {
  assert.deepEqual(groupGames({ games: [] }), []);
  assert.deepEqual(groupGames({ games: ["krillion", "wordle"] }), ["krillion", "wordle"]);
  assert.deepEqual(groupGames({ games: ["wordle", "not-a-game"] }), ["wordle"]);
  assert.deepEqual(groupGames({}), ["wordle", "connections", "dailytens", "krillion"]);
  assert.deepEqual(gamesToAdd({ games: ["connections"] }), ["wordle", "dailytens", "krillion"]);
  assert.deepEqual(gamesToAdd({}), []);
});

test("a group only scores the games it plays", () => {
  const group = { members: ["a"], startDate: "2026-12-01", games: ["wordle"] };
  const entries = [
    { uid: "a", game: "wordle", date: "2026-12-02" },
    { uid: "a", game: "krillion", date: "2026-12-02" },
  ];
  assert.deepEqual(groupEntries(entries, group), [entries[0]]);
  assert.deepEqual(groupEntries(entries, { ...group, games: [] }), []);
});
