// The page. Signed out: the sign-in card. Signed in: home (your groups, create or join one, add a
// result) or one group's scoreboard (#group=CODE). Friends join a group by typing its invite code.
// Parsing and scoring live in their own modules, the database in store.js.

import { GAMES, parseShare, describeResult, describeAverage } from "./parsers.js";
import { dayResults, monthStandings, monthsWithResults, daysMissed, averageResults, rankOf, canWin } from "./scoring.js";
import {
  toEntries, signUpProblem, authMessage, readGroupCode, groupNameProblem, groupEntries, groupPlayers,
  groupGames, gamesToAdd,
} from "./records.js";
import {
  connect, currentUid, signUp, signIn, signOut, saveResult, removeResult,
  createGroup, findGroup, joinGroup, leaveGroup, setGroupGames,
} from "./store.js";
import { puzzleDate, puzzleForDate } from "./puzzleDates.js";

const $ = (id) => document.getElementById(id);

// Live state from the database.
const state = {
  uid: null, signedOut: false, myName: "", namesByUid: {}, resultDocs: [], entries: [], groups: [],
  groupsLoaded: false,
};
// The group code typed into "Join a group", while we ask whether to join it.
let pendingJoin = null;

function today() {
  return new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function showMessage(id, text, isError = false) {
  const el = $(id);
  el.textContent = text;
  el.className = `message ${isError ? "error" : "ok"}`;
}

function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = `status ${kind}`;
}

function names(list) {
  return list.map(escapeHtml).join(" & ");
}

function monthLabel(month) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function myName() {
  return state.namesByUid[state.uid] || state.myName;
}

function siteLink() {
  return `${location.origin}${location.pathname}`;
}

/** What the address bar asks for: { group } to open one, or {} for the home page. */
function route() {
  const [key, value] = location.hash.slice(1).split("=");
  const code = readGroupCode(value);
  return key === "group" && code ? { group: code } : {};
}

function currentGroup() {
  const { group } = route();
  return group ? state.groups.find((g) => g.code === group) || null : null;
}

// ---- Rendering ----

function renderGameLinks() {
  $("game-links").innerHTML = Object.values(GAMES)
    .map((g) => `<a href="${g.url}" target="_blank" rel="noopener">${g.name}</a>`)
    .join("");
}

function renderGroupList() {
  const list = $("group-list");
  if (!state.groupsLoaded) {
    list.innerHTML = `<p class="empty">Loading your groups…</p>`;
    return;
  }
  if (state.groups.length === 0) {
    list.innerHTML = `<p class="empty">You're not in a group yet. Create one and invite your friends, or join one with a code.</p>`;
    $("create-form").closest("details").open = true;
    return;
  }
  const sorted = [...state.groups].sort((a, b) => a.name.localeCompare(b.name));
  list.innerHTML = sorted.map((g) => {
    const day = dayResults(groupEntries(state.entries, g), today());
    const leader = day.winners.length ? `Today: ${names(day.winners)} ${day.winners.length > 1 ? "lead" : "leads"}` : "No winner yet today";
    const count = (g.members || []).length;
    return `<button type="button" class="group-item" data-open="${g.code}">
      <span class="name">${escapeHtml(g.name)}</span>
      <span class="meta">${count} ${count === 1 ? "member" : "members"} · ${leader}</span>
    </button>`;
  }).join("");
}

/**
 * Fills a Total-or-game picker with this group's games, keeping whatever was chosen if it's still
 * there. With just one game, a total would only repeat it, so the picker shows that game alone.
 */
function gamePicker(id, games) {
  const select = $(id);
  const options = games.length === 1 ? games : ["total", ...games];
  const wanted = options.join(",");
  if (select.dataset.games !== wanted) {
    const chosen = select.value;
    select.innerHTML = options
      .map((key) => `<option value="${key}">${key === "total" ? "Total" : GAMES[key].name}</option>`).join("");
    select.dataset.games = wanted;
    select.value = options.includes(chosen) ? chosen : options[0];
  }
  return select.value;
}

function isCreator(group) {
  return group.createdBy === state.uid;
}

/** The group's games: links to play them, and (for whoever made the group) adding and removing. */
function renderGroupGames(group) {
  const games = groupGames(group);
  const canEdit = isCreator(group);
  const addable = gamesToAdd(group);
  $("add-game-btn").hidden = !canEdit || addable.length === 0;
  if (!canEdit || addable.length === 0) {
    $("add-game-list").hidden = true;
  }
  if (games.length === 0) {
    const creator = state.namesByUid[group.createdBy];
    $("group-game-links").innerHTML = canEdit
      ? `<p class="empty">No games yet. Tap <strong>+ Add game</strong> to pick the games your group plays.</p>`
      : `<p class="empty">No games yet. ${creator ? escapeHtml(creator) : "Whoever made this group"} picks the games.</p>`;
  } else {
    $("group-game-links").innerHTML = games.map((key) => {
      const link = `<a href="${GAMES[key].url}" target="_blank" rel="noopener">${GAMES[key].name}</a>`;
      return canEdit
        ? `<span class="game-chip">${link}<button type="button" class="small ghost" data-remove-game="${key}" aria-label="Remove ${GAMES[key].name}">✕</button></span>`
        : link;
    }).join("");
  }
  $("add-game-list").innerHTML = addable
    .map((key) => `<button type="button" class="ghost" data-add-game="${key}">${GAMES[key].name}</button>`).join("");
}

function renderDay(entries, players, games) {
  const date = $("day-date").value || today();
  const pick = gamePicker("day-game", games);
  const day = dayResults(entries, date);
  const missing = players.filter((p) => !entries.some((e) => e.date === date && e.player === p));
  const missingNote = missing.length ? `<p class="note" style="margin-top:10px">No results yet from ${names(missing)}.</p>` : "";
  if (Object.keys(day.games).length === 0) {
    $("day-view").innerHTML = `<p class="empty">No results for this day yet.</p>`;
    return;
  }

  if (pick === "total") {
    let html = day.winners.length
      ? `<div class="banner"><span class="crown">👑</span> Day winner: ${names(day.winners)} (${day.points[day.winners[0]]} pts)</div>`
      : `<p class="empty">No winner yet today.</p>`;
    // Total: just each player's points for the day. The scores themselves are under each game.
    const rows = players.map((p) => ({
      player: p,
      points: day.points[p] || 0,
      wins: Object.values(day.games).filter((g) => g.winners.includes(p)).length,
      played: Object.values(day.games).filter((g) => g.entries.some((e) => e.player === p)).length,
    })).sort((a, b) => b.points - a.points || b.wins - a.wins || a.player.localeCompare(b.player));
    html += standingsTable(rows, day.winners, [
      { label: "Pts", key: "points" }, { label: "Game wins", key: "wins" }, { label: "Played", key: "played" },
    ]);
    $("day-view").innerHTML = html + missingNote;
    return;
  }

  const result = day.games[pick];
  if (!result) {
    $("day-view").innerHTML = `<p class="empty">No ${GAMES[pick].name} results for this day yet.</p>`;
    return;
  }
  const sorted = [...result.entries].sort((a, b) =>
    (canWin(b) - canWin(a)) || (rankOf(b) - rankOf(a)));
  const headline = result.winners.length
    ? `<div class="banner"><span class="crown">👑</span> ${names(result.winners)} +${result.points}</div>`
    : `<p class="empty">No winner: ${pick === "connections" ? "nobody solved a group" : "everyone failed"}.</p>`;
  $("day-view").innerHTML = headline + `<table><tbody>${sorted.map((e) => `
      <tr class="${result.winners.includes(e.player) ? "winner" : ""}">
        <td>${escapeHtml(e.player)} <span class="score">${escapeHtml(describeResult(e))}</span></td>
        <td class="num">${e.uid === state.uid
          ? `<button class="small" data-remove="${pick}|${date}" aria-label="Remove my result">✕</button>` : ""}</td>
      </tr>`).join("")}</tbody></table>`;
}

function standingsTable(rows, winners, columns) {
  return `<table><thead><tr><th>Player</th>${columns.map((c) => `<th class="num">${c.label}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr class="${winners.includes(r.player) ? "winner" : ""}">
      <td>${escapeHtml(r.player)}</td>${columns.map((c) => `<td class="num">${r[c.key]}</td>`).join("")}</tr>`).join("")}
    </tbody></table>`;
}

function renderMonths(entries, players, group) {
  const select = $("month-select");
  const pick = gamePicker("month-game", groupGames(group));
  const months = [...new Set([today().slice(0, 7), ...monthsWithResults(entries)])].sort().reverse();
  const chosen = months.includes(select.value) ? select.value : months[0];
  select.innerHTML = months.map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join("");
  select.value = chosen;

  const standings = monthStandings(entries, players, chosen);
  if (standings.overall.length === 0) {
    $("month-view").innerHTML = `<p class="empty">No players yet.</p>`;
    return;
  }
  const isPast = chosen < today().slice(0, 7);
  const table = pick === "total" ? standings : standings.games[pick];
  // Days missed: days so far this month (from the group's start, through yesterday) with no post.
  const [y, m] = chosen.split("-").map(Number);
  const monthEnd = `${chosen}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA");
  const from = [`${chosen}-01`, group.startDate].sort().at(-1);
  const to = [monthEnd, yesterday].sort().at(0);
  const missed = daysMissed(entries, players, from, to, pick === "total" ? null : pick);
  const averages = pick === "total" ? {} : averageResults(entries.filter((e) => e.date.startsWith(chosen)), players, pick);
  const withMissed = (rows) => rows.map((r) => ({ ...r, missed: missed[r.player] ?? 0, avg: describeAverage(pick, averages[r.player]) }));
  const label = pick === "total" ? (isPast ? "Month winner" : "Leading") : `${GAMES[pick].name} ${isPast ? "winner" : "leader"}`;
  let html = table.winners.length
    ? `<div class="banner"><span class="crown">🏆</span> ${label}: ${names(table.winners)}</div>`
    : `<p class="empty">No points yet this month.</p>`;
  html += pick === "total"
    ? standingsTable(withMissed(standings.overall), standings.winners, [
      { label: "Pts", key: "points" }, { label: "Game wins", key: "wins" }, { label: "Day wins", key: "dayWins" }, { label: "Missed", key: "missed" },
    ])
    : standingsTable(withMissed(table.rows), table.winners, [
      { label: "Pts", key: "points" }, { label: "Wins", key: "wins" }, { label: "Avg", key: "avg" }, { label: "Missed", key: "missed" },
    ]);
  $("month-view").innerHTML = html;
}

function renderGroupView(group) {
  const players = groupPlayers(group, state.namesByUid);
  const entries = groupEntries(state.entries, group);
  $("group-title").textContent = group.name;
  $("group-code").textContent = group.code;
  $("group-members").textContent = players.length ? `Members: ${players.join(", ")}` : "";
  renderGroupGames(group);
  // No games yet: nothing to score, so the Day and Month boards wait.
  const hasGames = groupGames(group).length > 0;
  $("day-card").hidden = !hasGames;
  $("month-card").hidden = !hasGames;
  if (hasGames) {
    renderDay(entries, players, groupGames(group));
    renderMonths(entries, players, group);
  }
}

function render() {
  const signedIn = Boolean(state.uid);
  // Before Firebase reports in, show neither card.
  $("signin-card").classList.toggle("hidden", !state.signedOut);
  $("me-line").classList.toggle("hidden", !signedIn);
  $("me-name").textContent = myName();


  const group = signedIn ? currentGroup() : null;
  $("home-view").classList.toggle("hidden", !signedIn || Boolean(group));
  $("group-view").classList.toggle("hidden", !group);
  if (!signedIn) {
    return;
  }
  // One "Add your result" box, moved into whichever page is showing. (A group shows its own games.)
  const slot = $(group ? "add-slot-group" : "add-slot-home");
  if ($("add-card").parentElement !== slot) {
    slot.appendChild($("add-card"));
  }
  if (group) {
    renderGroupView(group);
  } else {
    renderGroupList();
  }
}

function refresh() {
  state.entries = toEntries(state.resultDocs, state.namesByUid);
  render();
}

// ---- Joining with an invite code ----

/** Looks up a typed code and asks whether to join that group. */
async function offerJoin(code) {
  if (state.groups.some((g) => g.code === code)) {
    showMessage("group-message", "You're already in that group.");
    return;
  }
  try {
    const group = await findGroup(code);
    if (!group) {
      showMessage("group-message", `There's no group with code ${code}. Check the code with your friend.`, true);
      return;
    }
    pendingJoin = code;
    const count = (group.members || []).length;
    $("join-offer-text").textContent = `Join "${group.name}" (${count} ${count === 1 ? "member" : "members"})? Your results will count on its scoreboard.`;
    $("join-offer-card").hidden = false;
    showMessage("group-message", "");
    window.scrollTo(0, 0);
  } catch (error) {
    showMessage("group-message", `Couldn't look up that code (${error.code || error.message}).`, true);
  }
}

function closeJoinOffer() {
  $("join-offer-card").hidden = true;
  pendingJoin = null;
}

$("join-offer-yes").addEventListener("click", async () => {
  const code = pendingJoin;
  try {
    await joinGroup(code);
    closeJoinOffer();
    showMessage("group-message", "You joined the group. Tap it below to see its scoreboard.");
    render();
  } catch (error) {
    showMessage("group-message", `Couldn't join (${error.code || error.message}).`, true);
  }
});

$("join-offer-no").addEventListener("click", closeJoinOffer);

// ---- Events ----

function signInBusy(busy) {
  $("signin-btn").disabled = busy;
  $("signup-btn").disabled = busy;
}

$("signin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  signInBusy(true);
  try {
    await signIn($("signin-name").value, $("signin-password").value);
    showMessage("signin-message", "");
  } catch (error) {
    showMessage("signin-message", authMessage(error.code), true);
  } finally {
    signInBusy(false);
  }
});

$("signup-btn").addEventListener("click", async () => {
  const name = $("signin-name").value;
  const password = $("signin-password").value;
  const problem = signUpProblem(name, password);
  if (problem) {
    showMessage("signin-message", problem, true);
    return;
  }
  signInBusy(true);
  try {
    await signUp(name, password);
    showMessage("signin-message", "");
  } catch (error) {
    showMessage("signin-message", authMessage(error.code), true);
  } finally {
    signInBusy(false);
  }
});

$("signout-btn").addEventListener("click", () => {
  history.replaceState(null, "", location.pathname);
  signOut();
});

$("group-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-open]");
  if (button) {
    location.hash = `group=${button.dataset.open}`;
  }
});

$("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("group-name").value;
  const problem = groupNameProblem(name);
  if (problem) {
    showMessage("group-message", problem, true);
    return;
  }
  // One group per tap: a double tap (or Enter plus a click) used to create two.
  const button = $("create-form").querySelector("button");
  if (button.disabled) {
    return;
  }
  button.disabled = true;
  try {
    const code = await createGroup(name, today());
    $("group-name").value = "";
    showMessage("group-message", "");
    location.hash = `group=${code}`;
  } catch (error) {
    showMessage("group-message", `Couldn't create the group (${error.code || error.message}).`, true);
  } finally {
    button.disabled = false;
  }
});

$("join-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = readGroupCode($("join-code").value);
  if (!code) {
    showMessage("group-message", "That doesn't look like a group code. Codes are 6 letters and numbers.", true);
    return;
  }
  $("join-code").value = "";
  offerJoin(code);
});

$("back-btn").addEventListener("click", () => {
  location.hash = "";
});

$("invite-btn").addEventListener("click", async () => {
  const group = currentGroup();
  if (!group) {
    return;
  }
  const link = siteLink();
  const text = `Join "${group.name}" on our Daily Scoreboard. Sign in at ${link}, tap "Join a group" and enter the code ${group.code}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: "Daily Scoreboard", text });
      return;
    }
    await navigator.clipboard.writeText(text);
    showMessage("invite-message", "Invite copied. Paste it in your group chat.");
  } catch {
    showMessage("invite-message", `Send your friends the code ${group.code} and this link: ${link}`);
  }
});

$("add-game-btn").addEventListener("click", () => {
  $("add-game-list").hidden = !$("add-game-list").hidden;
  showMessage("games-message", "");
});

/** Saves a group's new list of games. */
async function changeGames(group, games, done) {
  try {
    await setGroupGames(group.code, games);
    showMessage("games-message", done);
  } catch (error) {
    showMessage("games-message", `Couldn't change the games (${error.code || error.message}).`, true);
  }
}

$("group-games-card").addEventListener("click", async (event) => {
  const group = currentGroup();
  if (!group || !isCreator(group)) {
    return;
  }
  const add = event.target.closest("[data-add-game]")?.dataset.addGame;
  const remove = event.target.closest("[data-remove-game]")?.dataset.removeGame;
  if (add) {
    $("add-game-list").hidden = true;
    await changeGames(group, [...groupGames(group), add], `Added ${GAMES[add].name}.`);
  } else if (remove) {
    if (!window.confirm(`Remove ${GAMES[remove].name} from "${group.name}"? Its results stop counting here, but nothing is deleted. You can add it back later.`)) {
      return;
    }
    await changeGames(group, groupGames(group).filter((g) => g !== remove), `Removed ${GAMES[remove].name}.`);
  }
});

$("leave-btn").addEventListener("click", async () => {
  const group = currentGroup();
  if (!group || !window.confirm(`Leave "${group.name}"? Your results stay saved and still count in your other groups.`)) {
    return;
  }
  try {
    await leaveGroup(group.code);
    location.hash = "";
  } catch (error) {
    showMessage("invite-message", `Couldn't leave (${error.code || error.message}).`, true);
  }
});

$("add-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const parsed = parseShare($("share-text").value);
  if (!parsed) {
    showMessage("add-message", "That doesn't look like a Wordle, Connections, Daily Tens or Krillion share.", true);
    return;
  }
  const date = $("add-date").value || today();
  try {
    await saveResult(myName(), parsed, date);
    $("share-text").value = "";
    showMessage("add-message", `Saved ${GAMES[parsed.game].name} #${parsed.puzzle}: ${describeResult(parsed)}.`);
  } catch (error) {
    showMessage("add-message", `Couldn't save it (${error.code || error.message}). Check your connection and try again.`, true);
  }
});

// Q3: a result counts for its puzzle's own day. Pasting a share fills in that day, so a result
// posted after midnight still lands on the day it was played. The day can still be changed.
$("share-text").addEventListener("input", () => {
  const parsed = parseShare($("share-text").value);
  const date = parsed && puzzleDate(parsed.game, parsed.puzzle, state.resultDocs);
  if (!date) {
    return;
  }
  $("add-date").value = date;
  if (date !== today()) {
    const label = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    showMessage("add-message", `${GAMES[parsed.game].name} #${parsed.puzzle} is ${label}'s puzzle, so it counts for that day.`);
  } else {
    showMessage("add-message", "");
  }
});

// ---- Screenshot upload: the AI reads it, code checks it, the player confirms before saving ----

let shotFound = [];

function renderShotResults() {
  const box = $("shot-results");
  if (!shotFound.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `<div class="shot-list">${shotFound.map((r, i) => `
      <label class="shot-row ${r.puzzle ? "" : "cant"}">
        <input type="checkbox" data-shot="${i}" ${r.puzzle ? "checked" : "disabled"}>
        <span class="what"><strong>${GAMES[r.game].name}</strong> ${r.puzzle ? `#${r.puzzle}` : ""} · ${escapeHtml(describeResult(r))}
          ${r.puzzle ? "" : `<br><small>No puzzle number: paste the share text instead.</small>`}</span>
        ${r.puzzle ? `<input type="date" data-shot-date="${i}" value="${r.date}" aria-label="Day">` : ""}
      </label>`).join("")}</div>
    <div class="row" style="margin-top:10px">
      <button type="button" class="primary" id="shot-save">Save checked</button>
      <button type="button" class="ghost" id="shot-cancel">Cancel</button>
    </div>`;
}

$("shot-input").addEventListener("change", async () => {
  const file = $("shot-input").files[0];
  $("shot-input").value = "";
  if (!file) {
    return;
  }
  shotFound = [];
  renderShotResults();
  showMessage("shot-message", "Reading your screenshot…");
  try {
    const { readScreenshot } = await import("./reader.js"); // loads the AI only when it's used
    const { results, dropped, unreadable } = await readScreenshot(file);
    if (unreadable || !results.length) {
      showMessage("shot-message", "Couldn't find a Wordle, Connections, Daily Tens or Krillion result. Try a clearer screenshot of the result screen, or paste the share text.", true);
      return;
    }
    shotFound = results.map((r) => {
      // Puzzle number shown: use its own day. Not shown: assume today's puzzle.
      const puzzle = r.puzzle ?? puzzleForDate(r.game, today(), state.resultDocs);
      const date = (puzzle && puzzleDate(r.game, puzzle, state.resultDocs)) || today();
      return { ...r, puzzle, date };
    });
    renderShotResults();
    showMessage("shot-message", `Found ${shotFound.length} ${shotFound.length === 1 ? "result" : "results"}${dropped ? ` (skipped ${dropped} that didn't look right)` : ""}. Check them, then tap Save.`);
  } catch (error) {
    const why = error.busy ? "the AI is busy right now — try again in a minute" : error.code || error.message;
    showMessage("shot-message", `Couldn't read the screenshot (${why}). You can still paste the share text.`, true);
  }
});

$("shot-results").addEventListener("change", (event) => {
  const i = event.target.dataset.shotDate;
  if (i !== undefined) {
    shotFound[Number(i)].date = event.target.value;
  }
});

$("shot-results").addEventListener("click", async (event) => {
  if (event.target.id === "shot-cancel") {
    shotFound = [];
    renderShotResults();
    showMessage("shot-message", "");
    return;
  }
  if (event.target.id !== "shot-save") {
    return;
  }
  const chosen = [...$("shot-results").querySelectorAll("[data-shot]:checked")].map((box) => shotFound[Number(box.dataset.shot)]);
  if (!chosen.length) {
    showMessage("shot-message", "Tick at least one result to save.", true);
    return;
  }
  try {
    for (const r of chosen) {
      await saveResult(myName(), { game: r.game, puzzle: r.puzzle, result: r.result, failed: r.failed, solved: r.solved }, r.date);
    }
    showMessage("shot-message", `Saved ${chosen.map((r) => `${GAMES[r.game].name} ${describeResult(r)}`).join(", ")}.`);
    shotFound = [];
    renderShotResults();
  } catch (error) {
    showMessage("shot-message", `Couldn't save (${error.code || error.message}).`, true);
  }
});

$("day-view").addEventListener("click", async (event) => {
  const key = event.target.dataset?.remove;
  if (!key) {
    return;
  }
  const [game, date] = key.split("|");
  try {
    await removeResult(date, game);
  } catch (error) {
    showMessage("invite-message", `Couldn't remove it (${error.code || error.message}).`, true);
  }
});

$("day-date").addEventListener("change", render);
$("month-select").addEventListener("change", render);
$("day-game").addEventListener("change", render);
$("month-game").addEventListener("change", render);
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  render();
});

$("export-btn").addEventListener("click", () => {
  const data = { exported: new Date().toISOString(), players: state.namesByUid, groups: state.groups, results: state.entries };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `daily-scoreboard-${today()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
});

// ---- Start ----

// Already opened from the home screen? Then the install tip isn't needed on the main page.
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
  $("install-card").hidden = true;
}

$("add-date").value = today();
$("day-date").value = today();
renderGameLinks();
refresh();

connect({
  onSignedIn: (uid, name) => {
    state.uid = uid;
    state.myName = name;
    state.signedOut = false;
    $("signin-password").value = "";
    setStatus("Live: everyone sees the same scoreboard", "live");
    refresh();
  },
  onSignedOut: () => {
    Object.assign(state, { uid: null, myName: "", signedOut: true, namesByUid: {}, resultDocs: [], groups: [], groupsLoaded: false });
    closeJoinOffer();
    setStatus("Sign in to see your groups.");
    refresh();
  },
  onPlayers: (namesByUid) => {
    state.namesByUid = namesByUid;
    refresh();
  },
  onResults: (docs) => {
    state.resultDocs = docs;
    refresh();
  },
  onGroups: (groups) => {
    state.groups = groups;
    state.groupsLoaded = true;
    refresh();
  },
  onError: (error) => {
    setStatus(`Can't reach the scoreboard right now (${error.code || error.message}).`, "error");
  },
});

// Installable on a phone home screen: the service worker only passes requests through.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Exposed for debugging in the browser console.
window.scoreboard = { state, currentUid };
