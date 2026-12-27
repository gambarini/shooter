// Visual A/B against an older build, as a number (roadmap item 65).
//
//   make playtest ARGS="--scenario ab --baseline v0.21.5"
//
// Proving a visual refactor changed nothing used to mean serving the old index.html on a
// second port and eyeballing two windows — which is a judgement, not a result, and one
// nobody repeats on the fifth pose. This turns it into a mean absolute difference per
// camera pose, with the worst 16x16 tile named so a failure says *where* the frame moved.
//
// Four decisions worth keeping:
//
// - **The signature is computed IN THE PAGE**, so the rig stays dependency-free: the
//   canvas is drawn down to a 16x16 grid through a 2D context and read back as 768
//   numbers. No image library, and nothing to install before `make playtest` runs.
// - **It is sampled inside a one-shot rAF**, registered per capture. The renderer has no
//   `preserveDrawingBuffer`, so the drawing buffer is only readable between the render and
//   the composite — and rAF callbacks fire in registration order, so a callback registered
//   now always runs after the game's `animate()`, which registered its loop at boot.
//   Reading the canvas from anywhere else returns black, silently and identically for both
//   builds, which would make every pose score a perfect 0.
// - **The arena is held empty and the camera is placed**, never played. One enemy is left
//   permanently *pending* — `toSpawn = 1` with the spawn timer parked at infinity — because
//   the wave-clear test is `toSpawn === 0 && enemies.length === 0`: an arena emptied the
//   obvious way clears wave 1 on the first frame and the upgrade screen slides in over
//   every pose, at a wall-clock moment that differs between the two builds. Each pose is
//   then a fixed position and look target; the bot's motion would photograph two builds
//   from two different places.
// - **A vs A runs first.** The noise floor is MEASURED and printed every run, and the
//   scenario fails if it ever climbs near the threshold. A threshold guessed against
//   nondeterminism you never measured is a threshold that starts crying wolf on somebody
//   else's machine. Note that `state.paused` would freeze almost none of that noise:
//   `updateEnv` and `updateAttract` are called OUTSIDE the running/paused gate on purpose
//   ("the arena idles alive"). Stopping the clocks in `pose()` is what actually works — and
//   the floor must be measured in the SAME mode the comparison will run in, which is why the
//   baseline's mode is read from its source before any capture happens.
//
// And one the poses themselves cost an item to learn: **look at what a pose frames.** The
// original six were chosen for coverage on paper and never eyeballed; four of them stood
// inside the pillar at the arena origin and photographed its interior face. `--save-poses`
// writes every pose on a pass, and that review is now part of changing one.
//
// PNGs are written on failure only: the number says something changed, the picture says
// what. On a pass they would be identical frames of the baseline's picture.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { serve } from '../server.mjs';
import { BOOTED } from '../probes.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const OUT = join(ROOT, '.playtest');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const N = 16;                 // tiles per side; 768 numbers per signature
// TWO thresholds, because the two kinds of visual change do not look alike in one number.
//
// A global change moves the whole frame a little: bloom off scores 5-12 MAD, and the mean
// catches it easily. A LOCAL change moves a few tiles a lot and barely moves the mean —
// repainting a sector's grid line colour scores 0.10-0.89 MAD, comfortably under any
// threshold the noise permits, while shifting its worst tile by 12-32. Assert the mean and
// you miss every recolour; assert the worst tile and a single drifting dust mote fails the
// run. So: both, each tuned against the measured floor.
//
// Fully pinned (both builds carrying __probe.fixedDt, item 79), A-vs-A measures 0.000 MAD
// with a worst tile of 0.0 — the frame is frozen, so the two captures are the same picture,
// not merely a similar one. 1.0 and 4.0 therefore sit entirely above the floor and ~3x under
// the smallest change worth catching. Against a baseline too old to freeze, BOTH builds run
// unpinned (see `pose`) and the floor rises to ~0.12 MAD with worst tiles of 13-17, which is
// why the tile assertion is made only when both builds can hold their clocks.
const THRESHOLD = 1.0;        // mean absolute difference, 0..255 per channel
const TILE_THRESHOLD = 4.0;   // ...and no single tile may move more than this
const FLOOR_MARGIN = 4;       // A-vs-A must stay this many times under both
// The enemy lineup (item 101) is frozen from its first frame and has none of the arena's
// free-running subjects in it, so its measured A-vs-A floor is exactly 0.000 / 0.0 — and the
// changes it exists to catch are SMALL: a bulwark windup pulsing 0.6 brighter moves its
// worst tile by 3.3, a block flash 0.4 dimmer by 3.0, both under TILE_THRESHOLD. Its own
// pair sits just above that floor and under those, and the same FLOOR_MARGIN check guards it.
const LINEUP_THRESHOLD = 0.02, LINEUP_TILE_THRESHOLD = 1.0;

// Fixed poses. The player stands still in an empty arena and looks at a named point, so
// the same pose is the same picture on any build: the four walls from near the centre
// (trims, mood lighting, dust), a shallow sweep down the receding grid, and the spawn
// corner looking back across the whole arena (everything at once, at depth).
//
// **Stand at z = 12, not at the origin** (item 79). The arena's pillar list opens with
// `[0, 0, 8, 6, 8]` — an 8x8 pillar 6 units tall, centred on the origin — so an eye at
// (0, 1.7, 0) is INSIDE it. That was the first five poses' real subject: `centre-east`
// photographed a flat pink interior face and nothing else, no grid, no trim, no sky, and
// three of the others spent 40% of the frame on it. A check whose frame cannot change is a
// check that can never fail, and it was also photographing a place the game never renders
// in play, since obstacle collision keeps a real player out of that box. Twelve units north
// is the nearest spot clear of every pillar (the next is `[18, 20]`, and `[6, -38]`),
// keeps all four compass sightlines, and hands `centre-south` a pillar and its cap at a
// legible 8 units — the one subject the old poses only ever saw from the inside.
//
// `floor-sweep` is shallow on purpose. A steep look straight down scores ~0.00 against a
// recoloured grid, because from eye height you see two or three antialiased lines and a
// lot of dark floor, and a 16x16 average erases them. Looking down the length of the grid
// puts hundreds of lines in the frame, which is what makes the grid shader assertable at
// all. It sweeps SOUTH while `centre-north` looks north for the same reason: from z = 12
// the origin pillar sits 8 units up the northward sightline and would take the middle
// third of the frame — grid the sweep exists to count. North keeps it (a pillar and its
// lit cap at a legible distance is worth one pose), south is the clear run.
// If a pose ever has to be replaced, replace it with one that sees MORE of the thing
// it is there for, not a prettier angle — and then LOOK at it (`--save-poses`), because
// that is the check the first six never got.
const ARENA = 70;
const EYE_Z = 12;
const POSES = [
  { name: 'centre-north', at: [0, EYE_Z],  look: [0, 2, -ARENA] },
  { name: 'centre-east',  at: [0, EYE_Z],  look: [ARENA, 2, 0] },
  { name: 'centre-south', at: [0, EYE_Z],  look: [0, 2, ARENA] },
  { name: 'centre-west',  at: [0, EYE_Z],  look: [-ARENA, 2, 0] },
  { name: 'floor-sweep',  at: [0, EYE_Z],  look: [0, -3, EYE_Z + 26] },
  { name: 'spawn-corner', at: [40, 40],    look: [-ARENA, 4, -ARENA] },
];

// The gun, on its own (item 81). It rides the camera, so it used to sit at the same place in
// every pose above and every lineup pose: a change to it failed all of them, and none said it
// was the gun. Those poses now hide it (`__probe.fn.showGun`) and these guard it, one per
// weapon, held up against the sky so nearly nothing else is in the frame. Against a baseline
// without the hook the gun stays in every pose of BOTH builds, for the reason clocks are
// pinned on both or neither.
const WEAPON_POSES = ['blaster', 'shotgun', 'rocket', 'rail'].map((name, weapon) =>
  ({ name: `weapon-${name}`, weapon, at: [0, EYE_Z], look: [0, 30, EYE_Z + 20] }));

// Set up a run that will never move: no spawn queue, no pickup timer, the player parked.
// `state.time` is pinned per capture so the grid shader's own pulse (0.85 + 0.15*sin(t))
// is at the same phase in both builds — otherwise the brightest thing in five of these six
// poses is being sampled at a random point of its cycle.
const PIN_TIME = 30;
const HOLD = `p.state.toSpawn = 1; p.state.spawnTimer = 1e9;   // pending forever: spawns nothing, clears never
  p.state.pickupTimer = 1e9; p.state.betweenWaves = 0;`;
const ARM = `const p = window.__probe;
  document.getElementById('startBtn').click();
  ${HOLD}                       // same turn as the click, so update() never runs without it
  p.driven = true; p.turbo = 1;
  p.player.maxHp = 1e7; p.player.hp = 1e7;
  return true;`;

// `hold` places the camera; `pin` additionally stops every clock the frame is a function of
// — state.time (the grid shader's 0.85 + 0.15*sin(t) pulse), envTime (a +/-38% breath on
// every wall trim, accumulating from page load), and then `fixedDt = 0` so neither advances
// again before the capture. The pin is applied ONLY in the same eval as the freeze: pinning
// in one CDP round-trip and freezing in the next leaves however many frames ran in between,
// and the residual showed up as a 5 ms clock skew and a 0.005 MAD floor.
//
// `resetEnv()` is called unguarded here, unlike everywhere else this scenario touches an old
// build: `pin` is true only when the `fixedDt` marker matched, and that field postdates
// resetEnv, so the chain marker => fixedDt => resetEnv holds. The freeze also cannot outlive
// a pose — THAW follows every pinned capture, and every path out of here (the next `goto`,
// the `finally`) reloads the page, which drops the flag with it.
//
// Both builds always run in the SAME mode, which is the point (item 79). Pinning the build
// under test while the baseline's env clock ran free was worse than pinning neither: the
// asymmetry put A at phase 0 and B at whatever phase it had reached, worth up to 1.1 MAD on
// a trim-heavy pose — a red check on nothing. Two unpinned pages photographed on the same
// capture schedule land on the same phase by construction, and measure 0.004.
const pose = (pz, pin, hideGun) => `const p = window.__probe;
  ${HOLD}
  ${pz.weapon === undefined ? '' : `p.fn.selectWeapon(${pz.weapon});`}
  ${hideGun ? `p.fn.showGun(${pz.weapon !== undefined});` : ''}
  ${pin ? `p.fn.resetEnv();
  p.state.time = ${PIN_TIME};
  p.fixedDt = 0;` : '// unpinned: the baseline cannot hold its clocks, so this build does not either'}
  p.player.pos.x = ${pz.at[0]}; p.player.pos.z = ${pz.at[1]};
  p.player.vel.set(0, 0, 0);
  p.lookAt(${pz.look[0]}, ${pz.look[1]}, ${pz.look[2]});
  return true;`;

// --- The enemy lineup (item 101) -------------------------------------------------------
//
// The six poses above photograph an EMPTY arena, so they can say nothing about how an
// enemy looks — and item 101 moved every enemy's look behind a new seam while promising
// "no visual difference". The lineup is the half of `ab` that can fail on that: one
// staged scene holding every enemy type, both bosses, all three elite kinds and both
// broods of minis, each put into the state whose glow the game used to write by hand —
// the hit flash, the shooter charge, the exploder fuse, the wasp telegraph, a bulwark's
// windup, open stagger and block flash, the melee boss's enrage strobe, the artillery's
// rage tint, volley swell and materialize flash.
//
// It must run UNCHANGED on any baseline that can pin (it uses only `startWave`,
// `damageEnemy`, `enemies` and `fixedDt`, all older than item 79), which rules out a
// spawn hook: one added now would exist on one side of the diff only. So:
//
// - **Types are forced by scripting `Math.random` for `spawnEnemy` alone.** The type,
//   hue and elite rolls are the first ones it makes, in a fixed order, and the script is
//   only consumed by calls whose stack is inside `spawnEnemy` — every other caller in the
//   frame (particles, dust) draws from the PRNG below. Reorder those rolls in
//   `spawnEnemy` and this stages the wrong type, on the current build only: a red lineup.
// - **Its own PRNG, installed in the same eval as the start click.** The harness seed is
//   no help here: the title screen ticks for a wall-clock-dependent number of frames
//   before any eval lands, so the seeded stream is at a different position on every load.
//   Three.js draws every Object3D's and material's UUID from `Math.random` too, so those
//   calls get a stream of their own: a build that adds or drops one object per enemy (item
//   101's root Group did) would otherwise shift every roll after it — a different boss
//   name, a different bob — and score a moved frame for a change nobody can see.
// - **The whole staging is ONE eval**, frozen from its first line, stepping the sim with
//   awaited rAFs only — so the frame count, and with it every roll, is the same on both
//   builds. `fixedDt = 0` still runs update(dt = 0) every frame, which is exactly what
//   makes the staged states hold: every timer stays put, and every per-frame material
//   write is re-made at the pinned `state.time` each frame.
// - **One 1 ms tick** carries the artillery out of its enrage stagger, because the
//   rage tint is written at the moment a stagger ENDS and a frozen clock never ends one.
//   It runs before anything else is staged, so all it moves is the two bosses.
// - **One player position for every lineup pose.** The shooter's charge only shows with a
//   clear line to the player, and a bulwark charge ends against the player's position —
//   moving the camera between poses would re-stage the scene. Only the look target moves.
const LINEUP_AT = [0, 46];
const LINEUP_POSES = [
  { name: 'lineup-left',   look: [-8, 2.4, 24] },
  { name: 'lineup-right',  look: [8, 2.4, 24] },
  { name: 'lineup-air',    look: [0, 7, 28] },
  { name: 'lineup-melee',  look: [-20, 3.5, 32] },
  { name: 'lineup-artillery', look: [20, 3, 32] },
];
const NO = 0.99, YES = 0, ANGLE = 0.5;   // ANGLE puts the spawn roll at (-64, 0), far from the player
export const LINEUP = `return (async () => { const p = window.__probe;
  const prng = seed => { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  p.seed = null;                          // rolls come from Math.random, scripted below (item 105)
  const rnd = prng(0x2f6b1d3), uuid = prng(0x51ed27);
  let script = [];
  Math.random = () => {
    const st = new Error().stack;
    if (st.includes('generateUUID')) return uuid();
    return (script.length && /at spawnEnemy \\(/.test(st)) ? script.shift() : rnd();
  };
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const hold = () => { ${HOLD} };
  const pin = () => { p.fn.resetEnv(); p.state.time = ${PIN_TIME}; };

  document.getElementById('startBtn').click();
  p.fixedDt = 0; pin(); hold();
  p.driven = true; p.turbo = 1;
  p.player.maxHp = 1e7; p.player.hp = 1e7;
  p.player.pos.x = ${LINEUP_AT[0]}; p.player.pos.z = ${LINEUP_AT[1]}; p.player.vel.set(0, 0, 0);
  await frame();

  // Both bosses, synchronously: startWave spawns one on every fifth wave.
  p.fn.startWave(5); p.fn.startWave(10); hold(); p.state.mutator = null;
  const melee = p.enemies.find(e => e.bossKind === 'melee');
  const art = p.enemies.find(e => e.bossKind === 'artillery');
  melee.mesh.position.set(-20, melee.mesh.position.y, 32);
  art.mesh.position.set(20, art.mesh.position.y, 32);
  melee.fireCD = art.fireCD = 1e9;
  melee.introT = 0;                       // its glow belongs to the enrage strobe
  p.fn.damageEnemy(melee, melee.maxHp * 0.55, null, false, null, 0, 'HARNESS');
  p.fn.damageEnemy(art, art.maxHp * 0.55, null, false, null, 0, 'HARNESS');
  art.staggerT = 1e-6;                    // ...and this one leaves its stagger next tick
  p.fixedDt = 0.001;
  await new Promise(r => requestAnimationFrame(() => { p.fixedDt = 0; r(); }));
  await frame();
  art.miniCD = 0;                         // a siege deployment, on the next frame
  await frame();
  art.miniCD = 1e9;

  const spawn = async (...rolls) => {
    script = [${ANGLE}, ...rolls];
    p.state.toSpawn = 2; p.state.spawnTimer = 0;
    await frame();
    script = []; hold();
    return p.enemies[p.enemies.length - 1];
  };
  const at = (e, x, z, yaw) => { e.mesh.position.x = x; e.mesh.position.z = z; if (yaw !== undefined) e.mesh.rotation.y = yaw; return e; };
  // Rolls after the angle: isShooter, isExploder, isWasp, isBulwark, isSplitter (each
  // short-circuits the rest), the chaser's hue, then the elite roll and the elite's kind.
  const chaser   = at(await spawn(${NO}, ${NO}, ${NO}, ${NO}, ${NO}, 0.2, ${NO}), -12, 32);
  const flashed  = at(await spawn(${NO}, ${NO}, ${NO}, ${NO}, ${NO}, 0.7, ${NO}), -8, 32);
  const shooter  = at(await spawn(${YES}, ${NO}), -4, 32);
  const exploder = at(await spawn(${NO}, ${YES}, ${NO}), 0, 32);
  const lit      = at(await spawn(${NO}, ${YES}, ${NO}), 4, 32);
  const wasp     = at(await spawn(${NO}, ${NO}, ${YES}, ${NO}), -6, 30);
  const waspTel  = at(await spawn(${NO}, ${NO}, ${YES}, ${NO}), 6, 30);
  const windup   = at(await spawn(${NO}, ${NO}, ${NO}, ${YES}, ${NO}), -12, 22, 0);
  const stagger  = at(await spawn(${NO}, ${NO}, ${NO}, ${YES}, ${NO}), -6, 22, 0);
  const blocked  = at(await spawn(${NO}, ${NO}, ${NO}, ${YES}, ${NO}), 0, 22, 0);
  const splitter = at(await spawn(${NO}, ${NO}, ${NO}, ${NO}, ${YES}, ${NO}), 8, 32);
  const eSwift   = at(await spawn(${NO}, ${NO}, ${NO}, ${NO}, ${NO}, 0.7, 0, 0.1), 6, 22);
  const eVolat   = at(await spawn(${YES}, 0, 0.5), 12, 22);
  const eShield  = at(await spawn(${NO}, ${NO}, ${NO}, ${YES}, 0, 0.9), 12, 32, 0);

  // The splitter's brood: kill a second splitter behind the camera, then bring them in.
  const doomed = at(await spawn(${NO}, ${NO}, ${NO}, ${NO}, ${YES}, ${NO}), 0, 62);
  p.fn.damageEnemy(doomed, 1e9, null, false, null, 0, 'HARNESS');
  hold();
  p.enemies.filter(e => e.mini && !e.siege).forEach((e, i) => at(e, -10 + i * 3, 38));
  p.enemies.filter(e => e.siege).forEach((e, i) => at(e, 4 + i * 3, 38));

  // The states the game used to write by hand.
  flashed.damageTimer = 0.1;
  shooter.fireCD = 0.2;                   // charge 0.5: core swollen, hull ramping
  lit.fuse = 0.3;
  waspTel.waspState = 'telegraph'; waspTel.waspT = 0.5;
  windup.bwState = 'windup'; windup.bwT = 0.5;
  stagger.bwState = 'charge'; stagger.bwT = 0;   // ends on the next frame -> bulwarkStagger
  blocked.bwT = 1e9; blocked._plateFlash = 0.075;   // mid-spike of the block flash
  eShield.bwT = 1e9;
  art.volleyT = 0.2;
  await frame(); await frame();
  // Boss spawns, enrages and kills all add screen shake, which jitters the camera with a
  // fresh random every frame and only decays with dt — frozen, it would shake forever.
  pin(); p.state.shake = 0;
  await frame();

  const kinds = p.enemies.map(e => e.type === 'boss' ? 'boss-' + e.bossKind
    : e.mini ? (e.siege ? 'siege-mini' : 'mini') : (e.elite ? 'elite-' + e.elite : e.type));
  return { kinds: [...new Set(kinds)].sort(), count: p.enemies.length,
           states: { charge: shooter.charge, fuse: lit.fuse, wasp: waspTel.waspState, windup: windup.bwState,
                     stagger: stagger.bwState, phase: melee.phase + '/' + art.phase } };
  })();`;
// Every type the lineup must hold, on both builds — a staging that quietly lost one would
// photograph a scene that cannot change where it was meant to.
const LINEUP_KINDS = ['boss-artillery', 'boss-melee', 'bulwark', 'chaser', 'elite-SHIELDED', 'elite-SWIFT',
                      'elite-VOLATILE', 'exploder', 'mini', 'shooter', 'siege-mini', 'splitter', 'wasp'];

// The weapon poses are as still as the lineup and a change to one box of a gun is as small, so
// they share its pair.
const limits = pz => LINEUP_POSES.includes(pz) || WEAPON_POSES.includes(pz) ? { mad: LINEUP_THRESHOLD, tile: LINEUP_TILE_THRESHOLD }
                                               : { mad: THRESHOLD, tile: TILE_THRESHOLD };

// Aim, then let two frozen frames pass so the camera the look target moved is the one drawn.
const lineupLook = (pz, hideGun) => `const p = window.__probe;
  ${hideGun ? 'p.fn.showGun(false);' : ''}
  p.lookAt(${pz.look[0]}, ${pz.look[1]}, ${pz.look[2]});
  return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));`;

// Returns the 768 numbers AND the clock the frame was drawn at (item 79). The clock is
// what tells a floor failure apart from a real one: two captures of the same build that
// disagree while `time` matches are a genuine nondeterminism, and two that disagree with
// `time` apart are just a frame that got an extra `dt` between the pin and the read.
// Let the clocks run again — the next pose has to be able to settle.
const THAW = `const p = window.__probe;
  if ('fixedDt' in p) p.fixedDt = null; return true;`;

const SIGNATURE = `
  const src = window.__probe.renderer.domElement;
  return new Promise(res => requestAnimationFrame(() => {
    const c = document.createElement('canvas'); c.width = ${N}; c.height = ${N};
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, ${N}, ${N});
    const d = g.getImageData(0, 0, ${N}, ${N}).data;
    const out = new Array(${N} * ${N} * 3);
    for (let i = 0; i < ${N} * ${N}; i++) {
      out[i * 3] = d[i * 4]; out[i * 3 + 1] = d[i * 4 + 1]; out[i * 3 + 2] = d[i * 4 + 2];
    }
    res({ px: out, time: window.__probe.state.time });
  }));`;

// Mean absolute difference across all 768 channels, plus the tile that moved most — a
// single number says a build changed, the tile says which corner of the frame to look at.
function compare(a, b) {
  let sum = 0, worst = { tile: -1, delta: 0 };
  for (let i = 0; i < N * N; i++) {
    let tile = 0;
    for (let c = 0; c < 3; c++) { const d = Math.abs(a.px[i * 3 + c] - b.px[i * 3 + c]); sum += d; tile += d; }
    tile /= 3;
    if (tile > worst.delta) worst = { tile: i, delta: tile };
  }
  return { mad: sum / (N * N * 3), worstTile: worst.tile, worstDelta: worst.delta,
           clockSkew: Math.abs(a.time - b.time),
           worstAt: worst.tile < 0 ? 'no tile moved at all'
                                   : `col ${worst.tile % N}, row ${Math.floor(worst.tile / N)} of ${N}` };
}

async function goto(ctx, url, label) {
  await ctx.send('Page.navigate', { url });
  await ctx.waitFor(BOOTED, { timeout: 30_000, label: `${label} booted` });
  await ctx.eval('window.__probe.driven = true; window.__probe.turbo = 1; return true;');
}

// Every pose, on whatever build is currently loaded. `save` writes each frame to
// .playtest/ (--save-poses) — a pose that frames nothing is a check that can never fail,
// and the only way to know which is which is to look (item 79).
async function capture(ctx, { pin, hideGun, guns, save = false, url, label } = {}) {
  // The railgun has to be owned before a run starts, and ownership is read at boot.
  await ctx.eval(`localStorage.setItem('neonstrike.railgun', '1'); return true;`);
  await goto(ctx, url, label);
  await ctx.eval(ARM);
  const sigs = {};
  for (const pz of [...POSES, ...guns]) {
    await strike(ctx, pz, pin, hideGun);
    // selectWeapon ignores a weapon the build does not have, which would photograph the last one.
    if (pz.weapon !== undefined) {
      const held = await ctx.eval('return window.__probe.currentWeapon;');
      if (held !== pz.weapon) ctx.check(`ab: ${pz.name} is in hand on ${label}`, false, `weapon ${held} is`);
    }
    if (save) await shoot(ctx, `pose-${pz.name}`);
    sigs[pz.name] = await ctx.eval(SIGNATURE, { awaitPromise: true });
    if (pin) await ctx.eval(THAW);
  }
  // The lineup needs a page nobody has played on (see LINEUP), and it needs the freeze —
  // so it is staged only when both builds can pin, which is also when the tile half runs.
  if (pin) {
    await goto(ctx, url, label);
    const staged = await ctx.eval(LINEUP, { awaitPromise: true });
    const missing = LINEUP_KINDS.filter(k => !staged.kinds.includes(k));
    ctx.check(`ab: the enemy lineup staged every type on ${label}`, missing.length === 0,
              missing.length ? `missing ${missing.join(', ')}` :
              `${staged.count} enemies, ${staged.kinds.length} kinds; ${JSON.stringify(staged.states)}`);
    for (const pz of LINEUP_POSES) {
      await ctx.eval(lineupLook(pz, hideGun), { awaitPromise: true });
      if (save) await shoot(ctx, `pose-${pz.name}`);
      sigs[pz.name] = await ctx.eval(SIGNATURE, { awaitPromise: true });
    }
  }
  return sigs;
}

// Place the camera with the sim still running, so it, the gun sway and the mood settle; then
// pin + freeze, in one turn.
async function strike(ctx, pz, pin, hideGun) {
  await ctx.eval(pose(pz, false, hideGun));
  await sleep(120);
  await ctx.eval(pose(pz, pin, hideGun));
}

// The failing poses again on one build, for a person to look at.
async function photograph(ctx, bad, { pin, hideGun, url, label, suffix }) {
  const still = bad.filter(pz => !LINEUP_POSES.includes(pz)), crowd = bad.filter(pz => LINEUP_POSES.includes(pz));
  if (still.length) {
    await goto(ctx, url, label);
    await ctx.eval(ARM);
    for (const pz of still) {
      await strike(ctx, pz, pin, hideGun);
      await shoot(ctx, `${pz.name}-${suffix}`);
      if (pin) await ctx.eval(THAW);
    }
  }
  if (crowd.length) {
    await goto(ctx, url, label);
    await ctx.eval(LINEUP, { awaitPromise: true });
    for (const pz of crowd) {
      await ctx.eval(lineupLook(pz, hideGun), { awaitPromise: true });
      await shoot(ctx, `${pz.name}-${suffix}`);
    }
  }
}

async function shoot(ctx, name) {
  try {
    mkdirSync(OUT, { recursive: true });
    const s = await ctx.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `ab-${name}.png`), Buffer.from(s.data, 'base64'));
  } catch { /* a screenshot is a courtesy, never a reason to fail a run */ }
}

export default async function ab(ctx) {
  const { cfg } = ctx;
  // --url points at a build somebody else is serving, and the baseline half of this needs
  // the harness's own server plus a git checkout of the ref. Fail loudly rather than
  // logging a skip: a scenario that quietly does nothing reports green for work it
  // did not do, which is the exact failure item 64 was written to avoid.
  if (cfg.url) {
    ctx.check('ab: runs against the repo, not --url', false,
              'the baseline is served from git show; re-run without --url');
    return;
  }

  const ref = cfg.baseline;
  let baselineSrc;
  try {
    baselineSrc = execFileSync('git', ['show', `${ref}:index.html`], { cwd: ROOT, maxBuffer: 1 << 28 });
  } catch (e) {
    ctx.check(`ab: baseline ref ${ref} resolves`, false, String(e.message).split('\n')[0]);
    return;
  }
  ctx.check(`ab: baseline ref ${ref} resolves`, true, `${(baselineSrc.length / 1024).toFixed(0)}KB of index.html`);

  // Which mode both builds will run in, decided from the baseline SOURCE because the A-vs-A
  // floor is measured before the baseline is ever loaded — and it has to be measured in the
  // mode the comparison will use, or it characterises something else. `probe.fixedDt` is the
  // marker: it arrived (item 79) after `__probe.fn.resetEnv` (item 65), so a build carrying
  // it carries both pins.
  //
  // It is a substring test against a moving target, so it has a safety net rather than a
  // guarantee: rename or destructure `probe.fixedDt` in index.html and this silently reads
  // false, the run drops to unpinned mode and the tile assertion quietly disappears — green,
  // checking less. What stops that is the runtime cross-check below (`runs in the mode its
  // source advertised`), which fails the run when the marker and the loaded page disagree.
  // If you move that field, that check is where you will find out.
  const pinned = baselineSrc.includes('probe.fixedDt');
  if (!pinned) ctx.log(`baseline ${ref} predates __probe.fixedDt, so NEITHER build pins its clocks ` +
                       `for this run — symmetric and unpinned beats pinned-vs-unpinned, which scored ` +
                       `up to 1.1 MAD on phase alone. No tile assertion at this floor.`);

  // Same rule for the gun (item 81): hidden on both builds or on neither. A ref too old to hide it
  // keeps it in all the poses, which guard it as they always did.
  const hideGun = pinned && baselineSrc.includes('showGun:');
  const guns = !pinned ? [] : WEAPON_POSES.filter(pz => pz.weapon < 3 || baselineSrc.includes('grantRailgun'));
  if (!hideGun) ctx.log(`baseline ${ref} cannot hide its gun, so it is in every pose: one tile failing in ` +
                        `all of them, right of centre and low, is the gun`);

  const dir = join(OUT, `ab-baseline${cfg.run}`);   // per --run: two may be going at once
  // Emptied first: another ref's models left here would dress this one in the wrong art.
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), baselineSrc);
  // Item 110: the ref's own models, from git and not the working tree. Without them every
  // load 404s, the baseline falls back to primitives, and the lineup compares two art styles.
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 28 });
  for (const file of git('ls-tree', '-r', '--name-only', ref, '--', 'assets').toString().split('\n').filter(Boolean)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), git('show', `${ref}:${file}`));
  }
  let baselineServer = null;

  try {
    // --- A, then A again: the noise floor ------------------------------
    // `capture` loads the page fresh every time. Unpinned, the arena idle clock
    // accumulates from page load, so two captures line up on phase only if their pages are
    // the same age at the same pose — a1 taken on the page the runner happened to leave
    // booted, against a2 taken after a reload, measured 0.219 MAD of pure age difference.
    const here = { hideGun, guns, url: ctx.url, label: 'the working tree' };
    const a1 = await capture(ctx, { pin: pinned, save: cfg.savePoses, ...here });
    const a2 = await capture(ctx, { pin: pinned, ...here });
    // The lineup poses ride along only when both builds can pin (see `capture`).
    const ALL = pinned ? [...POSES, ...guns, ...LINEUP_POSES] : POSES;
    const floors = ALL.map(pz => compare(a1[pz.name], a2[pz.name]));
    const floor = Math.max(...floors.map(f => f.mad));
    const floorTile = Math.max(...floors.map(f => f.worstDelta));
    // The floor has to clear the assertions that will actually be MADE. Unpinned, the tile
    // assertion is skipped below, so demanding tile headroom here would fail a run on a
    // number nothing goes on to use. Each pose is held to its OWN pair (see `limits`).
    ctx.check('ab: the same build twice scores at the noise floor',
              floors.every((f, i) => f.mad * FLOOR_MARGIN < limits(ALL[i]).mad &&
                                     (!pinned || f.worstDelta * FLOOR_MARGIN < limits(ALL[i]).tile)),
              `worst pose ${floor.toFixed(3)} MAD / tile ${floorTile.toFixed(1)}, ` +
              `thresholds ${THRESHOLD} / ${pinned ? TILE_THRESHOLD : 'n/a (unpinned)'}, weapons and lineup ${LINEUP_THRESHOLD} / ${LINEUP_TILE_THRESHOLD} ` +
              `(needs ${FLOOR_MARGIN}x headroom)`);
    ctx.log(`noise floor per pose: ${ALL.map((pz, i) => `${pz.name} ${floors[i].mad.toFixed(3)}`).join(' · ')}`);
    // Item 79: the clock is the discriminator, so it is read on every run and not only on a
    // red one. Frozen, any skew at all means the freeze did not hold and the floor above is
    // measuring elapsed time rather than nondeterminism — which is what it was measuring for
    // four items. Unfrozen (an old baseline), skew is expected and is reported, not asserted.
    const skew = Math.max(...floors.map(f => f.clockSkew));
    if (pinned) {
      ctx.check('ab: both captures of the same build were drawn at the same sim clock',
                skew === 0, `worst state.time skew ${skew.toExponential(2)}s across ${ALL.length} poses`);
    } else {
      ctx.log(`unpinned mode: worst state.time skew between the two captures ${skew.toFixed(3)}s`);
    }

    // --- B: the baseline, on its own port ------------------------------
    baselineServer = await serve(dir);
    await goto(ctx, baselineServer.url, `baseline ${ref}`);
    const version = await ctx.eval('return window.__probe && window.__probe.version;');
    if (version !== 1) {
      ctx.check(`ab: baseline ${ref} publishes the same test API`, false,
                `__probe.version=${version} — the ref predates the harness, pick a newer one`);
      return;
    }
    // The fallback keeps a player's game alive, and here it would only read as a changed frame.
    // A ref from before item 102 has no models and publishes no list: nothing to hold it to.
    const bare = await ctx.eval(`const a = window.__probe.assets;
      if (!a) return [];
      const looks = a.types ? Object.entries(a.types).map(([k, t]) => [k, t.look]) : [['chaser', a.chaser]];   // item 102 had one
      return looks.filter(l => l[1] !== 'glb').map(l => l[0]);`);
    ctx.check(`ab: baseline ${ref} wears its own models`, !bare.length, bare.length ? `fell back to primitives: ${bare.join(' ')}` : '');
    // The source-read above decided the mode; the loaded page confirms it. If these ever
    // disagree the A-vs-A floor was measured in a different mode from the comparison, which
    // is exactly the kind of quiet mismatch this scenario exists to make loud.
    const canPin = await ctx.eval(`const p = window.__probe;
      return typeof p.fn.resetEnv === 'function' && ('fixedDt' in p);`);
    ctx.check(`ab: baseline ${ref} runs in the mode its source advertised`, canPin === pinned,
              `source says ${pinned ? 'pinnable' : 'unpinnable'}, the loaded page says ${canPin ? 'pinnable' : 'unpinnable'}`);
    // Not --save-poses: the poses are reviewed on the build under test, and one set of
    // files with unambiguous names beats two sets that overwrite each other.
    const b = await capture(ctx, { pin: pinned, hideGun, guns, url: baselineServer.url, label: `baseline ${ref}` });

    // --- the diff ------------------------------------------------------
    const scores = [];
    let failed = 0;
    for (const pz of ALL) {
      const r = compare(a1[pz.name], b[pz.name]);
      // The tile half only when the baseline could pin its own arena clock — see the
      // threshold comment above. Against an older ref the mean is all there is.
      const lim = limits(pz);
      const tileOk = !pinned || r.worstDelta <= lim.tile;
      const ok = r.mad <= lim.mad && tileOk;
      scores.push({ pose: pz.name, ...r, ok });
      if (!ok) failed++;
      ctx.check(`ab: ${pz.name} matches ${ref}`, ok,
                `${r.mad.toFixed(3)} MAD (threshold ${lim.mad}), worst tile ${r.worstDelta.toFixed(1)}` +
                `${pinned ? ` (threshold ${lim.tile})` : ' (not asserted: unpinned baseline)'} at ${r.worstAt}`);
    }

    if (failed) {
      // Written only here: on a pass they are identical frames. Both builds go through the one
      // function, posed again and held as they were scored — the baseline used to be shot as it
      // stood, which was the last pose captured whatever had failed (item 106).
      const bad = scores.filter(x => !x.ok).map(x => ALL.find(p => p.name === x.pose));
      const opts = { pin: pinned, hideGun };
      await photograph(ctx, bad, { ...opts, url: baselineServer.url, label: `baseline ${ref}`, suffix: 'baseline' });
      await photograph(ctx, bad, { ...opts, url: ctx.url, label: 'the working tree', suffix: 'current' });
      ctx.log(`.playtest/ab-*.png written for ${failed} pose(s) — "-baseline" is ${ref}, "-current" is the working tree`);
    }

    ctx.ab = { ref, threshold: THRESHOLD, floor, baselinePinned: pinned, scores };
  } finally {
    if (baselineServer) await baselineServer.close();
    rmSync(dir, { recursive: true, force: true });
    // Back to the build under test before the loop moves on. `resetPage()` clears
    // localStorage on whatever origin the page is currently showing, so leaving it parked
    // on the baseline port would let this scenario's `neonstrike.*` keys survive into the
    // next one on the origin that matters.
    try {
      await goto(ctx, ctx.url, 'the working tree');
      const back = await ctx.eval('return location.origin + "/";');
      ctx.check('ab: left the page back on the build under test', back === ctx.url, back);
    } catch (e) {
      ctx.check('ab: left the page back on the build under test', false, e.message);
    }
  }
}
