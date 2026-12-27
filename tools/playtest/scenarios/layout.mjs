// Card reachability on short viewports (roadmap items 67 and 70).
//
// The bug this exists to prevent: the title card grew (attract loop, name entry, a
// second death-screen button) until the start button sat below the fold inside the card's
// own `max-height:94vh` scroll box, and `document.elementFromPoint` at its centre
// returned `#overlay`. Items 47, 56 and 57 each hit it, and item 47 papered over it
// with an oversized viewport — which is exactly why no automated run ever saw it.
//
// So this scenario asserts the primary CTA of each card is HIT-TESTABLE at heights a
// laptop and a phone in landscape actually have, and clicks the real button to start a
// run at 1280x700 rather than trusting the hit test alone. Item 70 added the death
// card's first-timer NAME row, which item 67 could only log — see nameRowReachable.
//
// Touch emulation needs the reload: `isTouch` is a boot-time const in index.html
// (`(pointer: coarse)`), so metrics alone would measure the desktop layout at phone
// size and leave the `touch-action:pan-y` half of the fix unexercised.
//
// It used to have to run LAST, because it changes the canvas size and a leftover
// `isTouch === true` routes firing through `touchFire` — any later scenario would have
// silently stopped shooting. Item 73 moved that guarantee into the harness: `resetPage()`
// clears the Emulation overrides and reboots before every scenario, so this one's
// position no longer matters. The teardown below stays as the assertion that it worked.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), '.playtest');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 1280x700: a 13" laptop with browser chrome. 844x390: iPhone 14-class in landscape,
// the shortest thing the game is expected to be playable on. 1280x950 is item 70's
// CONTROL — the height at which the death card fits and nothing should have to scroll;
// it is here so a future fix for a short viewport cannot quietly start moving a tall one
// (and because with the global board rendered even 950 overflows, which 700 and 390 do
// not distinguish: they overflow before the board lands).
const VIEWPORTS = [
  { name: 'laptop 1280x700',        width: 1280, height: 700, touch: false },
  { name: 'mobile landscape 844x390', width: 844, height: 390, touch: true },
  { name: 'desktop 1280x950',       width: 1280, height: 950, touch: false },
  { name: 'mobile portrait 390x844', width: 390, height: 844, touch: true },
];

// The whole assertion, in the page: the button's own centre must hit the button, and
// the button must lie inside the viewport rather than clipped past its edge.
const hit = sel => `const b = document.querySelector('${sel}');
  if (!b) return JSON.stringify({ found: false });
  const r = b.getBoundingClientRect();
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return JSON.stringify({ found: true, same: el === b, hit: el ? (el.id || el.tagName) : 'null',
    top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
    left: r.left, width: r.width, height: r.height,
    inView: r.top >= 0 && r.bottom <= innerHeight && r.width > 0 });`;

async function reachable(ctx, label, sel) {
  const r = JSON.parse(await ctx.eval(hit(sel)));
  if (!r.found) { ctx.check(`${label}: ${sel} exists`, false); return null; }
  ctx.check(`${label}: ${sel} is clickable`, r.same && r.inView,
            `hit #${r.hit}, y ${r.top}..${r.bottom} of ${r.vh}`);
  return r;
}

// The first-timer NAME row (item 70). It is not a sticky footer, so it is reachable only
// because `revealNameRow()` scrolls the card to it — which means asserting the row is
// SHOWN, that its two live targets hit-test as themselves inside the viewport (the
// pre-fix build failed exactly here: geometrically inside the scrollport, but painted
// under #overBtns' sticky band, so `elementFromPoint` returned the footer), and that the
// touch leg did NOT focus the field — autofocus there throws the on-screen keyboard over
// the recap, which is the reason the touch path has no focus call to begin with.
async function nameRowReachable(ctx, vp, label) {
  const nr = JSON.parse(await ctx.eval(`const n = document.getElementById('nameRow');
    const c = document.getElementById('overCard'); const r = n.getBoundingClientRect();
    return JSON.stringify({ shown: n.style.display !== 'none', scrollTop: Math.round(c.scrollTop),
      top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
      focused: document.activeElement === document.getElementById('handleInput') });`));
  ctx.log(`${vp.name} — ${label}: ${nr.shown ? 'shown' : 'hidden'}, y ${nr.top}..${nr.bottom} ` +
          `of ${nr.vh} (card scrolled ${nr.scrollTop}px, field focused: ${nr.focused})`);
  ctx.check(`${vp.name}: ${label} is shown`, nr.shown);
  if (!nr.shown) return;
  await reachable(ctx, `${vp.name} ${label}`, '#handleInput');
  await reachable(ctx, `${vp.name} ${label}`, '#submitName');
  if (vp.touch) ctx.check(`${vp.name}: ${label} does not autofocus (no on-screen keyboard)`, !nr.focused);
}

// Items 71, 121 — what the sticky footer PAINTS, which the reachability checks are blind to: it
// can be perfectly clickable and still have the leaderboard showing through it, or under it.
// Only a narrow phone has one. A row is parked behind it and one just past it, and no pixel
// column of the footer may show either: the background is opaque and it ends with the card.
async function footerCovers(ctx, vp, label) {
  const b = await ctx.eval(`const r = document.getElementById('overBtns'), c = document.getElementById('overCard');
    const cs = getComputedStyle(r), q = r.getBoundingClientRect(), k = c.getBoundingClientRect();
    return { pos: cs.position, bg: cs.backgroundColor, scrolls: c.scrollHeight > c.clientHeight + 1, gap: k.bottom - q.bottom, wide: q.left <= k.left + 1 && q.right >= k.right - 1 };`);
  if (b.pos !== 'sticky') return ctx.check(`${vp.name}: ${label} needs no footer`, vp.width > 700, JSON.stringify(b));
  ctx.check(`${vp.name}: ${label} footer hides what scrolls behind it`,
            b.scrolls && /^rgb\([^)]*\)$/.test(b.bg) && b.gap <= 0.5 && b.wide, JSON.stringify(b));
}

// Item 120 — the menu's screens. Each opens from its button, fits the window, can be read to its
// end, and gives the place back on BACK and on Escape, whether it was opened from the title or
// from a pause. The guide's pictures are drawn, and the enemies posing for them are handed back.
async function screens(ctx, vp) {
  const out = await ctx.eval(`return (async () => { const p = window.__probe, $ = id => document.getElementById(id), bad = [], wait = ms => new Promise(r => setTimeout(r, ms));
    const up = () => ['startCard', 'overCard', 'pauseCard', 'guideCard', 'recordsCard', 'settingsCard'].filter(c => !$(c).classList.contains('hidden') && !$('overlay').classList.contains('hidden')).join();
    const fits = (what, el) => { const r = el.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(what + ' outside the window'); };
    const hits = (what, el) => { const r = el.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!t || !(el === t || el.contains(t))) bad.push(what + ' covered'); };
    const live = () => Object.entries(p.live).filter(([k]) => k.endsWith('Vis')).reduce((n, [, l]) => n + l.length, 0), before = live(); let pictures = 0, blank = 0;
    const tour = home => {
      for (const id of ['guideCard', 'recordsCard', 'settingsCard']) {
        const b = [...$(home).querySelectorAll('[data-go]')].find(b => b.dataset.go === id); if (!b) { if (home === 'startCard') bad.push('no way to ' + id); continue; }
        fits(home + ' > ' + id, b); hits(home + ' > ' + id, b); b.click(); if (up() !== id) bad.push(id + ' did not open: ' + up());
        const card = $(id), body = card.querySelector('.sbody'), back = card.querySelector('.back');
        for (const t of card.querySelectorAll('.seg').length ? card.querySelectorAll('.seg') : [back]) {
          if (t !== back) { hits(id + ' tab ' + t.dataset.tab, t); t.click(); }
          fits(id, card); hits(id + ' back', back); if (body.scrollWidth > body.clientWidth + 1) bad.push(id + ' scrolls sideways');
          body.scrollTop = 1e6; const last = [...body.querySelectorAll('p, li, .srow, .ctl div, .medal')].filter(e => e.offsetHeight).pop();
          if (last && last.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom + 1) bad.push(id + ' has an unreachable end');
          for (const c of body.querySelectorAll('canvas')) { pictures++; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 404) seen.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); if (seen.size < 4) blank++; }
        }
        if (id === 'settingsCard') { p.setKey('Escape', true); p.setKey('Escape', false); } else back.click();
        if (up() !== home) bad.push('leaving ' + id + ' went to ' + (up() || 'the game'));
      } };
    p.driven = true; tour('startCard'); p.fn.startGame(); p.fn.togglePause(); tour('pauseCard');
    const held = p.state.paused && p.state.running; $('resumeBtn').click(); const resumed = !p.state.paused && up() === '';
    p.fn.togglePause(); $('quitBtn').click(); const ended = up() === 'overCard' && !p.state.running && $('overKiller').textContent; p.fn.returnToTitle();
    return { bad, pictures, blank, left: live() - before, held, resumed, ended, home: up() }; })();`, { awaitPromise: true });
  ctx.check(`${vp.name}: every menu screen opens, fits, reads to its end and goes back`, !out.bad.length, out.bad.join(' · ') || 'title and pause');
  ctx.check(`${vp.name}: the guide draws all its pictures and keeps no model`, out.pictures === 28 && !out.blank && out.left === 0, `${out.pictures} pictures, ${out.blank} blank, ${out.left} kept`);
  ctx.check(`${vp.name}: a pause survives its screens, resumes, and END RUN ends it`, out.held && out.resumed && /ended/.test(out.ended) && out.home === 'startCard', JSON.stringify(out));
}

// A REAL click, at the coordinates the hit test just measured. `el.click()` is not a
// substitute and this scenario is the proof: on the pre-fix build the synthetic call
// still started a run with the button 100px below the viewport, so only a dispatched
// input event tests what a player can actually reach.
async function clickAt(ctx, r) {
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

// Item 113 — the touch buttons themselves. NOVA spent its life above the top edge of every
// phone held sideways, and no check looked. In each size every button must be on screen, be the
// thing a thumb there hits, and overlap no other; the RAILGUN's is included, so all eight show.
const PHONES = [['landscape 844x390', 844, 390], ['small landscape 667x375', 667, 375], ['portrait 390x844', 390, 844], ['small portrait 360x640', 360, 640]];
async function touchButtons(ctx) {
  for (const [name, width, height] of PHONES) {
    await ctx.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await ctx.eval(`localStorage.setItem('neonstrike.railgun', '1'); return true;`);
    await ctx.reload();
    const r = await ctx.eval(`const p = window.__probe; p.driven = true; p.fn.startGame(); p.state.toSpawn = 1; p.state.spawnTimer = 1e9; p.state.ult = 100;
      const all = [...document.querySelectorAll('.tbtn')].map(e => ({ e, id: e.id, r: e.getBoundingClientRect() })).filter(b => b.r.width);
      const map = document.getElementById('minimap').getBoundingClientRect(), cross = document.getElementById('crosshair').getBoundingClientRect();
      const meet = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const bad = [];
      for (const b of all) {
        if (b.r.left < 0 || b.r.top < 0 || b.r.right > innerWidth || b.r.bottom > innerHeight) bad.push(b.id + ' off screen');
        else if (document.elementFromPoint(b.r.x + b.r.width / 2, b.r.y + b.r.height / 2) !== b.e) bad.push(b.id + ' covered');
        if (meet(b.r, cross)) bad.push(b.id + ' over the crosshair');
        if (meet(b.r, map)) bad.push(b.id + ' over the minimap');
        for (const o of all) if (o.id > b.id && meet(o.r, b.r)) bad.push(b.id + ' on ' + o.id);
      }
      // Items 114 and 115 — and nothing a thumb rests on, and no other readout, may cover a
      // readout. Measured at the widest each gets: evolved name, full magazine, OVERDRIVE, a boss.
      const hud = [];
      {
        const $ = id => document.getElementById(id);
        $('weaponname').textContent = "DRAGON'S BREATH"; $('odmul').classList.add('on'); $('bosswrap').style.display = 'block';
        const text = id => { const g = document.createRange(); g.selectNodeContents($(id)); return g.getBoundingClientRect(); };
        const reads = ['weaponname', 'ammo', 'score', 'wave', 'healthwrap', 'dashwrap', 'ultwrap', 'grenwrap', 'bosswrap', 'minimap']
          .map(id => ({ id, r: id === 'weaponname' || id === 'ammo' ? text(id) : $(id).getBoundingClientRect() }));
        if (all.some(b => meet(b.r, $('stickbase').getBoundingClientRect()))) hud.push('a button over the stick');
        const over = [...all, { id: 'stickbase', r: $('stickbase').getBoundingClientRect() }];
        for (const t of reads) {
          if (!t.r.width || t.r.left < 0 || t.r.top < 0 || t.r.right > innerWidth || t.r.bottom > innerHeight) hud.push(t.id + ' not on screen');
          for (const b of over) if (meet(b.r, t.r)) hud.push(b.id + ' over ' + t.id);
          for (const u of reads) if (u.id > t.id && meet(u.r, t.r)) hud.push(t.id + ' on ' + u.id);
        }
        $('odmul').classList.remove('on'); $('bosswrap').style.display = '';
      }
      const n = document.getElementById('ultBtn').getBoundingClientRect();
      return { n: all.length, bad, hud, x: n.x + n.width / 2, y: n.y + n.height / 2 };`);
    ctx.check(`${name}: every touch button is on screen and clear of the rest`, r.n === 8 && !r.bad.length, r.bad.join(', ') || `${r.n} buttons`);
    ctx.check(`${name}: no thumb and no readout covers a readout`, !r.hud.length, r.hud.join(', ') || 'all clear');
    if (r.y > 0) {
      await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
      await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await ctx.waitFor('window.__probe.state.ult < 100', { timeout: 3000, poll: 50, label: 'NOVA' }).catch(() => {});
    ctx.check(`${name}: NOVA fires from its button`, await ctx.eval('return window.__probe.state.ult < 100;'));
    const shot = await ctx.send('Page.captureScreenshot', { format: 'png' });
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `layout-touch-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
  }
}

export default async function layout(ctx) {
  await touchButtons(ctx);
  await ctx.eval(`localStorage.removeItem('neonstrike.railgun'); return true;`);
  for (const vp of VIEWPORTS) {
    await ctx.send('Emulation.setDeviceMetricsOverride',
                   { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.touch });
    await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: vp.touch, maxTouchPoints: 5 });
    // Reload so `isTouch` and `body.touch` are re-derived under the emulated device,
    // and so every leg starts from the title card in the same state.
    // `ctx.reload()`, never `ctx.resetPage()`: the latter clears the device metrics set
    // two lines up, and every leg would silently measure the desktop layout at 1280x860.
    await ctx.reload();
    await ctx.waitFor(`innerHeight === ${vp.height} && !document.getElementById('startCard').classList.contains('hidden')`,
                      { timeout: 10_000, label: `${vp.name} title card`, poll: 100 });
    await sleep(150);   // one paint at the new size before anything is measured
    await ctx.eval('window.__probe.driven = true; return true;');
    const touched = await ctx.eval('return document.body.classList.contains("touch");');
    ctx.log(`${vp.name} — body.touch=${touched}, card ${await ctx.eval(
      `const c = document.getElementById('startCard');
       return c.scrollHeight + 'px of content in ' + c.clientHeight + 'px';`)}`);

    // ---------------------------------------------------------------- title card
    const startRect = await reachable(ctx, vp.name, '#startBtn');
    await shot(ctx, `title-${vp.width}x${vp.height}`);
    await screens(ctx, vp);

    // The hit test says the pixel belongs to the button; this says the game actually
    // starts from a real click at that size — the thing item 47's viewport override hid.
    if (startRect) await clickAt(ctx, startRect);
    const running = await ctx.eval('return window.__probe.state.running === true;');
    ctx.check(`${vp.name}: clicking PLAY starts a run`, running);

    // ---------------------------------------------------------------- death card
    // Reported, not asserted: the upgrade screen is not in this item's scope, but it is
    // the same class of bug and a session should see the number. Unhidden and re-hidden
    // inside one JS turn, so nothing paints.
    if (running) {
      // Opened for real through `__probe.fn`, then dismissed by taking the first card —
      // an upgrade screen faked by un-hiding the element measures an empty container.
      // `showUpgrades` landed with this scenario, so a `--url` smoke of an older build
      // (the live site mid-rollback, an older tag) has to skip it rather than throw an
      // exception the harness would report as "the page logged an error".
      const canUpgrade = await ctx.eval('return typeof window.__probe.fn.showUpgrades === "function";');
      if (!canUpgrade) ctx.log(`${vp.name} — build predates __probe.fn.showUpgrades; upgrade screen not measured`);
      const up = !canUpgrade ? null : JSON.parse(await ctx.eval(`window.__probe.fn.showUpgrades();
        const cards = [...document.querySelectorAll('#upcards .upcard')];
        const box = cards.map(c => c.getBoundingClientRect());
        const off = box.filter(r => r.top < 0 || r.bottom > innerHeight).length;
        const hits = box.map(r => { const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                                    return el && el.closest('.upcard') ? 'card' : (el ? (el.id || el.tagName) : 'null'); });
        const reroll = document.getElementById('rerollBtn').getBoundingClientRect();
        window.__probe.fn.pickUpgrade(0);
        return JSON.stringify({ cards: cards.length, off, hits: hits.join(','),
          h: box.length ? Math.round(box[0].height) : 0, vh: innerHeight,
          rerollBottom: Math.round(reroll.bottom) });`));
      if (up) ctx.log(`${vp.name} — upgrade screen: ${up.cards} card(s) ${up.h}px tall, ${up.off} clipped, ` +
                      `centres hit ${up.hits}, REROLL ends at y=${up.rerollBottom} of ${up.vh}`);

      await ctx.eval('window.__probe.fn.gameOver(); return true;');
      await ctx.waitFor(`!document.getElementById('overCard').classList.contains('hidden')`,
                        { timeout: 10_000, label: 'the death card', poll: 100 });
      await sleep(150);
      await reachable(ctx, vp.name, '#againBtn');
      await reachable(ctx, vp.name, '#titleBtn');
      await nameRowReachable(ctx, vp, 'first-timer name row');
      await shot(ctx, `death-${vp.width}x${vp.height}`);

      // …and again once the global board lands UNDER the row. `make playtest` is
      // static, so the real rank GET 404s and this case never happens on its own —
      // `__probe.fn.renderGlobalBoard` (item 70) draws the same DOM with no network.
      // This is the half of the fix that a green run would otherwise never touch:
      // the board grows the card after the row was already revealed.
      const canBoard = await ctx.eval('return typeof window.__probe.fn.renderGlobalBoard === "function";');
      if (!canBoard) ctx.log(`${vp.name} — build predates __probe.fn.renderGlobalBoard; board-lands-late case not measured`);
      else {
        await ctx.eval(`const top = Array.from({ length: 10 }, (_, i) => (
            { name: 'PILOT' + i, score: 9000 - i * 100, wave: 12 - i }));
          window.__probe.fn.renderGlobalBoard({ top, total: 42, rank: 7 }, null, 0, 1);
          return true;`);
        await sleep(150);
        await nameRowReachable(ctx, vp, 'name row survives the board');
        await footerCovers(ctx, vp, 'death card with the board');
        await reachable(ctx, `${vp.name}, board up`, '#againBtn');
        await shot(ctx, `death-board-${vp.width}x${vp.height}`);
      }
      await ctx.eval('window.__probe.fn.returnToTitle(); return true;');
    }
  }

  // ---------------------------------------------------------------- teardown
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  await ctx.reload();   // NOT optional — see the header: `isTouch` is decided at boot
  const back = await ctx.eval('return !document.body.classList.contains("touch") && innerHeight > 600;');
  ctx.check('viewport emulation cleared', back, `innerHeight ${await ctx.eval('return innerHeight;')}`);
}

// The one thing here a human still has to judge — whether the compressed card and the
// sticky footer LOOK right — so leave the frames behind for them.
async function shot(ctx, name) {
  try {
    mkdirSync(OUT, { recursive: true });
    const s = await ctx.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `layout-${name}.png`), Buffer.from(s.data, 'base64'));
  } catch { /* a screenshot is a courtesy, never a reason to fail a run */ }
}
