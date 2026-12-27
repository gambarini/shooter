// NEON STRIKE — global leaderboard: PURE logic (no I/O, no external deps).
//
// Moved here from netlify/lib/ in roadmap item 52. Deliberately free of any
// platform API (Workers, Node, network) so it can be unit-tested with plain
// `node --test lib/leaderboard-core.test.mjs` — which is exactly what item 53's
// GitHub Actions workflow runs as a deploy gate. functions/api/scores.js is the
// thin I/O shell around this.
//
// What used to live here and does NOT any more: `insertRun`, `rankOf`, `topN`
// and `board`. Those were array manipulation standing in for a database — the
// leaderboard now lives in D1, so insertion is an INSERT, ranking is an indexed
// `count(*) WHERE score > ?`, and the board is a LIMIT query. `MAX_RUNS` went
// with them: the 100k cap only existed so a single JSON blob couldn't grow
// without bound, which is not a constraint a table has.

export const MAX_NAME = 12;
export const MAX_SCORE = 100_000_000; // sanity ceiling; the real check is plausibleRun
export const MAX_WAVE = 10_000;
export const TOP_N = 10;

// Strip control chars and angle brackets (a belt against HTML injection in the
// rendered table — full escaping still happens at render, see escapeHtml in
// index.html), collapse whitespace, clamp length. Empty -> "ANON".
export function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'ANON';
  const cleaned = raw
    .replace(/[\p{Cc}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
  return cleaned || 'ANON';
}

// Validate + clamp an incoming run. Returns a compact {n,s,w} record, or null if
// the payload is unusable (the handler turns null into a 400). No timestamp here
// — the handler stamps created_at so this stays pure/deterministic for tests.
export function validateRun(body) {
  if (!body || typeof body !== 'object') return null;
  const s = Math.floor(Number(body.score));
  const w = Math.floor(Number(body.wave));
  if (!Number.isFinite(s) || s < 0 || s > MAX_SCORE) return null;
  if (!Number.isFinite(w) || w < 1 || w > MAX_WAVE) return null;
  return { n: sanitizeName(body.name), s, w };
}

// ---- score-for-wave plausibility (roadmap item 39, anti-abuse) ----------------
// BEST-EFFORT ceiling: the max score a run could *theoretically* reach by wave W,
// used to reject obvious forgeries (e.g. MAX_SCORE claimed at wave 1). It is
// deliberately GENEROUS — a false reject of a real high run is worse than letting
// a forgery through (a determined forger can pick a plausible-looking pair
// anyway; this only raises the bar against casual abuse).
//
// Derivation from the game (index.html): each kill scores
//   base * combo * mutator.scoreMul   (+ flat style bonuses)
// with combo capped at 99 (killEnemy) and the only score multiplier being a
// mutator's scoreMul, max 2 (BERSERK). Style bonuses are flat and cap at
// 150+200+100 = 450 per kill. Highest per-kill base is a VOLATILE elite splitter
// (150 * 3 = 450). So a regular kill maxes at 450*99*2 + 450 = 89,550; a boss
// (base 1000) at 1000*99*2 + 450 = 198,450. We round both up for headroom.
//
// The combo bonus (items 48, 119) adds up to COMBO_BONUS_CAP * COMBO_BONUS = 16 * 0.25 = 4 times
// a kill's score on top of it, so a kill at a long combo is worth five of the above.
//
// Spawn counts: startWave sets toSpawn = 4 + floor(1.7*W), mutator waves multiply
// by up to 2 (SWARM), plus one boss per 5 waves. Splitter children are NOT counted
// in toSpawn, so real kills can exceed it — the flat 2x count headroom absorbs that.
const COMBO_MUL = 5;                      // the kill itself + the largest combo bonus
const PERKILL_MAX = 90_000 * COMBO_MUL;   // ceiling per regular kill (> theoretical 89,550, with the bonus)
const BOSS_MAX = 210_000 * COMBO_MUL;     // ceiling per boss kill  (> theoretical 198,450, with the bonus)
const FLAT_SLACK = 20_000;    // small-wave slack so wave 1 isn't razor-thin

export function maxPlausibleScore(wave) {
  const w = Math.max(1, Math.min(Math.floor(wave) || 1, MAX_WAVE));
  let enemies = 0;
  for (let n = 1; n <= w; n++) enemies += 2 * (4 + Math.floor(1.7 * n)); // 2x = mutator count headroom
  const bosses = Math.floor(w / 5);
  return enemies * PERKILL_MAX + bosses * BOSS_MAX + FLAT_SLACK;
}

// True iff `score` is within the plausible ceiling for `wave`. The handler turns
// false into a rejection (well-formed but implausible — distinct from a malformed
// payload, which validateRun rejects).
export function plausibleRun(score, wave) {
  return Number.isFinite(score) && score <= maxPlausibleScore(wave);
}

// ---- daily challenge (roadmap item 43) ----------------------------------------
// The UTC day an instant falls on, "YYYY-MM-DD". index.html seeds a daily run from the same
// string, read off the player's own clock.
export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// A day a board can be asked for: the right shape and a real date.
export function isDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
         !Number.isNaN(Date.parse(day)) && utcDay(Date.parse(day)) === day;
}

// Which board a submit belongs to: null for the all-time one, the day for a daily run, or
// undefined when it claims a day it cannot have been played on (the handler's 400). A run
// belongs to the day it STARTED, which the server knows from when it issued the token; the
// slack covers a player whose clock is a little off around midnight.
const DAY_SLACK_MS = 10 * 60 * 1000;
export function dailyDayOf(body, issuedAt) {
  if (body.mode === undefined) return null;
  if (body.mode !== 'daily' || !isDay(body.day)) return undefined;
  return body.day === utcDay(issuedAt - DAY_SLACK_MS) || body.day === utcDay(issuedAt + DAY_SLACK_MS)
    ? body.day : undefined;
}
