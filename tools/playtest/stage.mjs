// A frozen, empty arena to put chosen enemies in (item 103): `lookdev` photographs one at
// a time on it, `mixed` samples frame time with a fixed crowd on it. Nothing here asserts.
//
// Same technique as `ab`'s LINEUP, whose comments explain it: `fixedDt = 0` freezes every
// timer while update(dt = 0) still runs each frame, and a type is forced by scripting the
// first `Math.random` rolls of `spawnEnemy` alone. LINEUP itself stays separate because it
// must stage the identical scene on two builds, down to the roll, in a single eval; this
// one is a kit a scenario calls as it goes. It uses nothing newer than `fixedDt`, so it
// also runs on an older build through `--url`.
//
// In the page it leaves `window.__stage`:
//   await spawn(kind)      a plain enemy of that kind, parked out of sight. The kinds are
//                          the six regular types plus `medic`, `mini`, `siegeMini`, `boss` and `artillery`
//   put(e, x, z, yaw)      bring it in; `clear()` parks everything again
//   hideFx()               drop the effects staging left behind
//   frames(n)              let n frozen frames pass
export const STAGE = wave => `return (async () => { const p = window.__probe;
  const NO = 0.99, YES = 0;
  p.seed = null;                       // rolls come from Math.random, scripted below (item 105)
  let s0 = 0x2f6b1d3, script = [];
  const rnd = () => { s0 = s0 + 0x6D2B79F5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  Math.random = () => (script.length && /at spawnEnemy \\(/.test(new Error().stack)) ? script.shift() : rnd();
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  const hold = () => { p.state.toSpawn = 1; p.state.spawnTimer = 1e9; p.state.pickupTimer = 1e9; p.state.betweenWaves = 0; };
  // After the angle: isShooter, isExploder, isWasp, isBulwark, isSplitter (each short-circuits
  // the rest), the chaser's hue, then the elite roll.
  const ROLLS = { chaser: [NO, NO, NO, NO, NO, 0.2, NO], shooter: [YES, NO], exploder: [NO, YES, NO], wasp: [NO, NO, YES, NO],
                  bulwark: [NO, NO, NO, YES, NO], splitter: [NO, NO, NO, NO, YES, NO] };
  let parked = 0;
  // Behind the camera: every caller looks toward -z from z < 50.
  const park = e => { e.mesh.visible = false; e.mesh.position.x = -55 + (parked % 14) * 8; e.mesh.position.z = 64 - Math.floor(parked++ / 14) * 4; return e; };
  // A brood arrives in twos and threes: keep one, kill the rest. Live siblings would count
  // toward the artillery's mini cap and silently skip a later siege deployment.
  const only = brood => { for (const e of brood.slice(1)) p.fn.damageEnemy(e, 1e9, null, false, null, 0, 'HARNESS'); hold(); return park(brood[0]); };
  // Frozen time never expires an effect, so the kills staging makes (a mini comes out of a
  // dead splitter) would stay in every later frame, drawn and priced. So would the corpses.
  const hideFx = () => { for (const k of ['particles', 'gibs', 'dmgNumbers', 'shockRings', 'flashes', 'tracers', 'trailSegs', 'pickups', 'dying'])
    for (const f of p.live[k] || []) { const o = f.mesh || f.sprite || f.group || f.root || f; if (o.isObject3D) o.visible = false;
      else f.life = 0; } };   // a particle is a record, not a mesh: the next frame retires it
  const S = window.__stage = {
    hideFx,
    frames, hold,
    async spawn(kind) {
      if (kind === 'mini') {
        const had = new Set(p.enemies), doomed = await S.spawn('splitter');
        p.fn.damageEnemy(doomed, 1e9, null, false, null, 0, 'HARNESS');
        return only(p.enemies.filter(e => e.mini && !had.has(e)));
      }
      if (kind === 'siegeMini') {
        const had = new Set(p.enemies), art = p.enemies.find(e => e.bossKind === 'artillery');
        art.miniCD = 0; await frames(2); art.miniCD = 1e9;
        return only(p.enemies.filter(e => e.siege && !had.has(e)));
      }
      if (kind === 'boss' || kind === 'artillery') {
        const had = new Set(p.enemies);
        p.fn.startWave(kind === 'boss' ? 5 : 10); hold(); p.state.mutator = null;
        const e = p.enemies.find(e => e.type === 'boss' && !had.has(e));
        e.fireCD = 1e9; e.miniCD = 1e9; e.introT = 0; p.state.shake = 0; p.state.slowmo = 0;
        await frames(1);
        return park(e);
      }
      script = [0.5, ...(ROLLS[kind] || [])];
      // A medic is not rolled: it owns a place in the queue (item 44). At most two can be alive.
      p.state.medicAt = kind === 'medic' ? [2] : [];
      p.state.toSpawn = 2; p.state.spawnTimer = 0;
      await frames(1);
      script = []; hold();
      const e = p.enemies[p.enemies.length - 1];
      if (e.type !== kind) throw new Error('staged ' + e.type + ' for ' + kind + ': spawnEnemy rolls in a new order');
      return park(e);
    },
    put(e, x, z, yaw = 0) { e.mesh.visible = true; e.mesh.position.x = x; e.mesh.position.z = z; e.mesh.rotation.y = yaw; return e; },
    clear() { parked = 0; p.enemies.forEach(park); },
  };
  document.getElementById('startBtn').click();
  p.fixedDt = 0; hold(); p.driven = true; p.turbo = 1;
  p.player.maxHp = 1e7; p.player.hp = 1e7;
  await frames(1);
  p.fn.startWave(${wave}); hold(); p.state.mutator = null;
  for (const e of p.enemies) { e.fireCD = 1e9; e.miniCD = 1e9; e.introT = 0; e.bwT = 1e9; park(e); }
  await frames(1);
  p.fn.resetEnv(); p.state.time = 30; p.state.shake = 0;
  return p.enemies.length;
  })();`;
