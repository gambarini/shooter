# NEON STRIKE — project guide

Single-file 3D arena wave shooter. All code lives in `index.html` (CSS → HUD markup → one
`<script type="module">` using three.js from the unpkg CDN). No build step and no runtime
dependencies. The game has no unit tests — it is verified by `make playtest` (automated
browser run, item 58) plus playing it. The only unit-tested code is the leaderboard
backend's pure core (`lib/leaderboard-core.mjs`), covered by
`lib/leaderboard-core.test.mjs` under plain `node --test` (see `make test` below).

## Where each instruction lives

Every instruction has exactly ONE owner. The other surfaces point at the owner instead of
paraphrasing it — a paraphrase is the thing that drifts (item 58 updated three surfaces and
missed the fourth; item 60 needed a whole extra commit to repair a cross-reference).

| Topic | Owner |
| --- | --- |
| The roadmap loop, close-out, draining the two queues | **this file** |
| Code conventions, the point-light budget, `resetGame` rules | **this file** |
| Run / verify commands and the human half of verification | **this file** |
| Notion addresses (HQ, Roadmap, Session Log, data source IDs) | **this file** |
| *What* to build: item specs, phase order, dependencies, Session Log entry format, `Spot-checks owed` semantics | **the Notion HQ page** |
| `/roadmap-item` modes, the fan-out topology, the two workflow invocations | **`.claude/skills/roadmap-item/SKILL.md`** |
| The playtest harness: what it runs, how long it takes, what it checks, its options, how to extend it | **`tools/playtest/README.md`** |
| *Why* each `make` recipe is written the way it is (the staging, the copies, the explicit filename), and what the internal targets (`schema`) do | **the `Makefile` comments** |
| The outward-facing pitch: what the game is, its controls, and getting it running for the first time | **`README.md`** |

Notion owns *what to build*; the repo owns *how to work*.

**A process change is a one-file edit.** If a change makes you edit two owners, the split
above is wrong — fix the split rather than writing the sentence twice.

## Run / verify

- `make serve` → http://localhost:8000 — fastest way to just play: static only, so
  `/api/scores` 404s and the board shows OFFLINE. `open index.html` works too, but pointer
  lock is more reliable over http.
- `make dev` → http://localhost:8788 — the full stack: the leaderboard Function against a
  real local D1, and the `_headers` CSP actually applied. Use this whenever a change touches
  `functions/` or `lib/`.
- `make test` → the leaderboard core's unit tests. Required whenever a change touches
  `lib/` or `functions/`, and it must stay green regardless: CI runs this same command as a
  deploy gate.
- `make playtest` → the unattended browser playtest. Required after any change to
  `index.html`.

### The automated half — `make playtest`

**`tools/playtest/README.md` owns the harness** — what it runs, how long it takes, what it
asserts, every option, and how to extend it. Nothing about it is described here; this file
says only *when* the run is required (the bullet above) and why its verdict is not the whole
verdict (below). Read the README before touching the rig, and if the harness cannot check
what your item needs, extend it — never hand-roll a script beside it.

### The human half — still required

`make playtest` passing is not "verified": a green run judges nothing aesthetic, and it
cannot reach the paths below.

1. **Play it**: start a run → 3+ waves → die or restart → 1+ more wave. Test a fresh run
   **AND** a restart — most state-leak bugs only show on the second run.
2. **Feel is not automatable**: recoil weight, audio pitch, bloom intensity, readability,
   whether a warning gives fair reaction time. Automation confirms presence, never
   intensity — these always get a user playtest as the final word.
3. **Pointer lock is automation-blind**: alt-tab, click-to-relock, firing through a real
   lock, and Esc while the browser holds one (it takes the key and the lost lock pauses).
   The Escape and P keys themselves are covered by `make playtest`.
4. **Verify visuals with screenshots**, several compass directions for world-scale changes.
5. **Write down what you could not check** in the Session Log entry's `Spot-checks owed`
   property — not only in the prose body.

## Deploy

Cloudflare Pages, Direct Upload, driven entirely by `.github/workflows/deploy.yml` on
pushes to `main` — never from Cloudflare's dashboard (the project is deliberately not
git-connected, and that choice is a one-way door). `_headers` carries the security/cache
headers; `wrangler.toml` carries the D1 binding. Live: https://neon-strike-7b6.pages.dev/

## Roadmap workflow (the progressive loop)

**The roadmap/plan is managed in NOTION, not in this repo.** The Notion HQ page is the
single source of truth for *what* to build; `PLAN.md` is only a stub pointing there. Read
AND update the plan via the Notion MCP tools (`mcp__notion__*`). If the Notion MCP server is
not connected, stop and ask the user to connect it (`/mcp`) — do not fall back to editing
PLAN.md.

- HQ page (item specs' home, phase order, Session Log format):
  https://app.notion.com/p/39b2711a768d819cbb8de2a85019926b
- Roadmap database (one row per item, spec in the row's page):
  https://app.notion.com/p/368c46f62b7d45918ce31e9042a9e4c0
  — data source `collection://2bab5b91-2cad-44b1-8aa3-2f820594f0c4`
- Session Log database (one entry per session):
  https://app.notion.com/p/112e601ffa444653a30a0b178a3e7315
  — data source `collection://8d944ded-d820-4bde-9cdd-e9b83c5349b6`

Each session does exactly ONE item:

1. **Pick**: first check nothing is already `wip` — if something is, resume that instead of
   starting a new one. Otherwise query the Roadmap data source and take the first `todo`
   item in `#` order, unless the user names one:

   ```sql
   SELECT * FROM "collection://2bab5b91-2cad-44b1-8aa3-2f820594f0c4"
   WHERE Status = 'todo' ORDER BY "#" ASC LIMIT 5
   ```

   Respect the dependencies in the HQ page's "Suggested order".
2. **Claim**: set the item's Status to `wip` in the Roadmap database.
3. **Read first**: the item's row page (spec), the "Code conventions" section below, and the
   functions named in the item's "Hook points" — before writing any code.
4. **Implement**: stay within the item's scope. If you discover a bug or an improvement
   outside scope, don't fix it now — write it down, and file it as its own Roadmap row at
   close-out (step 6). Noting it only in Session Log prose is not enough: that queue is
   write-only and nothing ever reads it back (the minimap heading bug was re-noted in items
   49, 50 and 51 without ever becoming a task).
5. **Verify**: exercise every "Done when" criterion of the item, plus the automated and
   human halves under "Run / verify" above.
6. **Close out**, in this order:
   - Commit the code: `PLAN item N: <short description>`.
   - Tag the commit `vMAJOR.MINOR.PATCH` (annotated: `git tag -a v0.x.0 -m "..."`) and
     `git push --tags` — a shipped feature bumps MINOR, a bugfix bumps PATCH, staying in
     `v0.x` pre-1.0. This is the version the live site's badge self-reports (see item 35).
     Commit first, because this step and the next need the hash.
   - Set the item's Status to `done` and fill its `Commit hash` property with the short
     hash. (The `Commit` column is a read-only formula that renders the hash as a clickable
     GitHub commit link — don't write to it.)
   - Create a Session Log entry in Notion (format on the HQ page): what landed, tuning
     values chosen, anything the next session should know.
   - **Drain both queues — the session is not closed until they are empty:**
     - Every out-of-scope finding from step 4 becomes a new `todo` row in the Roadmap
       database, in this same session. Title, `Goal` and a one-line spec is enough — the
       point is that it exists, not that it is fully specced. Small related fixes may
       share one "bug sweep" row rather than one row each. If you decide not to file
       something, the Session Log entry must say "declined, because …". Silence is not an
       option.
     - Every check automation could not make goes in the Session Log entry's
       `Spot-checks owed` property, not only in the prose body. A later session that makes
       the check writes the verdict into that property or clears it; if the list is big
       enough to need setup, file it as its own Roadmap row instead (see item 62).
   - If the item changed the *process* rather than the game, check the diff touched exactly
     one of the owners in "Where each instruction lives". Two owners for one process change
     means the split is wrong — fix the split, don't write the sentence twice.

One item = one commit. Don't batch items; the point is each change is playable and
revertable on its own.

The six steps above are the whole loop, and running them by hand in one session is always a
valid way to work. `/roadmap-item` is the same loop packaged as a skill — solo by default,
with an optional `fanout` mode that brackets the edit with read-only recon and review agent
fan-outs. `.claude/skills/roadmap-item/SKILL.md` owns the modes and what each one runs.

## Code conventions (read before any item)

- **Anchors are function names, not line numbers** — lines shift as items land. Key
  anchors: `fireWeapon`, `damageEnemy`, `killEnemy`, `damagePlayer`, `spawnEnemy`,
  `spawnBoss`, `update(dt)` (main per-frame logic), `startWave`, `showUpgrades` /
  `pickUpgrade`, `resetGame` (must reset ALL new state), `collectPickup`, `explodeRocket`.
- **Point lights are a hard budget** (2026-07-09 perf fix): every `PointLight` multiplies
  the fragment cost of ALL lit materials scene-wide — per-entity lights tanked wave 13+ to
  ~6 FPS. Never attach lights to anything that scales with wave or entity count (enemies,
  shots, barrels…); bounded singletons (boss, nova, laser sweep) are fine. Emissive
  material plus a basic-material core mesh gives the neon glow without lights.
- **Pooling**: particles and tracers are pooled (`particlePool`, `tracerPool`). Anything
  spawned per-hit/per-kill/per-frame MUST pool the same way — no allocation inside
  `update(dt)`.
- **Disposal**: anything removed from the scene disposes its geometry/material unless
  shared (see `disposeEnemy`, `SHARED_ENEMY_GEO`). New entity types need the same
  treatment. A geometry or texture that is *shared* — created once at module load and
  outliving the objects that use it — also goes in `__probe.gpuShared`, which is what the
  playtest's GPU-leak check reads to tell "shared" apart from "leaked".
- **`resetGame` is the leak gate**: everything added to the scene per-run is cleared there,
  and new per-run state lives on `state` or `mods` and resets there too.
- **Run modifiers**: per-run upgrade state lives in the `mods` object (`baseMods()`), reset
  each run. New upgrade effects add a field to `baseMods()` and read it where relevant.
- **State flags**: `state.running / paused / choosing` gate `update`. `state.stats` feeds
  the death screen.
- **Audio** is synthesized via the `sfx` object (`beep`/`noiseBurst`) — never audio files.
- **HUD**: DOM elements are referenced via the `ui` object; transient text uses
  `flashCombo` (center, big) and `flashTip` (below crosshair, small).
- **Enemy looks go through `e.vis`** (item 101): an enemy's materials, scales, parts and
  orientation belong to its `ENEMY_VISUALS` factory and the `EnemyVisual` state tables.
  Game code moves `e.mesh` (the visual's root) and calls `flash` / `setState` / `tint` /
  `idle` — it never writes `e.vis.body.material` or a scale itself.
- **glTF assets** (item 102) — what a model file must be. The loading half is the "glTF
  models" block in `index.html`; the build is `make models` (a Blender script under
  `tools/models/`, then `gltf-transform quantize`).
  - glTF 2.0 binary, +Y up, 1 unit = 1 m, transforms applied, origin where the code puts the
    enemy today (its centre, not its feet), front facing +Z (Blender's -Y).
  - Material **names** are slots, replaced on load by the game's own materials: `hull` (the
    lit, flashing, elite-tinted shell), `core`, `glow`, and for the bulwark's shield `plate`
    and `plate_glow`. Every mesh uses one of them. No textures or images: GLTFLoader
    turns them into `blob:` URLs, which the CSP refuses.
  - Clips named after states — `idle`, `move`, `windup`, `attack`, `stagger`, `death`, and a
    boss's `intro` — a type authors the ones it has. Every type has a `death`,
    played over its `deathT` in `MODEL_LOOK` after the enemy itself is gone. The game scrubs
    clips by its own clocks, never free-plays them. Clips own every part's transform; code writes only the root's and the materials.
    Rigid-part (node) animation, no skinning, for anything that is not a boss.
  - ~1–3k tris in 3–5 meshes: every mesh is a draw call per enemy (a boss, being alone, may
    spend about a dozen). No lights or
    cameras (stripped on load regardless: the point-light budget).
  - Plain `.glb` plus `KHR_mesh_quantization` only. Draco, Meshopt and KTX2 need wasm and
    workers, which is a CSP change.
  - The hitbox is not the art: hits and crits land on invisible proxies with the
    primitive's geometry, so a model cannot move a gameplay number.
  - Files are `assets/<type>.v<N>.glb` and cached immutable. A shipped name is **never**
    overwritten: new art is a new `vN+1` file plus the one URL in `MODEL_URL`.
- **New enemy types**: add to the minimap colors, verify `disposeEnemy` covers their
  children, and confirm they respect `collideArena` (or deliberately don't, like WASP).
- **New upgrades**: add to `UPGRADES` with a rarity, and verify they reset via `baseMods()`.
- **New abilities/keys** need a touch-control counterpart (see the `#touch` block) or an
  explicit keyboard-only note in the Session Log.
- **Recurring defects**: check a diff against each of these. Every one shipped, or nearly did.
  The bold tag is the review lens that owns it. When a review turns up a new class, add it
  here; nothing else keeps a copy.
  - **[state-leak]** Is anything drawn from state rewritten only on an event? It goes stale
    when the state changes without that event. Repaint it wherever the state changes.
  - **[state-leak]** Does another feature already write this DOM slot (`#combo`,
    `#pickuptip`, the toast)? Its next write wipes yours. Take a free slot or give it its own.
  - **[state-leak]** Is a button's effect held (a charge, a beam)? It goes through
    `releaseTrigger()`, or it survives a pause, a swap or a death.
  - **[perf]** Is a decay a constant per frame (`x *= 0.86`)? It must be `Math.exp(-k * dt)`,
    or it runs at the refresh rate.
  - **[perf]** Does a full pool `return` without drawing? It must recycle its oldest entry.
    The exception is sparks, which may be cut short.
  - **[perf]** Can an effect's lifetime end before its motion does? Derive the lifetime from
    the motion (`spawnGibs` solves the drop) instead of picking a constant.
  - **[conventions]** Is a colour channel written as a literal in an update path (`setRGB(0, …)`)?
    It drops that channel from every palette but the one it was written for.
  - **[conventions]** Must two colours match exactly? `new THREE.Color(0xhex)` is converted to
    linear and `setRGB(r, g, b)` is not, so the same colour written both ways differs.
  - **[conventions]** Does a new mesh both fade and write depth? Give it a `renderOrder` above
    the floor effects (scorch 2, shock ring 3, gibs 4), or it punches a hole in them.
  - **[conventions]** Does code reachable from `animate()` read a module-level `const` declared
    below the first `animate()` call? That throws at boot and shows the OFFLINE card.
- Keep the neon aesthetic: cyan `#00f0ff`, hot pink `#ff2e88`, emissive glow everywhere.
