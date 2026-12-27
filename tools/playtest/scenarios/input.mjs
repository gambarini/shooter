// What a kill pays, first (item 119): the combo bonus is in the score the moment it is earned.
// Then held fire, at the two moments nobody is looking at it (item 112): a gun with nothing left to
// fire must click at its own rate, not once a frame, and a touch the system takes away must let
// go of the trigger. The click is counted at the audio graph, since a sound leaves no other trace.

const show = s => JSON.stringify(s);

export default async function input(ctx) {
  const pay = await ctx.eval(`return (async () => { const p = window.__probe, frame = () => new Promise(r => requestAnimationFrame(r)); p.driven = true; p.turbo = 1; p.fixedDt = 0; p.fn.startGame(); p.state.pickupTimer = 1e9;
    const rows = []; for (const c of [1, 4, 9, 40]) { p.state.toSpawn = 1; p.state.spawnTimer = 0; await frame(); await frame(); const e = p.enemies[0]; p.state.toSpawn = 1; p.state.spawnTimer = 1e9; p.state.combo = c;
      const s = p.state.score; p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); rows.push([p.state.combo, e.scoreVal, p.state.score - s, +document.querySelector('#score b').textContent === p.state.score]); }
    p.fixedDt = null; return rows; })();`, { awaitPromise: true });
  ctx.check('score: a kill pays its combo, plus a quarter more per step up to 16, at once',
            pay.length === 4 && pay.every(([c, base, got, hud]) => hud && got === Math.round(base * c * (1 + 0.25 * Math.min(16, c)))), show(pay));
  const dry = await ctx.eval(`return (async () => { const p = window.__probe; p.driven = true;
    let n = 0; const make = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { n++; return make.call(this); };
    p.fn.startGame(); p.state.toSpawn = 1; p.state.spawnTimer = 1e9; p.state.pickupTimer = 1e9;
    const out = {}, wait = ms => new Promise(r => setTimeout(r, ms)); await wait(700);
    // Held by the GAME's clock (item 116): on a busy machine frames are capped and it runs slow, so a
    // fixed wall-clock hold gave the rocket time for one click and failed a build with nothing wrong.
    const held = async s => { const t0 = p.state.time, end = Date.now() + 20000; while (p.state.time - t0 < s && Date.now() < end) await wait(20); };
    for (const i of [1, 2]) { p.fn.selectWeapon(i); const w = p.weapons[i]; w.mag = 0; w.reserve = 0; const n0 = n, t0 = p.state.time; p.setFire(true); await held(w.fireRate * 2.5); p.setFire(false);
      out[w.name] = { clicks: n - n0, most: Math.ceil((p.state.time - t0) / w.fireRate) + 1 }; }
    p.fn.selectWeapon(1); const w = p.weapons[1]; w.mag = 0; w.reserve = 5; p.setFire(true); await held(w.fireRate * 1.5); out.reloads = p.reloading; p.setFire(false);
    AudioContext.prototype.createOscillator = make; return out; })();`, { awaitPromise: true });
  ctx.check('input: a dry gun clicks at its fire rate while the trigger is held',
            ['SHOTGUN', 'ROCKET'].every(k => dry[k].clicks >= 2 && dry[k].clicks <= dry[k].most), show(dry));
  ctx.check('input: an empty mag with rounds in reserve still reloads itself', dry.reloads, show(dry));

  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ctx.reload();
  await ctx.eval(`const p = window.__probe; p.driven = true; p.fn.startGame(); p.state.toSpawn = 1; p.state.spawnTimer = 1e9; return true;`);
  const at = await ctx.eval(`const r = document.getElementById('fireBtn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`);
  const mag = `window.__probe.weapons[0].mag`;
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await ctx.waitFor(`${mag} < 28`, { timeout: 5000, poll: 30, label: 'FIRE to fire' }).catch(() => {});
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  const r = await ctx.eval(`return (async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(150); const a = ${mag}; await wait(400); return [a, ${mag}]; })();`, { awaitPromise: true });
  ctx.check('input: a cancelled touch stops firing', r[0] < 30 && r[1] === r[0], show(r));
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}
