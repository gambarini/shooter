// Close-up photographs of every enemy model, for judging the art by eye (items 102, 103).
// Opt-in, asserts nothing about the look: readability is the human half of verification,
// and this only makes the pictures the same every time so two versions can be compared.
//
//   make playtest ARGS="--scenario lookdev"     → .playtest/lookdev-<type>-<state>.png
//
// One enemy at a time on a frozen stage (stage.mjs), in the states a player has to read, at
// the distances they are met: ~14 m (first sight) and ~6 m (the dodge). `set` puts the
// subject into its state by writing the state machine's own fields, exactly as update(dt)
// would find them, so what is photographed is what the game draws. The HUD is hidden and
// the frame is cropped to the subject.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGE } from '../stage.mjs';

const OUT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), '.playtest');
const AT = [0, 30];
const bite = 'e._cool = p.state.time - 0.16;';
// kind, state, what `set` writes, and optionally the distance and the subject's yaw.
const SHOTS = [
  ['chaser', 'far', '', 14], ['chaser', 'move', ''], ['chaser', 'attack', bite],
  ['shooter', 'far', '', 14], ['shooter', 'move', ''], ['shooter', 'charge-half', 'e.fireCD = 0.2;'], ['shooter', 'charge-full', 'e.fireCD = 0.01;'],
  ['shooter', 'recoil', 'e._shot = p.state.time - 0.06;'], ['shooter', 'flash', 'e.damageTimer = 0.1;'],
  ['exploder', 'far', '', 14], ['exploder', 'move', ''], ['exploder', 'fuse-lit', 'e.fuse = 0.45;'], ['exploder', 'fuse-late', 'e.fuse = 0.1;'],
  ['wasp', 'far', 'y = 7;', 14], ['wasp', 'orbit', 'y = 3.4;'], ['wasp', 'telegraph', `y = 3.4; e.waspState = 'telegraph'; e.waspT = 0.1;`],
  ['wasp', 'dive', `y = 4; e.waspState = 'dive'; e.waspT = 1; e.diveDir.set(0, 1.0 - 4, 6).normalize(); e.vis.setState('dive', e.diveDir);`],
  ['bulwark', 'far', '', 14], ['bulwark', 'walk', ''], ['bulwark', 'block', 'e._plateFlash = 0.075;'], ['bulwark', 'windup', `e.bwState = 'windup'; e.bwT = 0.3;`],
  ['bulwark', 'charge', `e.bwState = 'charge'; e.bwT = 0.5;`], ['bulwark', 'stagger', `e.bwState = 'stagger'; e.bwT = 0.7; e.shieldUp = false;`],
  ['bulwark', 'back', '', 6, Math.PI], ['bulwark', 'side', '', 6, Math.PI / 2],
  ['splitter', 'far', '', 14], ['splitter', 'move', 'e.bob = 0.01;'], ['splitter', 'open', 'e.bob = 1.8;'], ['splitter', 'attack', bite],
  ['mini', 'far', '', 14], ['mini', 'move', ''], ['mini', 'attack', bite],
  ['siegeMini', 'far', '', 14], ['siegeMini', 'move', ''], ['siegeMini', 'attack', bite],
  // Item 107: every grunt's death clip, at the pop, the break-up and the shrink.
  ['medic', 'far', '', 14], ['medic', 'move', ''], ['medic', 'revive', `const b = p.enemies.find(o => o.type === 'bulwark'); S.put(b, 3.4, e.mesh.position.z - 1); p.fn.damageEnemy(b, 1e9, null, false, null, 0, 'HARNESS'); if (e.revive) e.revive.t = 1.8;`, 9],
  ...['chaser', 'shooter', 'exploder', 'wasp', 'bulwark', 'splitter', 'mini', 'siegeMini', 'medic'].flatMap(k => [0.08, 0.35, 0.65].map(p =>
    [k, `death-${p * 100}`, `${k === 'wasp' ? 'y = 3.4; ' : ''}e.vis.setState('death', ${p});`, 6, 0, true])),
  ...['boss', 'artillery'].flatMap(k => [
    [k, 'far', '', 30], [k, 'idle', '', 14], [k, 'intro', 'e.introT = 0.24;', 14],
    [k, 'windup-half', 'e.fireCD = 0.25;', 14], [k, 'windup-full', 'e.fireCD = 0.01;', 14],
    [k, 'attack', k === 'boss' ? 'e._shot = p.state.time - 0.09;' : 'e.volleyT = 0.28;', 14],
    [k, 'flash', 'e.damageTimer = 0.1;', 14],
    [k, 'stagger', 'e.phase = 2; e.vis.tint(0xffffff); e.staggerT = 0.7;', 14],
    [k, 'stagger-end', 'e.phase = 2; e.vis.tint(0xffffff); e.staggerT = 0.17;', 14],
    [k, 'enraged', `e.phase = 2; e.vis.tint(${k === 'boss' ? '0xff2020' : '0xff4d00'}); e.vis.setState('enraged');`, 14],
    [k, 'death-early', `e.vis.setState('death', 0.2);`, 14, 0, true], [k, 'death-mid', `e.vis.setState('death', 0.5);`, 14, 0, true],
  ]),
];

export default async function lookdev(ctx) {
  await ctx.eval(STAGE(10), { awaitPromise: true });   // wave 10: the artillery is what deploys a siege mini
  await ctx.eval(`const c = document.querySelector('canvas');
    document.querySelectorAll('body > *').forEach(e => { if (e !== c && !e.contains(c)) e.style.visibility = 'hidden'; });
    window.__probe.camera.children.forEach(o => { o.visible = false; });   // the viewmodel
    return true;`);
  const vp = await ctx.eval('return { w: innerWidth, h: innerHeight };');
  mkdirSync(OUT, { recursive: true });
  const subject = {};
  for (const [kind, state, set, dist = 6, yaw = 0, dead = false] of SHOTS) {
    subject[kind] ??= await ctx.eval(`return (async () => {
      (window.__subjects ??= {})['${kind}'] = await window.__stage.spawn('${kind}'); return true; })();`, { awaitPromise: true });
    await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage, e = window.__subjects['${kind}'];
      // A death shot takes its subject out of the enemy list, or update(dt) would pose it alive again.
      for (const o of Object.values(window.__subjects)) if (!p.enemies.includes(o)) p.enemies.push(o);
      S.clear(); S.hideFx();
      Object.assign(e, { fuse: -1, fireCD: 5, damageTimer: 0, _cool: undefined, _shot: undefined, _plateFlash: 0, bob: 0.9, staggerT: 0, volleyT: 0, introT: 0,
                         waspState: 'orbit', waspT: 5, bwState: 'walk', bwT: 5, shieldUp: e.type === 'bulwark' });
      e.vis.reuse(e.color, e.vis.base);   // a death shot leaves its look on the slot
      let y = 1.7;
      S.put(e, ${AT[0]}, ${AT[1]}, ${yaw});
      p.player.pos.x = ${AT[0]}; p.player.pos.z = ${AT[1]} + ${dist}; p.player.vel.set(0, 0, 0); p.state.shake = 0;
      ${set}
      if (e.type === 'wasp') e.mesh.position.y = y;
      await S.frames(2);
      p.lookAt(e.mesh.position.x, e.mesh.position.y, e.mesh.position.z);
      await S.frames(3);
      ${dead ? `p.enemies.splice(p.enemies.indexOf(e), 1); ${set} await S.frames(2);` : ''}
      return true; })();`, { awaitPromise: true });
    const side = Math.round(vp.h * (dist > 10 ? 0.45 : 0.7));
    const s = await ctx.send('Page.captureScreenshot', { format: 'png',
      clip: { x: (vp.w - side) / 2, y: (vp.h - side) / 2, width: side, height: side, scale: 420 / side } });
    writeFileSync(join(OUT, `lookdev-${kind}-${state}.png`), Buffer.from(s.data, 'base64'));
  }
  ctx.check('lookdev: photographed every enemy model', true, `${SHOTS.length} views → .playtest/lookdev-*.png`);
}
