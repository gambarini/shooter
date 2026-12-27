// The daily challenge (item 43). "Everyone gets the same run" is invisible to a player, so it
// is asserted here: two daily runs on one day make the same waves, bosses, mutators, pickups
// and card offers although the player stands elsewhere and Math.random has moved on, while
// another day and a normal run make different ones. Then the client half of the boards,
// against a stubbed fetch: a daily score is posted with its day and drawn under TODAY, a
// normal one is not, and with no server both fail the way the rest of the game does.
// The server half is `make test` plus `make dev` and curl.

const show = s => JSON.stringify(s);
const WAVES = [1, 4, 7, 10, 11, 14];

// Frozen time still lets a due spawn through, one per frame, so a whole wave can be read as
// it was rolled, before anyone moves.
const RUN = (daily, day, x, seed = null) => `return (async () => { const p = window.__probe, frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  p.driven = true; p.turbo = 1; p.fixedDt = 0;
  ${seed === 'keep' ? '' : `p.seed = ${seed};`} p.fn.startGame(${daily}); ${day ? `p.state.daily = '${day}';` : ''}
  for (let i = 0; i < ${Math.abs(x)}; i++) Math.random();
  const waves = [], cards = [];
  for (const n of ${JSON.stringify(WAVES)}) {
    for (const e of p.enemies.slice()) { p.scene.remove(e.mesh); } p.enemies.length = 0;
    for (const k of p.live.pickups) k.group.visible = false; p.live.pickups.length = 0;
    p.state.mutator = null; p.state.nextMutator = null; p.player.pos.x = ${x}; p.player.hp = 1e7;
    p.fn.startWave(n);
    for (let i = 0; i < 80 && p.state.toSpawn > 0; i++) { p.state.spawnTimer = 0; await frames(1); }
    waves.push([n, p.state.mutator ? p.state.mutator.name : '-', p.live.pickups.map(k => k.type + k.group.position.x.toFixed(1)).join(),
      p.enemies.map(e => [e.type, e.elite || '', e.bossName || '', Math.round(e.maxHp), e.speed.toFixed(2)].join(':')).join(' ')].join(' | '));
    p.fn.showUpgrades(); const names = () => [...document.querySelectorAll('.upname')].map(e => e.textContent).join();
    cards.push(names()); if (n === 4) { p.fn.rerollUpgrades(); cards.push('reroll ' + names()); }
    p.state.choosing = false; document.getElementById('upgrade').classList.add('hidden');
  }
  const tag = document.getElementById('dailytag'), out = { waves, cards, tag: tag.classList.contains('on') ? tag.textContent : '', day: p.state.daily };
  p.fixedDt = null; p.fn.gameOver(); return out; })();`;

export default async function daily(ctx) {
  const run = (...a) => ctx.eval(RUN(...a), { awaitPromise: true });
  const same = (a, b) => show([a.waves, a.cards]) === show([b.waves, b.cards]);
  const a = await run(true, '2026-12-27', 3), b = await run(true, '2026-12-27', -21);
  const at = a.waves.findIndex((w, i) => w !== b.waves[i]);
  ctx.check('daily: two runs on one day make identical waves', at < 0 && a.waves.every(w => w.split(' ').length > 5),
            at < 0 ? a.waves[2].slice(0, 160) : `${a.waves[at]} ≠ ${b.waves[at]}`.slice(0, 600));
  ctx.check('daily: and identical card offers, the reroll included', show(a.cards) === show(b.cards), a.cards.slice(0, 3).join(' / '));
  const c = await run(true, '2026-12-28', 3);
  ctx.check('daily: another day is another run', !same(a, c) && a.cards.join() !== c.cards.join(), c.cards[0]);
  const n1 = await run(false, '', 3), n2 = await run(false, '', -21);
  ctx.check('daily: normal runs stay random', !same(n1, n2) && !same(n1, a) && n1.day === null && !n1.tag, n1.cards[0]);

  // Item 105 — the harness's own seed: the same streams, so what else drew from Math.random
  // (three.js does, for every object made) cannot turn one --seed into two different games.
  const s1 = await run(false, '', 3, 7), s2 = await run(false, '', -21, 'keep'), s3 = await run(false, '', -21, 7), s4 = await run(false, '', 3, 8);
  ctx.check('seed: one seed is one game, although Math.random has moved on', same(s1, s3) && s1.day === null, s1.waves[2].slice(0, 160));
  ctx.check('seed: the next run under it, and another seed, are other games', !same(s1, s2) && !same(s1, s4), s2.cards[0]);

  // ------------------------------------------------------------------ the button and the mode
  const today = new Date().toISOString().slice(0, 10);
  const mode = await ctx.eval(`const p = window.__probe, s = () => [p.state.daily, document.getElementById('dailytag').textContent];
    p.fn.returnToTitle(); const title = s(); document.getElementById('dailyBtn').click(); const on = s();
    p.state.score = 5; const best = localStorage.getItem('neonstrike.best'); p.state.score = 1e6; p.fn.gameOver(); const best2 = localStorage.getItem('neonstrike.best');
    document.getElementById('againBtn').click(); const again = s(); p.fn.gameOver();
    p.fn.returnToTitle(); document.getElementById('startBtn').click(); const normal = s(); p.fn.gameOver();
    return { title, on, again, normal, bestKept: best === best2 };`);
  ctx.check('daily: DAILY RUN starts today\'s run, RUN IT BACK repeats it, and ENTER ARENA leaves it',
            mode.title[0] === null && mode.on[0] === today && mode.on[1] === 'DAILY ' + today.slice(5) && mode.again[0] === today && mode.normal[0] === null && !mode.normal[1], show(mode));
  ctx.check('daily: a daily score does not overwrite the normal BEST', mode.bestKept, show(mode));

  // ------------------------------------------------------------------ the boards
  await ctx.eval(`localStorage.setItem('neonstrike.name', 'BOT'); return true;`);
  await ctx.reload();
  const board = (daily, fail) => ctx.eval(`return (async () => { const p = window.__probe, wait = ms => new Promise(r => setTimeout(r, ms)); p.driven = true;
    window.__real = window.__real || window.fetch; const calls = [];
    window.fetch = async (url, o) => { if (!String(url).startsWith('/api')) return window.__real(url, o);
      calls.push([o && o.method || 'GET', url, o && o.body ? JSON.parse(o.body) : null]);
      if (${fail}) return new Response('nope', { status: 404 });
      const body = o && o.body ? JSON.parse(o.body) : null, day = body ? body.day : /day=/.test(url);
      return new Response(JSON.stringify({ top: [{ name: day ? 'DAILYACE' : 'ALLTIMER', score: 900, wave: 9 }, ...(body ? [{ name: body.name, score: body.score, wave: body.wave }] : [])], total: 7, rank: 2, token: 'T' })); };
    p.fn.startGame(${daily}); await wait(50); p.state.score = 77; calls.length = 0; p.fn.gameOver(); await wait(100);
    const look = () => ({ tab: document.querySelector('.btab.on')?.textContent, rank: document.getElementById('overRank').textContent, rows: document.querySelector('#overBoard tbody').innerText.replace(/\\s+/g, ' '),
      shown: document.getElementById('overGlobal').style.display !== 'none', note: document.getElementById('overSubmitMsg').textContent });
    const first = look(), post = calls[0]; const other = [...document.querySelectorAll('.btab')].find(b => !b.classList.contains('on')); other.click(); await wait(100);
    const second = look(); other.parentNode.querySelector('.btab:not(.on)').click(); const back = look(); const asked = calls.slice(1).map(c => c[1]);
    window.fetch = window.__real; return { post, first, second, back, asked }; })();`, { awaitPromise: true });
  const d = await board(true, false), n = await board(false, false), off = await board(true, true);
  ctx.check('daily: a daily score is posted with its mode and day, and drawn under TODAY',
            d.post[2].mode === 'daily' && d.post[2].day === today && d.first.tab === 'TODAY' && /#2 OF 7 TODAY/.test(d.first.rank) && /DAILYACE/.test(d.first.rows) && /BOT 77/.test(d.first.rows), show(d.first));
  ctx.check('daily: ALL TIME opens beside it, fetched once, and TODAY is still there',
            d.second.tab === 'ALL TIME' && /ALLTIMER/.test(d.second.rows) && show(d.asked) === '["/api/scores"]' && show(d.back) === show(d.first), show([d.second, d.asked]));
  ctx.check('daily: a normal score carries no day and lands on ALL TIME',
            !('mode' in n.post[2]) && !('day' in n.post[2]) && n.first.tab === 'ALL TIME' && /WORLDWIDE/.test(n.first.rank) && show(n.asked) === show(['/api/scores?day=' + today]), show([n.first, n.asked]));
  ctx.check('daily: with no server the recap stands and says so', !off.first.shown && /OFFLINE/.test(off.first.note), show(off.first));
}
