// The plasma grenade (item 46), thrown with the real key and flown by the game's own clock:
// it arcs, sticks to the floor or to an enemy that then walks off with it, blows a second
// after it sticks, and cannot be thrown again for eight. PAYLOAD must widen it, its kills
// must count like any other, and a run that ends on a live fuse must take it along.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGE } from '../stage.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.playtest');
const show = s => JSON.stringify(s);
// Helpers every leg starts from: an empty stage, a fresh cooldown, the player at z = 46.
const KIT = `const p = window.__probe, S = window.__stage, L = p.live.grenades;
  const key = () => { p.setKey('KeyG', true); p.setKey('KeyG', false); };
  const step = async (n, dt = 0.02) => { p.fixedDt = dt; await S.frames(n); p.fixedDt = 0; };
  const until = async (f, max = 400) => { let n = 0; p.fixedDt = 0.02; while (!f() && n++ < max) await S.frames(1); p.fixedDt = 0; return n * 0.02; };
  const fresh = async () => { S.clear(); p.state.grenadeCD = 0; p.state.shake = 0; p.player.hp = p.player.maxHp = 1e7; p.player.pos.x = 0; p.player.pos.z = 46; p.player.yaw = 0; p.player.pitch = 0; await S.frames(2); };`;

export default async function grenade(ctx) {
  await ctx.eval(STAGE(12), { awaitPromise: true });
  const run = body => ctx.eval(`return (async () => { ${KIT} ${body} })();`, { awaitPromise: true });

  const floor = await run(`await fresh(); key(); await S.frames(1); await step(1);
    const y0 = L[0].mesh.position.y; let top = y0; p.fixedDt = 0.02;
    for (let i = 0; i < 300 && !L[0].stuck; i++) { await S.frames(1); if (L[0]) top = Math.max(top, L[0].mesh.position.y); } p.fixedDt = 0;
    const at = L[0].mesh.position.clone(), fuse = await until(() => !L.length), rings = p.live.shockRings.length;
    return { y0, top, y: at.y, away: 46 - at.z, fuse, rings, shake: p.state.shake };`);
  ctx.check('grenade: it arcs, sticks to the floor, and blows a second later',
            floor.top > floor.y0 + 0.2 && floor.y < 0.4 && floor.away > 10 && Math.abs(floor.fuse - 1) < 0.08 && floor.rings > 0 && floor.shake > 0, show(floor));

  const ride = await run(`await fresh(); const e = await S.spawn('bulwark'); S.put(e, 0, 32); e.hp = e.maxHp = 1e6; e.bwT = 1e9; await S.frames(2);
    key(); await until(() => L[0] && L[0].stuck); const g = L[0], host = g.host === e, d0 = g.mesh.position.clone().sub(e.mesh.position);
    e.mesh.position.x += 9; await step(2); const d1 = g.mesh.position.clone().sub(e.mesh.position), hp = e.hp;
    await until(() => !L.length); return { host, drift: d0.distanceTo(d1), x: g.mesh.position.x, dmg: Math.round(hp - e.hp) };`);
  ctx.check('grenade: it sticks to an enemy, rides along, and hurts it', ride.host && ride.drift < 0.5 && ride.x > 7 && ride.dmg > 15, show(ride));

  const drop = await run(`await fresh(); const e = await S.spawn('wasp'); S.put(e, 0, 34); e.mesh.position.y = 2.5; e.waspState = 'telegraph'; e.waspT = 1e9; await S.frames(2);
    key(); await until(() => L[0] && L[0].stuck); const host = L[0].host === e; p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
    await step(12); const g = L[0], y = g && g.mesh.position.y, free = g && !g.host; const left = await until(() => !L.length); return { host, free, y, left };`);
  ctx.check('grenade: when its enemy dies it falls, and the fuse runs on', drop.host && drop.free && drop.y < 2.4 && drop.left < 0.95, show(drop));

  const cd = await run(`await fresh(); key(); await S.frames(1); const one = L.length, bar = document.getElementById('grenbar').classList.contains('ready');
    key(); await S.frames(1); const two = L.length; await step(380); const at76 = p.state.grenadeCD > 0; key(); await S.frames(1); const early = L.length;
    await step(25); const ready = document.getElementById('grenbar').classList.contains('ready'); key(); await S.frames(1); const again = L.length; await until(() => !L.length);
    return { one, bar, two, at76, early, ready, again };`);
  ctx.check('grenade: one every 8 seconds, and the HUD bar says when', cd.one === 1 && !cd.bar && cd.two === 1 && cd.at76 && cd.early === 0 && cd.ready && cd.again === 1, show(cd));

  const kills = await run(`const blast = async splash => { await fresh(); p.mods.splash = splash; p.mods.lifesteal = 3; const list = [];
      for (let i = 0; i < 4; i++) { const e = await S.spawn('chaser'); S.put(e, i * 3.6, 26); e.hp = 1; e.maxHp = 1; list.push(e); }
      await S.frames(2); const k = p.state.stats.kills; p.player.hp = 1000; key(); await until(() => L[0] && L[0].stuck);
      // The stage's chasers would walk off the ring: hold them, and the grenade, in place.
      const g = L[0]; g.host = null; g.mesh.position.set(0, 0.3, 26); p.fixedDt = 0.02;
      for (let i = 0; i < 80 && L.length; i++) { list.forEach((e, j) => { if (e.hp > 0) S.put(e, j * 3.6, 26); }); await S.frames(1); } p.fixedDt = 0;
      const n = p.state.stats.kills - k; S.hold(); for (const e of list) if (e.hp > 0) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold(); return [n, p.player.hp - 1000]; };
    const a = await blast(1), b = await blast(1.25); p.mods.splash = 1; p.mods.lifesteal = 0; return { a, b };`);
  ctx.check('grenade: PAYLOAD widens the blast, and its kills feed NANO LEECH',
            kills.b[0] > kills.a[0] && kills.a[0] >= 2 && kills.a[1] >= 3 * kills.a[0], show(kills));

  const reset = await run(`await fresh(); key(); await until(() => L[0] && L[0].stuck); await step(10); const live = L.length, minted = live + p.pools.grenadePool.length;
    p.fn.gameOver(); document.getElementById('againBtn').click();
    return { live, after: L.length, kept: p.pools.grenadePool.length === minted, cd: p.state.grenadeCD, ready: document.getElementById('grenbar').classList.contains('ready'),
             drawn: p.scene.children.some(o => p.pools.grenadePool.includes(o)) };`);
  ctx.check('grenade: dying on a live fuse and restarting leaves no grenade and no cooldown',
            reset.live === 1 && !reset.after && reset.kept && reset.cd === 0 && reset.ready && !reset.drawn, show(reset));

  await run(`p.fixedDt = 0; S.hold(); await fresh(); const e = await S.spawn('chaser'); S.put(e, 2, 34); p.player.yaw = -0.16; await S.frames(2); key(); await until(() => L[0] && L[0].stuck); await step(30); await S.frames(2); return true;`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'grenade.png'), Buffer.from((await ctx.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

  // ------------------------------------------------------------------ touch
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ctx.reload();
  await ctx.eval(`window.__probe.driven = true; window.__probe.fn.startGame(); return true;`);
  const tap = await ctx.eval(`const b = document.getElementById('grenBtn'), r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const all = [...document.querySelectorAll('.tbtn')].filter(e => e.offsetParent !== null || getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect());
    const clash = all.filter(q => q.x !== r.x && q.width && q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y).length;
    return { x, y, clash, top: document.elementFromPoint(x, y) === b };`);
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tap.x, y: tap.y }] });
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await ctx.waitFor('window.__probe.state.grenadeCD > 0', { timeout: 3000, poll: 50, label: 'the touch throw' }).catch(() => {});
  ctx.check('grenade: the touch button throws, and overlaps no other', tap.top && !tap.clash && await ctx.eval('return window.__probe.state.grenadeCD > 0;'), show(tap));
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}
