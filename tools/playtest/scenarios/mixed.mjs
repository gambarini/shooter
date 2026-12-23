// Frame-time sample on a FIXED crowd of every grunt type at once (item 103). `swarm` answers
// "what does one type cost"; this answers "what does a late mixed wave cost", which it can
// only compare between two builds if both draw the same scene. A played wave is not that:
// three.js draws UUIDs from the seeded Math.random, so a build that makes one object more
// plays a different game under the same --seed (item 105). So the crowd is staged by kind
// and count, and the sim is frozen — update(dt = 0) still runs in full every frame, posing
// every enemy, and nothing dies, spawns or walks out of frame during the sample.
//
// A report, like `swarm`: opt-in, no threshold. Alternate it between the two builds:
//
//   make playtest ARGS="--scenario mixed --uncapped"
//   make playtest ARGS="--scenario mixed --uncapped --url http://localhost:<old build>/"

import { FPS_START, FPS_STOP } from '../probes.mjs';
import { STAGE } from '../stage.mjs';

const SAMPLE_MS = 8000;
// 26 on screen: a crowded moment of wave 13+, in about the ratio spawnEnemy rolls there.
const CROWD = { chaser: 5, shooter: 6, exploder: 4, wasp: 3, bulwark: 2, splitter: 2, mini: 4 };

export default async function mixed(ctx) {
  await ctx.eval(STAGE(14), { awaitPromise: true });
  const n = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    const crowd = ${JSON.stringify(CROWD)}, picked = [];
    for (const kind in crowd) for (let i = 0; i < crowd[kind]; i++) picked.push(await S.spawn(kind));
    p.player.pos.x = 0; p.player.pos.z = 46; p.player.vel.set(0, 0, 0);
    p.lookAt(0, 2.5, 20);
    // A 7-wide block, 11 to 27 m out: all of it in frame, none of it overlapping.
    picked.forEach((e, i) => S.put(e, (i % 7 - 3) * 3.4, 35 - Math.floor(i / 7) * 5.2));
    S.hideFx();
    await S.frames(5);
    return { shown: p.enemies.filter(e => e.mesh.visible).length };
  })();`, { awaitPromise: true });
  await new Promise(r => setTimeout(r, 700));
  await ctx.eval(FPS_START);
  await new Promise(r => setTimeout(r, SAMPLE_MS));
  const r = await ctx.eval(FPS_STOP);
  const want = Object.values(CROWD).reduce((a, b) => a + b);
  ctx.check('mixed: the staged crowd is on screen', n.shown === want, `${n.shown} of ${want}`);
  if (!r) { ctx.check('mixed: FPS sample collected', false, 'fewer than 10 frames sampled'); return; }
  ctx.mixed = { ...r, ...n, uncapped: ctx.cfg.uncapped };
  ctx.check('mixed: FPS sample collected', true, `median ${r.fpsMedian} · mean ${r.fpsMean} · 1% low ${r.fpsP1} fps` +
    `${ctx.cfg.uncapped ? ' · uncapped' : ' · vsync-capped (run --uncapped to compare builds)'}`);
  ctx.log(`draw calls median ${r.drawCallsMedian} · triangles median ${r.trianglesMedian}`);
}
