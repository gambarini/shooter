// Combo banking (item 48) moves points, so the check is an audit: what each kill pays into the
// pool, that F moves exactly the pool and moves it once, that any hit empties it, and that a
// bank and a hit on the same frame pay out once or not at all, never both.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGE } from '../stage.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.playtest');
const show = s => JSON.stringify(s);
const KIT = `const p = window.__probe, S = window.__stage, st = p.state, el = document.getElementById('pool'), hud = () => +document.querySelector('#score b').textContent;
  const F = () => { p.setKey('KeyF', true); p.setKey('KeyF', false); };
  const step = async (n, dt = 0.05) => { p.fixedDt = dt; await S.frames(n); p.fixedDt = 0; await S.frames(1); };
  const kill = async () => { const e = await S.spawn('chaser'); p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold(); };`;

export default async function bank(ctx) {
  await ctx.eval(STAGE(12), { awaitPromise: true });
  const run = body => ctx.eval(`return (async () => { ${KIT} ${body} })();`, { awaitPromise: true });

  const grow = await run(`st.combo = 1; st.pool = 0; const rows = [];
    for (const c of [1, 4, 9, 40]) { st.combo = c; const s = st.score, q = st.pool; await kill(); rows.push([st.combo, st.score - s, st.pool - q]); }
    return { rows, on: el.classList.contains('on'), text: el.textContent, pool: st.pool, heat: +el.style.getPropertyValue('--heat') };`);
  ctx.check('bank: each kill pays a quarter of its score per combo step into the pool, capped at 16',
            grow.rows.every(([c, gain, paid]) => gain === 100 * c && paid === Math.round(gain * Math.min(16, c) * 0.25)), show(grow.rows));
  ctx.check('bank: the pool is on screen, and its glow follows its size', grow.on && grow.text.endsWith('+' + grow.pool) && grow.heat > 0.5, show(grow));

  mkdirSync(OUT, { recursive: true });
  const photo = async n => writeFileSync(join(OUT, `bank-${n}.png`), Buffer.from((await ctx.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await photo('pool');
  const banked = await run(`const s = st.score, q = st.pool; F(); await S.frames(1); const now = st.score - s, left = st.pool, flash = document.getElementById('combo').textContent;
    await step(5); const mid = hud(); await step(14); const end = hud(); F(); await step(2); return { q, now, left, flash, counting: mid > s && mid < s + q, end: end === st.score, again: st.score - s, hidden: !el.classList.contains('on') };`);
  ctx.check('bank: F moves exactly the pool into the score, once', banked.now === banked.q && banked.left === 0 && banked.again === banked.q && banked.hidden, show(banked));
  ctx.check('bank: the counter runs up to it, and a big one is a JACKPOT', banked.counting && banked.end && /JACKPOT/.test(banked.flash), show(banked));

  const hit = await run(`st.combo = 3; st.stats.lost = 0; await kill(); const q = st.pool, s = st.score; p.player.hp = 1000; p.player.invuln = 1; p.fn.damagePlayer(5); const dodge = st.pool === q;
    p.player.invuln = 0; p.fn.damagePlayer(1); const after = st.pool, lost = el.classList.contains('lost'); F(); await S.frames(2);
    return { q, dodge, after, lost, kept: st.score === s, tallied: st.stats.lost === q };`);
  ctx.check('bank: any hit empties the pool with a shatter, an i-frame does not', hit.q > 0 && hit.dodge && hit.after === 0 && hit.lost && hit.kept && hit.tallied, show(hit));
  await photo('lost');

  const race = await run(`const out = []; for (const first of ['bank', 'hit']) { st.combo = 5; await kill(); const q = st.pool, s = st.score; st.stats.lost = 0;
      F(); if (first === 'hit') p.fn.damagePlayer(1); await S.frames(1); if (first === 'bank') p.fn.damagePlayer(1); await S.frames(2);
      out.push([first, q, st.score - s, st.stats.lost, st.pool]); } return out;`);
  ctx.check('bank: a bank and a hit on one frame pay once or not at all',
            race.every(([first, q, got, lost, left]) => left === 0 && got + lost === q && (first === 'bank' ? got === q : got === 0)), show(race));

  const end = await run(`st.combo = 6; await kill(); F(); await S.frames(1); const paid = st.score; st.combo = 6; await kill(); const total = st.score, q = st.pool; st.stats.lost = 0; p.fn.gameOver();
    const recap = document.getElementById('overStats').textContent, final = +document.getElementById('finalScore').textContent;
    document.getElementById('againBtn').click(); return { q, final, total, recap: recap.includes(q + 'LOST UNBANKED'), pool: st.pool, tally: st.tally, hud: hud(), cls: el.className };`);
  ctx.check('bank: dying forfeits the pool and the recap says how much', end.q > 0 && end.final === end.total && end.recap, show(end));
  ctx.check('bank: the next run starts with an empty pool', end.pool === 0 && end.tally === 0 && end.hud === 0 && !end.cls, show(end));

  // ------------------------------------------------------------------ touch, on a landscape phone
  await ctx.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ctx.reload();
  await ctx.eval(`window.__probe.driven = true; window.__probe.fn.startGame(); window.__probe.state.pool = 70; return true;`);
  const tap = await ctx.eval(`const r = id => document.getElementById(id).getBoundingClientRect(), b = r('bankBtn'), x = b.x + b.width / 2, y = b.y + b.height / 2;
    const clash = [...document.querySelectorAll('.tbtn')].filter(e => e.id !== 'bankBtn').map(e => e.getBoundingClientRect()).filter(q => q.width && q.x < b.right && q.right > b.x && q.y < b.bottom && q.bottom > b.y).length;
    return { x, y, clash, seen: b.top >= 0, top: document.elementFromPoint(x, y) === document.getElementById('bankBtn') };`);
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tap.x, y: tap.y }] });
  await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await ctx.waitFor('window.__probe.state.score === 70', { timeout: 3000, poll: 50, label: 'the touch bank' }).catch(() => {});
  ctx.check('bank: the touch button banks, on screen and clear of the others', tap.top && tap.seen && !tap.clash && await ctx.eval('return window.__probe.state.score === 70 && !window.__probe.state.pool;'), show(tap));
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}
