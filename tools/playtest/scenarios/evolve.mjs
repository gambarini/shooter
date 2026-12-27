// Weapon evolutions (item 42): a boss kill offers two the player does not own, ahead of the
// normal cards; a pick changes that weapon at once; the third boss offers the last one, a
// fourth offers none; and a restart takes all of them away. Then each weapon is fired on the
// frozen stage, because "the card said so" is not the same as the gun doing it.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGE } from '../stage.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.playtest');
const show = s => JSON.stringify(s);
const CARDS = `const p = window.__probe, u = document.getElementById('upgrade');
  return { open: !u.classList.contains('hidden'), choosing: p.state.choosing, evolve: u.classList.contains('evolve'),
           title: document.getElementById('uptitle').textContent,
           names: [...u.querySelectorAll('.upname')].map(e => e.textContent), rarity: [...u.querySelectorAll('.upcard')].map(e => e.className.replace('upcard ', '')) };`;

export default async function evolve(ctx) {
  mkdirSync(OUT, { recursive: true });
  const photo = async name => writeFileSync(join(OUT, `evolve-${name}.png`),
    Buffer.from((await ctx.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const cards = () => ctx.eval(CARDS);
  // Kill the boss of wave `n` and let the wave clear on its own.
  const boss = async n => {
    await ctx.eval(`const p = window.__probe; p.driven = true; p.turbo = 4; p.player.maxHp = p.player.hp = 1e7; p.state.betweenWaves = 0;
      for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9);
      p.fn.startWave(${n}); p.state.toSpawn = 0;
      p.fn.damageEnemy(p.enemies.find(e => e.type === 'boss'), 1e9);
      for (const e of p.enemies.slice()) p.fn.damageEnemy(e, 1e9); return true;`);
    await ctx.waitFor('window.__probe.state.choosing', { timeout: 10_000, poll: 50, label: 'the choice screen after a boss' });
    return cards();
  };
  const pick = i => ctx.eval(`window.__probe.setKey('Digit${i + 1}', true); window.__probe.setKey('Digit${i + 1}', false); return true;`);

  // ------------------------------------------------------------------ the offers
  await ctx.eval(`const p = window.__probe; p.driven = true; p.fn.startGame(); return true;`);
  const owned = [];
  for (const [n, want] of [[5, 2], [10, 2], [15, 1]]) {
    let c = await boss(n);
    ctx.check(`evolve: the wave ${n} boss offers ${want} gold card(s), none of them owned`,
              c.open && c.evolve && c.names.length === want && c.rarity.every(r => r === 'evolution') && !c.names.some(x => owned.includes(x)), show(c));
    if (n === 5) {
      const t = await ctx.eval(`return new Promise(done => { const t0 = window.__probe.state.time; setTimeout(() => done(window.__probe.state.time - t0), 300); });`, { awaitPromise: true });
      ctx.check('evolve: the screen pauses the run', t === 0, `${t}s passed`);
      await photo('cards');
    }
    owned.push(c.names[0]);
    await pick(0);
    c = await cards();
    ctx.check(`evolve: the normal cards follow the wave ${n} pick`, c.open && !c.evolve && c.names.length === 3 && !c.rarity.includes('evolution'), show(c));
    await pick(0);
    ctx.check(`evolve: and the run resumes after wave ${n}`, !(await cards()).choosing);
  }
  let c = await boss(20);
  ctx.check('evolve: with all three owned there is no evolution screen', c.open && !c.evolve && c.names.length === 3, show(c));
  const ALL = `const m = window.__probe.mods; return [m.phaseBeam, m.dragonBreath, m.cluster, window.__probe.state.evoDue].join();`;
  ctx.check('evolve: three picks own all three', await ctx.eval(ALL) === 'true,true,true,false', await ctx.eval(ALL));
  await ctx.eval(`window.__probe.fn.gameOver(); document.getElementById('againBtn').click(); return true;`);
  ctx.check('evolve: a restart clears them, and the weapon name', await ctx.eval(ALL) === 'false,false,false,false'
            && await ctx.eval(`return document.getElementById('weaponname').textContent;`) === 'BLASTER', await ctx.eval(ALL));

  // ------------------------------------------------------------------ the weapons
  await ctx.reload();
  await ctx.eval(STAGE(14), { awaitPromise: true });
  const fire = (evo, weapon, secs, wait = 0, dist = 14) => ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    for (const k of ['phaseBeam', 'dragonBreath', 'cluster']) p.mods[k] = k === '${evo}';
    p.fn.selectWeapon(${weapon ? 0 : 1}); p.fn.selectWeapon(${weapon}); const g = p.weapons[${weapon}]; g.mag = g.magSize; p.state.time += 5; p.state.shake = 0;
    S.clear(); p.player.pos.x = 0; p.player.pos.z = 46; p.player.yaw = p.player.pitch = 0;
    const e = await S.spawn('shooter'), hold = () => { S.put(e, 0, 46 - ${dist}); e.mesh.position.y = p.player.pos.y; e.fireCD = 1e9; };
    // A ray tests the matrices of the last frame drawn: let one pass before firing at a moved enemy.
    hold(); e.hp = 1e6; await S.frames(2); let peak = 0, bombs = 0, seen = false;
    const run = async (t, on) => { p.setFire(on); for (let i = 0; i < Math.round(t / 0.02); i++) { p.fixedDt = 0.02; await S.frames(1); p.fixedDt = 0; hold();
      bombs = Math.max(bombs, p.live.bomblets.length); seen = seen || p.state.beam; } p.fixedDt = 0; };
    await run(${secs}, true); p.setFire(false); await S.frames(2);
    const direct = 1e6 - e.hp, stacks = e.burnN || 0; await run(${wait}, false);
    return { direct: Math.round(direct), later: Math.round(1e6 - e.hp - direct), spent: g.magSize - g.mag, stacks, burning: e.burnT > 0, bombs, seen, beam: p.state.beam, left: p.live.bomblets.length };
  })();`, { awaitPromise: true });
  const blaster = await fire('', 0, 1), beam = await fire('phaseBeam', 0, 1);
  ctx.check('evolve: PHASE BEAM is a held beam that out-damages the blaster and stops with the trigger',
            beam.seen && !beam.beam && !blaster.seen && beam.direct > blaster.direct, `beam ${show(beam)} blaster ${show(blaster)}`);
  const one = await fire('dragonBreath', 1, 0.1, 4, 6), two = await fire('dragonBreath', 1, 0.9, 4, 6), plain = await fire('', 1, 0.1, 4, 6);
  ctx.check('evolve: DRAGON\'S BREATH burns for 60 over 3 s, then goes out', one.stacks === 1 && one.later === 60 && !one.burning, show(one));
  ctx.check('evolve: a second shot doubles the burn', two.stacks === 2 && two.later >= 110 && two.later <= 120, show(two));
  ctx.check('evolve: a plain shotgun sets nothing on fire', plain.later === 0, show(plain));
  const rocket = await fire('', 2, 0.1, 1.4), cluster = await fire('cluster', 2, 0.1, 1.4);
  ctx.check('evolve: CLUSTER PAYLOAD throws four bomblets that all go off', cluster.bombs === 4 && cluster.left === 0 && rocket.bombs === 0, show(cluster));

  // A burn that kills is the shotgun's kill, and a kill inside it must not upset the list.
  const burnKill = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage; p.mods.dragonBreath = true; p.mods.cluster = false;
    p.fn.selectWeapon(1); p.weapons[1].mag = 8; p.state.time += 5; S.clear(); p.player.yaw = p.player.pitch = 0;
    const e = await S.spawn('shooter'); S.put(e, 0, 40); e.mesh.position.y = p.player.pos.y; e.hp = 1e6; await S.frames(2);
    p.setFire(true); p.fixedDt = 0.01; await S.frames(1); p.fixedDt = 0; p.setFire(false); await S.frames(1);
    const before = p.state.stats.wkills.SHOTGUN || 0; e.hp = 5; p.fixedDt = 0.05; await S.frames(12); p.fixedDt = 0;
    return { dead: !p.enemies.includes(e), credit: (p.state.stats.wkills.SHOTGUN || 0) - before }; })();`, { awaitPromise: true });
  ctx.check('evolve: a burn can kill, and the shotgun gets the credit', burnKill.dead && burnKill.credit === 1, show(burnKill));

  // For the human half.
  const snap = async (name, evo, weapon, frames) => {
    await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage; for (const k of ['phaseBeam', 'dragonBreath', 'cluster']) p.mods[k] = k === '${evo}';
      p.fn.selectWeapon(${weapon ? 0 : 1}); p.fn.selectWeapon(${weapon}); p.weapons[${weapon}].mag = 4; p.state.time += 5; p.state.shake = 0; S.clear(); S.hideFx();
      p.player.pos.x = 0; p.player.pos.z = 46; p.player.yaw = p.player.pitch = 0;
      const e = await S.spawn('bulwark'); S.put(e, 0, 28, Math.PI); e.hp = 1e6; e.bwT = 1e9;
      p.setFire(true); p.fixedDt = 0.02; await S.frames(2); if (${weapon} === 2) p.setFire(false); await S.frames(${frames}); p.fixedDt = 0; await S.frames(2); return true; })();`, { awaitPromise: true });
    await photo(name);
    await ctx.eval('window.__probe.setFire(false); return true;');
  };
  await snap('beam', 'phaseBeam', 0, 8);
  await snap('dragon', 'dragonBreath', 1, 2);
  await snap('cluster', 'cluster', 2, 26);

  // Taken away mid-beam, the beam goes with it.
  const cut = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage; p.mods.phaseBeam = true; p.fn.selectWeapon(0); p.weapons[0].mag = 30;
    p.setFire(true); p.fixedDt = 0.02; await S.frames(4); p.fixedDt = 0; const on = p.state.beam; p.fn.togglePause(); const paused = p.state.beam; p.fn.togglePause();
    await S.frames(2); const again = p.state.beam; p.fn.gameOver(); const dead = p.state.beam; p.setFire(false); return { on, paused, again, dead }; })();`, { awaitPromise: true });
  ctx.check('evolve: pausing and dying both cut a live beam', cut.on && !cut.paused && cut.again && !cut.dead, show(cut));
}
