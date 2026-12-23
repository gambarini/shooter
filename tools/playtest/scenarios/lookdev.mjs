// Close-up photographs of one enemy type, for judging a model by eye (item 102). Opt-in,
// asserts nothing: a model's readability is the human half of verification, and this only
// makes the pictures the same every time so two versions of the art can be compared.
//
//   make playtest ARGS="--scenario lookdev"     → .playtest/lookdev-*.png
//
// It stages `ab`'s enemy lineup (every type in a fixed, frozen state) rather than a scene
// of its own, so a new model is photographed in the same light, on the same floor and
// among the same neighbours it is A/B'd in. The sim is frozen with `fixedDt = 0`, which
// still runs update(dt = 0) every frame: a chaser keeps facing the camera and holds its
// `move` pose exactly as it would mid-run.
//
// Views are camera spots relative to the subject, at the distances a player meets it: the
// first shot of a wave (~14 m), the dodge (~6 m), and side-on, which is the one view in
// which a part pointing at the player is NOT foreshortened, so a model that only reads
// side-on reads nowhere in play. The last shot holds the attack clip at its widest.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINEUP } from './ab.mjs';

const OUT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), '.playtest');

// The lineup's plain chaser stands at (-12, 32), its flashed twin at (-8, 32).
const SUBJECT = [-12, 1.7, 32];
const VIEWS = [
  { name: 'chaser-front-14m', at: [-12, 46] },
  { name: 'chaser-front-6m',  at: [-12, 38] },
  { name: 'chaser-quarter-6m', at: [-16.5, 36] },
  { name: 'chaser-attack-6m', at: [-12, 38], attack: 0.22 },   // last: it freezes the pose
];

export default async function lookdev(ctx) {
  await ctx.eval(LINEUP, { awaitPromise: true });
  await ctx.eval(`document.querySelectorAll('#bossCard, #combo, #tip').forEach(e => e.style.visibility = 'hidden');
    return true;`);
  mkdirSync(OUT, { recursive: true });
  for (const v of VIEWS) {
    await ctx.eval(`const p = window.__probe;
      p.player.pos.x = ${v.at[0]}; p.player.pos.z = ${v.at[1]}; p.player.vel.set(0, 0, 0);
      p.lookAt(${SUBJECT.join(', ')});
      if (${v.attack ?? 0}) {   // hold this far into the attack clip; play is stubbed so update() can't re-pose it
        const e = p.enemies.find(e => e.type === 'chaser' && Math.abs(e.mesh.position.x - ${SUBJECT[0]}) < 1.5);
        e.vis.setState('attack', ${v.attack ?? 0}); e.vis.play = () => {};
      }
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));`,
      { awaitPromise: true });
    const s = await ctx.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `lookdev-${v.name}.png`), Buffer.from(s.data, 'base64'));
  }
  ctx.check('lookdev: photographed the chaser', true, `${VIEWS.length} views → .playtest/lookdev-*.png`);
}
