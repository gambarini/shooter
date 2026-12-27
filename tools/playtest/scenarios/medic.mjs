// The MEDIC (items 44, 118). It brings back what dies near it, so the numbers are read off the
// frozen stage: who is raised, when, at what strength, that it happens once, and that killing
// the medic ends it. Then the complaint that got it redesigned: left alone, it must not make
// anyone chase it. Last, that no beam and no half-raised body outlives the fight.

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

  // ------------------------------------------------------------------ the revive
  await ctx.reload();
  await ctx.eval(STAGE(12), { awaitPromise: true });
  const KIT = `const p = window.__probe, S = window.__stage, kill = e => { p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold(); };
    const run = async s => { p.fixedDt = 0.05; await S.frames(Math.round(s / 0.05)); p.fixedDt = 0; };
    const others = m => p.enemies.filter(e => e !== m && e.mesh.position.z < 60);`;
  const r = await ctx.eval(`return (async () => { ${KIT}
    S.clear(); p.player.pos.x = 0; p.player.pos.z = 60;
    const m = await S.spawn('medic'), b = await S.spawn('bulwark'), far = await S.spawn('chaser'); m.speed = 0;
    S.put(m, 0, 20); S.put(b, 4, 24); S.put(far, 50, -40); b.shieldUp = false; b.bwState = 'stagger';
    const full = b.maxHp, worth = b.scoreVal, was = [m.mesh.position.x, m.mesh.position.z];
    kill(far); await S.frames(1); const outOfReach = !m.revive;
    kill(b); await S.frames(1); const started = !!m.revive, beams = p.tethers;
    m.speed = 9; await run(1.5); const body = m.revive && m.revive.vis.root.position, half = { up: body && body.y, seen: !!body && m.revive.vis.root.visible && m.revive.vis.root.parent === p.scene, there: !p.enemies.includes(b) && others(m).length === 0, still: m.mesh.position.x === was[0] && m.mesh.position.z === was[1] };
    await run(1.4); const early = others(m).length; await run(0.3); const back = others(m)[0];
    const it = back && { type: back.type, hp: back.hp / full, max: back.hp === back.maxHp, worth: back.scoreVal / worth, shield: back.shieldUp, x: Math.abs(back.mesh.position.x - 4) < 2, z: Math.abs(back.mesh.position.z - 24) < 3, beam: p.tethers };
    m.speed = 0; if (back) kill(back); await S.frames(1); const again = !!m.revive;
    // Killing the medic drops the body; the bosses, medics and minis are never raised.
    const c = await S.spawn('chaser'); S.put(c, 4, 24); kill(c); await run(1); const midway = !!m.revive; kill(m); await S.frames(1);
    const dropped = { beams: p.tethers, left: others(null).length }; await run(3); dropped.later = others(null).length;
    const m2 = await S.spawn('medic'), mini = await S.spawn('mini'); m2.speed = 0; S.put(m2, 0, 20); m2.revive = null; S.put(mini, 3, 20); kill(mini); await S.frames(1); const noMini = !m2.revive;
    // Two medics, one body: one of them takes it. A third never spawns.
    const m3 = await S.spawn('medic'); S.put(m3, 1, 20); m3.speed = 0; const d = await S.spawn('chaser'); S.put(d, 2, 20); kill(d); const takers = [m2, m3].filter(x => x.revive).length;
    const third = await S.spawn('medic').then(e => e.type, () => 'refused');
    return { outOfReach, started, beams, half, early, it, again, midway, dropped, noMini, takers, third };
  })();`, { awaitPromise: true });
  ctx.check('medic: a kill in reach starts one revive, a kill out of reach does not', r.outOfReach && r.started && r.beams === 1, show(r));
  ctx.check('medic: the body rises for 3 s while the medic stands still, and is no enemy yet', r.half.up > -2.5 && r.half.up < 1 && r.half.seen && r.half.there && r.half.still && r.early === 0, show([r.half, r.early]));
  ctx.check('medic: it comes back where it fell, itself again, at half health and half score', r.it && r.it.type === 'bulwark' && r.it.hp === 0.5 && r.it.max && r.it.worth === 0.5 && r.it.shield && r.it.x && r.it.z && r.it.beam === 0, show(r.it));
  ctx.check('medic: nobody comes back twice, and minis never do', !r.again && r.noMini, show([r.again, r.noMini]));
  ctx.check('medic: killing it ends the revive for good', r.midway && r.dropped.beams === 0 && r.dropped.left === 0 && r.dropped.later === 0, show(r.dropped));
  ctx.check('medic: two never raise the same body, and a third never spawns', r.takers === 1 && r.third === 'refused', show([r.takers, r.third]));

  // ------------------------------------------------------------------ the last one standing
  await ctx.reload();
  await ctx.eval(STAGE(12), { awaitPromise: true });
  const lone = await ctx.eval(`return (async () => { ${KIT}
    for (const e of p.enemies.slice()) kill(e); for (const e of p.enemies.slice()) kill(e);
    p.player.pos.x = 0; p.player.pos.z = 50; const m = await S.spawn('medic'); S.put(m, 0, 10);
    p.state.toSpawn = 1; await run(2); const waits = p.enemies.includes(m);           // more are coming: it stays
    const score = p.state.score, kills = p.state.stats.kills; p.state.toSpawn = 0; await run(0.5); const holds = p.enemies.includes(m);
    p.fixedDt = 0.05; for (let i = 0; i < 20 && !p.state.choosing; i++) await S.frames(1); p.fixedDt = 0;
    return { waits, holds, gone: !p.enemies.length, cleared: p.state.choosing, free: p.state.score === score && p.state.stats.kills === kills }; })();`, { awaitPromise: true });
  ctx.check('medic: left alone it gives out within a second, the wave ends, and it scores nothing', Object.values(lone).every(Boolean), show(lone));
  await ctx.reload();
  await ctx.eval(STAGE(12), { awaitPromise: true });

  // ------------------------------------------------------------------ flight
  const f = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    const m = await S.spawn('medic'); S.put(m, 0, 10); const far = await S.spawn('chaser'); far.speed = 0; S.put(far, -60, -60); p.player.pos.x = 0; p.player.pos.z = 16;
    const d = () => Math.hypot(m.mesh.position.x - p.player.pos.x, m.mesh.position.z - p.player.pos.z), start = d();
    p.fixedDt = 0.05; await S.frames(60); const open = d();
    S.put(m, 62, 62); p.player.pos.x = 56; p.player.pos.z = 56; const corner = d(); await S.frames(80); p.fixedDt = 0; const out = d();
    return { start, open, corner, out, inside: Math.abs(m.mesh.position.x) < 70 && Math.abs(m.mesh.position.z) < 70, y: m.mesh.position.y }; })();`, { awaitPromise: true });
  ctx.check('medic: it backs off from a player who walks up to it', f.start < 7 && f.open > 12 && f.y > 4 && f.y < 5, show(f));
  ctx.check('medic: and gets out of a corner', f.corner < 9 && f.out > 11 && f.inside, show(f));

  // ------------------------------------------------------------------ nothing left behind
  const end = {};
  for (const how of ['restart', 'death', 'wave clear']) {
    await ctx.reload();
    await ctx.eval(STAGE(12), { awaitPromise: true });
    end[how] = await ctx.eval(`return (async () => { ${KIT}
      const m = await S.spawn('medic'), b = await S.spawn('chaser'); p.player.pos.z = 46; S.put(m, 0, 20); S.put(b, 4, 20); kill(b); await run(0.5);
      const on = p.tethers;
      if ('${how}' === 'wave clear') { p.state.toSpawn = 0; for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); await S.frames(2); }
      else { p.fn.gameOver(); if ('${how}' === 'restart') document.getElementById('againBtn').click(); else p.fn.returnToTitle(); }
      return [on, p.tethers, p.state.choosing, p.live.chaserVis.filter(v => !p.live.dying.includes(v)).length]; })();`, { awaitPromise: true });
  }
  ctx.check('medic: no beam and no half-raised body outlives a restart, a death or the wave', Object.values(end).every(([on, off, , bodies]) => on === 1 && off === 0 && bodies === 0) && end['wave clear'][2], show(end));
}
