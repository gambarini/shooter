// The MEDIC (item 44). Its whole point is a relationship between two enemies, and a heal that
// quietly outlives the healer looks like a tough bulwark, so the numbers are read off the
// frozen stage: who it picks, what the patient gains and shrugs off, and that all of it stops
// on the shot that kills the medic. Then it is chased, and the beam is followed through every
// way a fight can end.

import { STAGE } from '../stage.mjs';

const show = s => JSON.stringify(s);

export default async function medic(ctx) {
  // ------------------------------------------------------------------ when it comes
  const q = await ctx.eval(`const p = window.__probe; p.driven = true; p.fixedDt = 0; p.fn.startGame(); const out = {};
    for (const n of [7, 8, 13, 14]) { p.state.mutator = null; p.state.nextMutator = p.MUTATORS.find(m => m.name === 'BERSERK'); p.fn.startWave(n); out[n] = p.state.medicAt.length; }
    for (const m of ['SWARM', 'BULLET HELL']) { p.state.nextMutator = p.MUTATORS.find(x => x.name === m); p.fn.startWave(14); out[m] = p.state.medicAt.length; }
    p.fixedDt = null; p.fn.gameOver(); return out;`);
  ctx.check('medic: from wave 8, a second from 14, and never in a single-type mutator wave',
            show(q) === show({ 7: 0, 8: 1, 13: 1, 14: 2, SWARM: 0, 'BULLET HELL': 0 }), show(q));

  // ------------------------------------------------------------------ the tether
  await ctx.reload();
  await ctx.eval(STAGE(12), { awaitPromise: true });
  const r = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    S.clear(); p.player.pos.x = 0; p.player.pos.z = 60; const step = async n => { for (let i = 0; i < n; i++) { p.fixedDt = 0.05; await S.frames(1); p.fixedDt = 0; } await S.frames(1); };
    const m = await S.spawn('medic'), weak = await S.spawn('chaser'), big = await S.spawn('bulwark'), far = await S.spawn('splitter');
    far.maxHp = far.hp = 9999;
    const place = () => { S.put(m, 0, 20); S.put(weak, 3, 20); S.put(big, -4, 20); S.put(far, 40, -40); big.bwT = 1e9; };
    place(); m.thinkT = 0; await S.frames(2);
    const patient = m.patient === big ? 'bulwark' : m.patient && m.patient.type, beams = p.tethers;
    const hit = e => { const h = e.hp; p.fn.damageEnemy(e, 10, null, false); return Math.round((h - e.hp) * 100) / 100; };
    const warded = hit(big), bare = hit(weak);
    big.hp = big.maxHp / 2; const kills = p.state.stats.kills, score = p.state.score, h0 = big.hp;
    await step(20); const healed = (big.hp - h0) / big.maxHp;
    big.hp = big.maxHp - 0.01; await step(4); const over = big.hp <= big.maxHp;
    const quiet = p.state.stats.kills === kills && p.state.score === score;
    p.fn.damageEnemy(m, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    const after = hit(big); big.hp = big.maxHp / 2; const h1 = big.hp; await step(6); const stopped = big.hp === h1, gone = p.tethers;
    // Its patient dies: it finds the next.
    const m2 = await S.spawn('medic'); S.put(m2, 0, 20); S.put(weak, 3, 20); S.put(big, -4, 20); m2.thinkT = 0; await S.frames(2);
    const first = m2.patient === big; p.fn.damageEnemy(big, 1e9, null, false, null, 0, 'HARNESS'); S.hold(); await S.frames(2);
    const next = m2.patient === weak, elite = m.elite;
    // Two medics never double up.
    const m3 = await S.spawn('medic'); S.put(m3, 1, 20); m3.thinkT = 0; await S.frames(2);
    const third = await S.spawn('medic').then(e => e.type, e => 'refused');
    return { patient, beams, warded, bare, healed: Math.round(healed * 1000) / 1000, over, quiet, after, stopped, gone, first, next, doubled: m3.patient === weak, elite, third };
  })();`, { awaitPromise: true });
  ctx.check('medic: it tethers the strongest enemy in range, not the strongest there is', r.patient === 'bulwark' && r.beams === 1, show(r));
  ctx.check('medic: the patient takes 30% less, its neighbour does not', r.warded === 7 && r.bare === 10, `${r.warded} and ${r.bare} of 10`);
  ctx.check('medic: it heals 4% of max hp a second, never past full, and scores nothing', Math.abs(r.healed - 0.04) < 0.003 && r.over && r.quiet, show(r));
  ctx.check('medic: killing it ends the ward, the heal and the beam at once', r.after === 10 && r.stopped && r.gone === 0, show(r));
  ctx.check('medic: when the patient dies it takes the next one', r.first && r.next, show(r));
  ctx.check('medic: two never share a patient, and a third never spawns', !r.doubled && r.third === 'refused', show(r));

  // ------------------------------------------------------------------ flight
  const f = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    const m = await S.spawn('medic'); S.put(m, 0, 10); p.player.pos.x = 0; p.player.pos.z = 16;
    const d = () => Math.hypot(m.mesh.position.x - p.player.pos.x, m.mesh.position.z - p.player.pos.z), start = d();
    p.fixedDt = 0.05; await S.frames(60); const open = d();
    S.put(m, 62, 62); p.player.pos.x = 56; p.player.pos.z = 56; const corner = d(); await S.frames(80); p.fixedDt = 0; const out = d();
    return { start, open, corner, out, inside: Math.abs(m.mesh.position.x) < 70 && Math.abs(m.mesh.position.z) < 70, y: m.mesh.position.y }; })();`, { awaitPromise: true });
  ctx.check('medic: it backs off from a player who walks up to it', f.start < 7 && f.open > 12 && f.y > 4 && f.y < 5, show(f));
  ctx.check('medic: and gets out of a corner', f.corner < 9 && f.out > 11 && f.inside, show(f));

  // ------------------------------------------------------------------ no beam left behind
  const end = {};
  for (const how of ['restart', 'death', 'wave clear']) {
    await ctx.reload();
    await ctx.eval(STAGE(12), { awaitPromise: true });
    end[how] = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
      const m = await S.spawn('medic'), b = await S.spawn('chaser'); p.player.pos.z = 46; S.put(m, 0, 20); S.put(b, 4, 20); m.thinkT = 0; await S.frames(2);
      const on = p.tethers;
      if ('${how}' === 'wave clear') { p.state.toSpawn = 0; for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); await S.frames(2); }
      else { p.fn.gameOver(); if ('${how}' === 'restart') document.getElementById('againBtn').click(); else p.fn.returnToTitle(); }
      return [on, p.tethers, p.state.choosing]; })();`, { awaitPromise: true });
  }
  ctx.check('medic: no beam outlives a restart, a death or the wave', Object.values(end).every(([on, off]) => on === 1 && off === 0) && end['wave clear'][2], show(end));
}
