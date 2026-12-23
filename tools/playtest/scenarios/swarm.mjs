// Frame-time sample on the wave that is mostly ONE enemy type (item 102): wave 14 with the
// SWARM mutator forced (a mutator only lands on a multiple of 7, so 14 is the first past
// 13), so nearly everything on screen is a chaser. `perf` samples a mixed
// wave 6, where a change to how a single type renders is diluted by every other type; this
// is the number a per-type visual change (a glTF model, an animation mixer per enemy) has
// to be judged on, and the number 102's Done-when asks for at wave 13+.
//
// Deliberately NOT in the default list and NOT a baseline writer. It reports; the judgment
// is a stated margin against the same scenario run on the previous build, recorded in the
// Session Log. On a vsync-capped machine both builds read 59.9, which says nothing — run it
// with `--uncapped` (chrome.mjs drops the frame-rate limit and vsync) so the median is the
// frame's real cost rather than the display's refresh rate:
//
//   make playtest ARGS="--scenario swarm --uncapped"

import { FPS_START, FPS_STOP } from '../probes.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SAMPLE_MS = 8000;
const WAVE = 14;
const CROWD = 20;

export default async function swarm(ctx) {
  const { cfg } = ctx;
  // Forced through `nextMutator` and `startWave`, never by playing until the seed rolls
  // one — the arena scenario's rule. The target-dummy hp pool keeps a crowd of chasers
  // from ending the sample with a death.
  await ctx.eval(`const p = window.__probe;
    p.fn.startGame();
    p.player.maxHp = 1e9; p.player.hp = 1e9;
    p.state.nextMutator = p.MUTATORS.find(m => m.name === 'SWARM');
    p.fn.startWave(${WAVE});
    p.turbo = 1; window.__bot.start(); window.__bot.cfg.forceWeapon = 1;
    return true;`);
  await ctx.waitFor(`window.__probe.state.mutator && window.__probe.state.mutator.name === 'SWARM'`,
                    { label: 'the SWARM mutator', timeout: 30_000 });
  await ctx.waitFor(`window.__probe.live.enemies.filter(e => e.type === 'chaser').length >= ${CROWD}`,
                    { label: `${CROWD} chasers on screen`, timeout: 90_000, poll: 200 });
  await sleep(700);

  await ctx.eval(FPS_START);
  await sleep(SAMPLE_MS);
  const r = await ctx.eval(FPS_STOP);
  const n = await ctx.eval(`const e = window.__probe.live.enemies;
    return { all: e.length, chasers: e.filter(x => x.type === 'chaser' && !x.mini).length,
             wave: window.__probe.state.wave };`);
  await ctx.eval('window.__bot.cfg.forceWeapon = null; return true;');

  if (!r) { ctx.check('swarm: FPS sample collected', false, 'fewer than 10 frames sampled'); return; }
  ctx.swarm = { ...r, ...n, uncapped: cfg.uncapped, headless: cfg.headless };
  ctx.check('swarm: FPS sample collected on a chaser-heavy wave', true,
    `median ${r.fpsMedian} · mean ${r.fpsMean} · 1% low ${r.fpsP1} fps · wave ${n.wave}, ` +
    `${n.chasers} chasers of ${n.all} enemies${cfg.uncapped ? ' · uncapped' : ' · vsync-capped (run --uncapped to compare builds)'}`);
  ctx.log(`worst frame ${r.worstFrameMs}ms · draw calls median ${r.drawCallsMedian}, max ${r.drawCallsMax} · ` +
          `triangles median ${r.trianglesMedian}`);
}
