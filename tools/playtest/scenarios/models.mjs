// Every enemy model follows its state machine, and a pooled one forgets how it died (item
// 103). Two failures nothing else in the rig can see, because both still draw an enemy:
//
// - a clip that is not the state's — a renamed state, a missed call — leaves the enemy
//   moving through a telegraph the player has to read;
// - a slot returned mid-fuse, mid-dive or mid-stagger hands its white glow, its rotation or
//   its dark open shield to the next spawn of that type, only from the second one on.
//
// Staged frozen (stage.mjs): write the state machine's own fields, let update(dt = 0) run,
// and read which clip holds the weight. Then kill it in that state and compare the next
// spawn that wears the same slot against how a fresh one looked.

import { STAGE } from '../stage.mjs';

// kind, state, the fields, the clip that must hold the pose
const STATES = [
  ['chaser', 'pursuit', '', 'move'], ['chaser', 'contact', 'e._cool = p.state.time - 0.2;', 'attack'],
  ['shooter', 'pursuit', '', 'move'], ['shooter', 'charge', 'e.fireCD = 0.1;', 'windup'], ['shooter', 'recoil', 'e._shot = p.state.time - 0.1;', 'attack'],
  ['exploder', 'pursuit', '', 'move'], ['exploder', 'fuse', 'e.fuse = 0.1;', 'windup'],
  ['wasp', 'orbit', '', 'move'], ['wasp', 'telegraph', `e.waspState = 'telegraph'; e.waspT = 0.1;`, 'windup'],
  ['wasp', 'dive', `e.waspState = 'dive'; e.waspT = 1; e.diveDir.set(0.6, -0.8, 0); e.vis.setState('dive', e.diveDir);`, 'attack'],
  ['bulwark', 'walk', '', 'move'], ['bulwark', 'windup', `e.bwState = 'windup'; e.bwT = 0.2;`, 'windup'],
  ['bulwark', 'charge', `e.bwState = 'charge'; e.bwT = 0.5;`, 'attack'],
  ['bulwark', 'stagger', `e.bwState = 'stagger'; e.bwT = 0.7; e.shieldUp = false;`, 'stagger'],
  ['splitter', 'pursuit', '', 'move'], ['splitter', 'contact', 'e._cool = p.state.time - 0.2;', 'attack'],
  ['mini', 'pursuit', '', 'move'], ['mini', 'contact', 'e._cool = p.state.time - 0.2;', 'attack'],
  ['siegeMini', 'pursuit', '', 'move'], ['siegeMini', 'contact', 'e._cool = p.state.time - 0.2;', 'attack'],
  ['medic', 'alone', 'for (const o of p.enemies) if (o !== e) o.mesh.position.z = 69; e.mesh.position.z = 20;', 'move'],
  ['medic', 'reviving', `return S.spawn('chaser').then(c => { c.mesh.position.copy(e.mesh.position); p.fn.damageEnemy(c, 1e9, null, false, null, 0, 'HARNESS'); S.hold(); });`, 'attack'],
  // The bosses last: each one spawned here re-enters a boss wave (item 104).
  ['boss', 'approach', '', 'idle'], ['boss', 'intro', 'e.introT = 0.25;', 'intro'], ['boss', 'windup', 'e.fireCD = 0.1;', 'windup'],
  ['boss', 'recoil', 'e._shot = p.state.time - 0.1;', 'attack'], ['boss', 'stagger', 'e.staggerT = 0.5; e.phase = 2; e.vis.tint(0xffffff);', 'stagger'],
  ['boss', 'enraged', `e.phase = 2; e.vis.tint(0xff2020); e.vis.setState('enraged');`, 'idle'],
  ['artillery', 'standoff', '', 'idle'], ['artillery', 'intro', 'e.introT = 0.25;', 'intro'], ['artillery', 'windup', 'e.fireCD = 0.1;', 'windup'],
  ['artillery', 'out of range', 'e.fireCD = -1; e.mesh.position.z = p.player.pos.z - 50;', 'idle'],
  ['artillery', 'volley', 'e.volleyT = 0.2;', 'attack'], ['artillery', 'stagger', 'e.staggerT = 0.5; e.phase = 2; e.vis.tint(0xffffff);', 'stagger'],
];

export default async function models(ctx) {
  await ctx.eval(STAGE(10), { awaitPromise: true });
  // One eval per type, not one for the lot: a CDP call has 30 s, and the death clips
  // need real frames, which a loaded machine hands out slowly.
  const rows = [];
  for (const type of new Set(STATES.map(s => s[0]))) rows.push(...await ctx.eval(`return (async () => { const p = window.__probe, S = window.__stage, out = [];
    p.player.pos.x = 0; p.player.pos.z = 46;
    // Everything a slot can carry over, read at the moment of spawning. The hue is a roll
    // (scripted, so constant) and the yaw is the game's to set.
    const look = v => { const m = v.body.material, t = [];
      v.root.traverse(o => { if (o !== v.root) t.push(...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()); });
      return JSON.stringify([m.emissive.getHex(), m.emissiveIntensity, v.core.material.color.getHex(), v.glow.color.getHex(),
        v.plate && v.plate.emissiveIntensity, v.plateGlow && v.plateGlow.color.getHex(), v.root.scale.x, v.crit.scale.x, v.light && v.light.intensity,
        ...t.map(x => Math.round(x * 1e4) / 1e4 + 0)]); };
    const fresh = {};
    // Spelled out as functions, not built with new Function: the deployed CSP has no unsafe-eval.
    const states = [${STATES.filter(s => s[0] === type).map(([kind, state, set, clip]) =>
      `['${kind}', '${state}', (p, e) => { ${set} }, '${clip}']`).join(',\n      ')}];
    for (const [kind, state, set, clip] of states) {
      S.clear();
      const e = await S.spawn(kind), v = e.vis, hue = v.hue;   // the spawn's hue: an enrage repaints it
      v.reuse(hue, v.base);   // the spawn frame has already run one update: read the slot as handed out
      fresh[kind] ??= look(v);
      S.put(e, 0, 32);
      await set(p, e);
      await S.frames(3);
      const held = Object.keys(v.clips).filter(k => v.clips[k].getEffectiveWeight() > 0).join('+');
      p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); S.hold();
      // It holds its slot through its death clip. Let real frames run it out, and see it did.
      const slot = p.pools[kind + 'VisPool'];
      p.fixedDt = 0.05; await S.frames(4);
      let died = p.live.dying.includes(v) && !slot.includes(v) && v.clips.death.getEffectiveWeight() === 1 && !p.enemies.includes(e);
      await S.frames(24); p.fixedDt = 0;
      died = died && !p.live.dying.length;
      // Exactly once: a slot handed back twice would dress two live enemies in one model.
      const back = slot.filter(x => x === v).length === 1 && !p.live[kind + 'Vis'].includes(v);
      v.reuse(hue, v.base);   // what the next acquire does to this very slot
      out.push({ id: kind + '.' + state, clip, held, died, back, clean: look(v) === fresh[kind] });
    }
    return out;
  })();`, { awaitPromise: true }));
  const list = bad => bad.map(r => `${r.id}: ${r.held}`).join(', ');
  const wrong = rows.filter(r => r.held !== r.clip), lost = rows.filter(r => !r.back), dirty = rows.filter(r => !r.clean);
  ctx.check('models: every state is posed by its own clip', !wrong.length, wrong.length ? list(wrong) : `${rows.length} states over ${new Set(STATES.map(s => s[0])).size} types`);
  const undead = rows.filter(r => !r.died);
  ctx.check('models: a kill in any state plays the death clip, then lets go', !undead.length, list(undead));
  ctx.check('models: a kill in any state returns the slot to its pool, once', !lost.length, list(lost));
  ctx.check('models: a reused slot carries nothing over from how it died', !dirty.length, list(dirty));
}
