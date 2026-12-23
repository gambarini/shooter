// An exploder's own detonation removes enemies: itself, whatever the blast kills, and it adds
// a dead splitter's minis (item 109). When that happened inside the enemy loop, the next index
// could be past the end of the list and update() threw, dropping the rest of the frame, but
// only when the exploder sat near the end of the list and the blast killed someone. So the
// blast is staged here, with a weak exploder among the neighbours to cascade, with the exploder at each end of the list and in the middle, plus
// two fuses lapsing on one frame, instead of waiting for a run to roll it.
//
// Exactly one frame runs per case. `bob` advances by 3 * dt each time an enemy is stepped, so
// it counts the steps: a survivor must have been stepped once, not skipped and not twice.

import { STAGE } from '../stage.mjs';

const DT = 0.01;
const CROWD = ['chaser', 'exploder', 'splitter', 'shooter'];
// The splitter's minis refill the list and hide the throw, so one case goes without.
const CASES = [['last, with no splitter,', 'list.push(x);', ['chaser', 'shooter', 'chaser', 'shooter']], ['last', 'list.push(x);'], ['first', 'list.unshift(x);'], ['midway', 'list.splice(4, 0, x);'],
               ['last, with a second lapsed fuse,', 'list.unshift(y); list.push(x);']];

export default async function blast(ctx) {
  await ctx.eval(STAGE(14), { awaitPromise: true });

  // Item 111: the sparks of a mass kill. A mesh each, they were 1150 draw calls and a stalled
  // frame. Count the frame with them and without them, everything else held still.
  const sparks = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage, info = p.renderer.info;
    const calls = async () => { info.autoReset = false; await S.frames(2); info.reset(); await S.frames(1); const n = info.render.calls; info.autoReset = true; return n; };
    p.player.pos.x = 0; p.player.pos.z = 46; p.lookAt(0, 2, 20);
    const crowd = []; for (let i = 0; i < 20; i++) crowd.push(await S.spawn('chaser'));
    crowd.forEach((e, i) => S.put(e, (i % 5 - 2) * 3, 30 - Math.floor(i / 5) * 4));
    for (const e of crowd) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS');
    S.hold();
    const n = p.live.particles.length, lit = await calls();
    for (const s of p.live.particles) s.life = 0;
    return { n, cost: lit - await calls(), left: p.live.particles.length };
  })();`, { awaitPromise: true });
  ctx.check('blast: the sparks of a 20-enemy kill cost one draw call', sparks.n >= 500 && sparks.cost === 1 && sparks.left === 0,
            `${sparks.n} sparks, ${sparks.cost} draw call(s)`);
  for (const [where, insert, crowd = CROWD] of CASES) {
    const r = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage, errs = [];
      const onErr = e => errs.push(e.message);
      window.addEventListener('error', onErr);
      for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS');
      for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS');   // a splitter's minis
      S.hold();
      p.player.pos.x = 0; p.player.pos.z = 46;
      const x = await S.spawn('exploder'), y = await S.spawn('exploder'), weak = [], sturdy = [];
      for (const k of ${JSON.stringify(crowd)}) weak.push(await S.spawn(k));
      for (let i = 0; i < 4; i++) sturdy.push(await S.spawn('chaser'));
      for (const e of weak) e.hp = 1;
      S.put(x, 0, 0); S.put(y, 1.5, 0);
      weak.forEach((e, i) => S.put(e, -1 + i, 1));
      sturdy.forEach((e, i) => S.put(e, -30 + i * 20, -40));
      const list = [weak[0], sturdy[0], weak[1], sturdy[1], sturdy[2], weak[2], weak[3], sturdy[3]], two = ${insert.includes('y')};
      ${insert}
      x.fuse = 1e-6; if (two) y.fuse = 1e-6;
      p.enemies.length = 0; p.enemies.push(...list);
      const kills = p.state.stats.kills, bobs = sturdy.map(e => e.bob);
      p.fixedDt = ${DT};
      await new Promise(done => requestAnimationFrame(() => { p.fixedDt = 0; done(); }));
      window.removeEventListener('error', onErr);
      return { errs, steps: sturdy.map((e, i) => Math.round((e.bob - bobs[i]) / ${3 * DT} * 1e3) / 1e3),
               gone: !p.enemies.includes(x) && !weak.some(e => p.enemies.includes(e)) && !(two && p.enemies.includes(y)),
               kills: p.state.stats.kills - kills, want: weak.length, minis: p.enemies.filter(e => e.mini).length };
    })();`, { awaitPromise: true });
    ctx.check(`blast: exploder ${where} in the list, the frame completes`, !r.errs.length, r.errs[0] || '');
    ctx.check(`blast: exploder ${where} in the list, every survivor is stepped exactly once`, r.steps.every(n => n === 1), `steps ${r.steps.join(' ')}`);
    ctx.check(`blast: exploder ${where} in the list, the blast kills its neighbours once each`,
              // The splitter frees 2 or 3 minis. A second blast kills them too, never anyone twice.
              r.gone && (insert.includes('y') ? r.kills + r.minis >= r.want + 2 && r.kills + r.minis <= r.want + 3
                                              : r.kills === r.want && r.minis >= (crowd === CROWD ? 2 : 0)), `${r.kills} kills, ${r.minis} minis released`);
  }
}
