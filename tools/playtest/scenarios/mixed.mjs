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

  // Item 107: the same crowd, all killed on one frame and held at the top of the death clip,
  // which is the most a NOVA can leave on screen. A corpse must not draw more than the enemy
  // did. Each crowd's own cost is the frame with it minus the frame without it, because the
  // kills also leave floor scorches that nothing here can hide.
  if (ctx.cfg.url) return;   // an older build has no grunt corpses to count
  const calls = async () => {
    await new Promise(r => setTimeout(r, 700));   // past the stall of a mass kill, or the sample is too short
    await ctx.eval(FPS_START);
    await new Promise(r => setTimeout(r, 1000));
    const s = await ctx.eval(FPS_STOP);
    return s ? s.drawCallsMedian : NaN;
  };
  const show = (what, on) => ctx.eval(`return (async () => {
    window.__crowd.${what}.forEach(o => { o.visible = ${on}; }); await window.__stage.frames(3); return true; })();`, { awaitPromise: true });
  await ctx.eval(`window.__crowd = { alive: window.__probe.enemies.filter(e => e.mesh.visible).map(e => e.mesh) }; return true;`);
  await show('alive', false);
  const alive = r.drawCallsMedian - await calls();
  await show('alive', true);
  const corpses = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    const crowd = p.enemies.filter(e => e.mesh.visible);
    for (const e of crowd) if (e.hp > 0) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS');
    S.hold(); p.state.shake = 0; S.clear(); S.hideFx();
    window.__crowd.dead = p.live.dying.filter(v => crowd.some(e => e.vis === v)).map(v => v.root);
    return window.__crowd.dead.length;
  })();`, { awaitPromise: true });
  await show('dead', true);
  const withDead = await calls();
  await show('dead', false);
  const dead = withDead - await calls();
  ctx.mixed.corpses = { corpses, alive, dead };
  ctx.check('mixed: a crowd of corpses draws no more than it did alive', corpses === want && dead > 0 && dead <= alive,
            `${corpses} corpses: ${dead} draw calls of their own, ${alive} alive`);
}
