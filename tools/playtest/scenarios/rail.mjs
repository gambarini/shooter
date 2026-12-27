// The RAILGUN and its persistent unlock (item 40): absent on a fresh profile, earned by
// reaching wave 10, handed over by the next run and kept across a reload, never twice.
// Then the gun itself, on the frozen stage: a full charge goes through a line of enemies, a
// partial one stops at the first for less, and everything that interrupts a charge drops it
// without spending a round. The charge is run by the game's own clock (`fixedDt`), through
// the real fire input, so the release is the one a player makes.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGE } from '../stage.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.playtest');
const KEY = 'neonstrike.railgun';
const LOOK = `const p = window.__probe, vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  const slot = document.querySelector('.wslot[data-w="3"]');
  return { names: p.weapons.map(w => w.name).join(' '), cur: p.weapons[p.currentWeapon].name, unlocked: p.railUnlocked,
           saved: localStorage.getItem('${KEY}'), slot: getComputedStyle(slot).display !== 'none', btn: vis('railBtn'),
           toast: document.getElementById('medaltoast').classList.contains('show') ? document.getElementById('mt-name').textContent : '',
           recap: document.getElementById('overUnlock').textContent };`;
const press4 = `p.setKey('Digit4', true); p.setKey('Digit4', false);`;
const show = s => JSON.stringify(s);

export default async function rail(ctx) {
  const look = () => ctx.eval(LOOK);
  const start = () => ctx.eval(`const p = window.__probe; p.driven = true; p.fn.startGame(); p.player.maxHp = p.player.hp = 1e7; ${press4} return true;`);

  // ------------------------------------------------------------------ locked
  await start();
  let s = await look();
  ctx.check('rail: a fresh profile has no fourth weapon, and key 4 does nothing',
            s.names === 'BLASTER SHOTGUN ROCKET' && s.cur === 'BLASTER' && !s.slot && !s.unlocked, show(s));
  await ctx.eval(`window.__probe.fn.startWave(9); window.__probe.fn.gameOver(); return true;`);
  s = await look();
  ctx.check('rail: dying at wave 9 leaves it locked and the recap teases it',
            !s.saved && s.recap === 'Reach wave 10 to unlock the RAILGUN', show(s));

  // ------------------------------------------------------------------ the unlock
  await start();
  await ctx.eval(`window.__probe.fn.startWave(10); return true;`);
  s = await look();
  ctx.check('rail: reaching wave 10 shows the banner and saves the unlock at once',
            /RAILGUN UNLOCKED/.test(s.toast) && s.saved === '1', show(s));
  ctx.check('rail: the run that earns it is not handed the gun', s.names === 'BLASTER SHOTGUN ROCKET' && !s.slot, s.names);
  await ctx.eval(`window.__probe.fn.gameOver(); return true;`);
  s = await look();
  ctx.check('rail: the recap of that run says how to use it', /PRESS 4 NEXT RUN/.test(s.recap), s.recap);
  for (const run of ['the next run', 'the run after that']) {
    await start();
    s = await look();
    ctx.check(`rail: ${run} has it once, on key 4`, s.names === 'BLASTER SHOTGUN ROCKET RAILGUN' && s.cur === 'RAILGUN' && s.slot, show(s));
    await ctx.eval(`window.__probe.fn.startWave(10); return true;`);
    s = await look();
    ctx.check(`rail: ${run} does not announce it again`, !/RAILGUN/.test(s.toast), s.toast);
    await ctx.eval(`window.__probe.fn.gameOver(); return true;`);
  }
  s = await look();
  ctx.check('rail: the recap stops teasing once it is owned', s.recap === '', s.recap);
  await ctx.reload();
  await start();
  s = await look();
  ctx.check('rail: it survives a page reload', s.names.endsWith('RAILGUN') && s.cur === 'RAILGUN', show(s));

  // ------------------------------------------------------------------ the gun
  await ctx.reload();
  await ctx.eval(STAGE(14), { awaitPromise: true });
  // One shot at three chasers in a line, charged for `n` steps of 0.05 s, then released.
  const shoot = (n, kinds = ['chaser', 'chaser', 'chaser']) => ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    ${press4}
    const g = p.weapons[3]; g.mag = 5; p.state.time += 5; p.state.shake = 0;
    S.clear(); p.player.pos.x = 0; p.player.pos.z = 46;
    const line = []; for (const k of ${JSON.stringify(kinds)}) line.push(await S.spawn(k));
    const place = () => line.forEach((e, i) => { S.put(e, 0, 38 - i * 4); if (e.type === 'bulwark') e.shieldUp = true; });
    place(); p.lookAt(0, line[0].mesh.position.y, 38);
    p.setFire(true); p.fixedDt = 0.05; await S.frames(${n}); p.fixedDt = 0; await S.frames(1);
    const charge = p.state.charge, bar = document.getElementById('chargebar').style.opacity, held = g.mag;
    // A chaser walks while the clock runs: line them up again, level with the eye so one ray meets all three.
    p.state.shake = 0; place(); for (const e of line) { e.hp = 1e6; e.mesh.position.y = p.player.pos.y; }
    p.player.pitch = 0; p.player.yaw = 0; await S.frames(1);
    p.setFire(false); await S.frames(2);
    const hurt = line.map(e => Math.round((1e6 - e.hp) * 10) / 10);
    return { charge: Math.round(charge * 100) / 100, bar, spentEarly: held !== 5, spent: 5 - g.mag, hurt, tracers: p.live.tracers.length,
             after: p.state.charge };
  })();`, { awaitPromise: true });
  const full = await shoot(16);
  ctx.check('rail: holding fire charges it to full without firing', full.charge === 1 && +full.bar === 1 && !full.spentEarly, show(full));
  ctx.check('rail: a full charge pierces all three enemies in line, for one round',
            full.hurt.every(h => h >= 90) && full.spent === 1 && full.after === 0, show(full));
  const part = await shoot(5);
  ctx.check('rail: a partial charge does partial damage to the first enemy only',
            part.charge > 0.2 && part.charge < 0.8 && part.hurt[0] > 0 && part.hurt[0] < full.hurt[0] && !part.hurt[1] && !part.hurt[2] && part.spent === 1, show(part));
  const wall = ['bulwark', 'chaser'];
  const sFull = await shoot(16, wall), sPart = await shoot(5, wall);
  ctx.check('rail: a raised shield stops a partial charge and not a full one',
            sFull.hurt.every(h => h > 0) && sPart.hurt.every(h => h === 0), `full ${sFull.hurt} partial ${sPart.hurt}`);

  // For the human half: the gun at rest, charged, and the shot. Written to .playtest/rail-*.png.
  mkdirSync(OUT, { recursive: true });
  const photo = async name => writeFileSync(join(OUT, `rail-${name}.png`),
    Buffer.from((await ctx.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const pose = act => ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage; ${act} await S.frames(3); return true; })();`, { awaitPromise: true });
  await pose(`S.clear(); S.hideFx(); ${press4} p.weapons[3].mag = 5; p.state.time += 5; p.state.shake = 0; p.fixedDt = 0.05; await S.frames(3); p.fixedDt = 0; S.clear(); p.player.pos.x = 0; p.player.pos.z = 46; p.player.yaw = p.player.pitch = 0;
    for (let i = 0; i < 3; i++) S.put(await S.spawn('chaser'), 0, 36 - i * 5); await S.frames(2);`);
  await photo('rest');
  // They walk while it charges, and one against the camera would hide the gun and the beam.
  await pose(`p.setFire(true); p.fixedDt = 0.05; await S.frames(16); p.fixedDt = 0; p.enemies.slice(-3).forEach((e, i) => S.put(e, 3, 34 - i * 6));`);
  await photo('charged');
  await pose(`p.setFire(false); await S.frames(2);`);
  await photo('shot');

  // ------------------------------------------------------------------ interruptions
  for (const [what, act] of [['swapping weapon', `p.fn.selectWeapon(0);`], ['reloading', `p.fn.reload();`],
                             ['pausing', `p.fn.togglePause(); p.setFire(false); p.fn.togglePause();`],
                             ['the upgrade cards', `p.fn.showUpgrades(); p.setFire(false); p.fn.pickUpgrade(0);`]]) {
    const r = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage; S.clear();
      ${press4} const g = p.weapons[3]; g.mag = 3; p.state.time += 5;
      p.setFire(true); p.fixedDt = 0.05; await S.frames(6); p.fixedDt = 0; await S.frames(1);
      const before = p.state.charge, shots = p.state.stats.shots;
      ${act}
      const now = p.state.charge; p.setFire(false); await S.frames(3);
      const out = { before, now, mag: g.mag, shots: p.state.stats.shots - shots, bar: document.getElementById('chargebar').style.opacity };
      p.fn.selectWeapon(0); return out; })();`, { awaitPromise: true });
    ctx.check(`rail: ${what} drops the charge, and no round is spent`,
              r.before > 0 && r.now === 0 && r.mag === 3 && r.shots === 0 && +r.bar === 0, show(r));
  }
  const reset = await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage;
    ${press4} p.weapons[3].mag = 2; p.state.time += 5; p.setFire(true); p.fixedDt = 0.05; await S.frames(6); p.fixedDt = 0;
    const before = p.state.charge; p.fn.gameOver(); document.getElementById('againBtn').click(); p.setFire(false);
    return { before, charge: p.state.charge, mag: p.weapons[3].mag, n: p.weapons.length, cur: p.currentWeapon }; })();`, { awaitPromise: true });
  ctx.check('rail: dying mid-charge and restarting gives a full, uncharged, single railgun',
            reset.before > 0 && reset.charge === 0 && reset.mag === 5 && reset.n === 4 && reset.cur === 0, show(reset));

  // ------------------------------------------------------------------ touch
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ctx.reload();   // isTouch is read at boot
  await ctx.eval(`window.__probe.driven = true; window.__probe.fn.startGame(); return true;`);
  const tap = await ctx.eval(`const b = document.getElementById('railBtn'), r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    return { x, y, top: document.elementFromPoint(x, y) === b };`);
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tap.x, y: tap.y }] });
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  s = await look();
  ctx.check('rail: the touch slot is on top, visible and selects it', tap.top && s.btn && s.cur === 'RAILGUN', show({ ...tap, cur: s.cur }));
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}
