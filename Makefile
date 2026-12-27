.PHONY: serve dev schema test playtest models

# These comments explain ONLY why each recipe is written the way it is — the
# staging, the copies, the explicit filename. What each target gives you and when
# to run it is CLAUDE.md's "Run / verify" — point there, never restate it here.

serve:
	@echo "NEON STRIKE → http://localhost:8000  (Ctrl+C to stop)"
	@python3 -m http.server 8000

# Needs no Cloudflare account beyond the one-time `npx wrangler login`; the D1 it
# talks to is local SQLite under .wrangler/state, so nothing here touches network.
#
# dist/ is staged by hand here, mirroring what .github/workflows/deploy.yml stages
# for the real deploy. Offline the version badge is irrelevant, so index.html is a
# plain copy rather than a version-stamped one.
#
# _headers MUST be copied in: wrangler only applies it from INSIDE the served
# directory (same reason the deploy workflow does `cp _headers dist/`), so
# deleting this line drops the CSP from the local run.
#
# assets/*.glb is copied for the same reason: the game fetches its models from /assets/ at
# boot, and the deploy workflow stages the identical set — keep the two copy lines in step.
dev: schema
	@mkdir -p dist/assets && cp index.html _headers dist/ && cp assets/*.glb dist/assets/
	@echo "NEON STRIKE + leaderboard → http://localhost:8788  (Ctrl+C to stop)"
	@npx wrangler pages dev

# Apply the leaderboard schema to the LOCAL D1. Idempotent (every statement is
# IF NOT EXISTS), so `make dev` runs it every time.
schema:
	@npx wrangler d1 execute neon-strike --local --file=./schema.sql >/dev/null
	@echo "local D1 schema applied"

# The filename is named explicitly on purpose: pointed at a directory, `node
# --test` exits 0 with "no tests found", so a renamed or deleted test file would
# pass silently instead of failing.
test:
	@node --test lib/leaderboard-core.test.mjs

# Unattended browser playtest (roadmap item 58). tools/playtest/README.md owns
# what it runs, what it checks and every ARGS option — keep that out of this
# comment as well; a third copy of that paragraph is how the first one drifted
# (item 74). `node tools/playtest/run.mjs --help` prints the flags.
playtest:
	@node tools/playtest/run.mjs $(ARGS)

# glTF models (item 102). Blender builds each one from a script under tools/models/ —
# headless, factory settings, so nothing in a local Blender preference reaches the file —
# and gltf-transform's `quantize` then writes KHR_mesh_quantization, which three's
# GLTFLoader reads with no decoder (Draco or Meshopt would need wasm and a CSP change).
# The CLI is pinned so a rebuild is byte-comparable, and that is a check worth using: a
# shipped file is immutable, so after a rebuild `git status assets/` must show nothing but
# the model you meant to change. The versioned output names are the asset contract's rule
# (CLAUDE.md → "glTF assets"), not this recipe's.
#
# One target per file, so the types build side by side (each is its own Blender process).
# `--python-exit-code` because Blender otherwise exits 0 on a script that threw.
MODELS = chaser.v1 shooter.v1 exploder.v1 wasp.v1 bulwark.v1 splitter.v1 mini.v1 siege_mini.v1 boss.v1 artillery.v1 medic.v1
models:
	@mkdir -p assets .playtest
	@$(MAKE) -s -j4 $(MODELS:%=model-%)

model-%:
	@blender -b --factory-startup --python-exit-code 1 --python tools/models/$(basename $*).py -- $(CURDIR)/.playtest/$*.raw.glb >/dev/null
	@npx -y @gltf-transform/cli@4.5.1 quantize .playtest/$*.raw.glb assets/$*.glb >/dev/null 2>&1
	@echo "built assets/$*.glb"
