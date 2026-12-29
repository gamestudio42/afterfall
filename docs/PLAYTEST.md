# Playtest and balance protocol

## Cinematic character finish (2026-12-04)

- Direction: preserve the authored low-poly style. Pillars 2 and 4, exploration
  and defense: bodies should carry weight and remain legible against the city.
- Hypothesis: clothing volume, distinct material response and restrained light
  separation improve close views without losing RTS silhouettes. Secondary arm
  and head motion must not alter planted feet or combat timing.
- Changes: raised pocket flaps and an asymmetric infected lapel use existing
  cloth materials. Survivor arms trail the shoulder swing by 0.14 radians and
  the head counters pelvis roll by 65%; infected head sway trails further.
  Foot paths and simulation timing are unchanged.
- Materials: cloth roughness 0.94, skin 0.68, eyes 0.38, detail 0.8 and weapons
  0.48 with metalness 0.35. Day environment fill rises from 0.5 to 0.58 while
  hemisphere fill falls from 1.0 to 0.88; night endpoints remain unchanged.
- Export: survivor 97,788 bytes / 2,190 triangles; infected 87,208 bytes /
  1,876 triangles. Both retain 47 poses and existing material batches.
- Observed: stride and attack screenshots preserve readable silhouettes, with
  cloth volume clearer at close range. This is a restrained refinement, not a
  new art style. No human playtest or listening session was performed.
- Validation: 506 tests and production build passed; all 62 asset hashes and
  headers verified. Character and city lighting captures passed and were visually reviewed;
  streets and entrances remain readable in the sampled day/night views. Full
  Chromium passed (36 passed, 23 optional scenarios skipped). Blender exported both assets but stalled during audio shutdown;
  its completed export processes were stopped, then GLBs were tested in-game.

## Character and spatial sound polish (2026-12-04)

- Intent: pillars 2 and 4, exploration and defense. Survivors should feel alive
  and infected should feel physically distinct, while danger stays readable.
- Hypothesis: individual idle rhythms and heavier infected turns reduce mechanical
  uniformity; camera-relative stereo makes audible threats match their screen side.
- Scope: presentation only. Movement positions, combat timing and balance stay intact.
- Implemented: slower heading response for walkers (6/s) and runners (9/s)
  versus survivors (12/s); stable individual idle tempos; camera-relative stereo
  for effects, fauna and ambient events; restrained cold/arid wildlife beds.
- Validation: `pnpm check` passed (506 tests); production build passed; four
  Chromium character/audio/environment checks passed. The character capture
  scenario also passed; stride and attack screenshots were inspected.
- Observation: stride and strike silhouettes remain distinct. Models and pose
  detail still look simple at close range; this is not AAA production quality.
- Limits: no listening session, manual movement playtest or full browser suite in
  this pass. Existing assets are retained; material/mesh redesign remains pending
  art-direction selection. Keep these presentation changes as the foundation.

## Regional biome palette review (2026-12-04)

- **Fantasy / pillar:** reclaim a recognizable city, building by building
  (pillar 1). Loop beat: choose the headquarters and explore nearby streets.
- **Hypothesis:** regional soil, ground growth, grass and foliage should read as
  one environment. Humid vegetation should not share the same yellow cast as
  dry grass; cold ground should remain muted without suggesting snow.
- **Baseline observation:** the real Manaus snapshot shows yellow-green tufts
  and pale olive growth over the paving despite its humid profile. Inspection
  confirms grass, foliage and non-arid reclamation still share fixed palettes.
- **Decision:** change the palette dimension only, keeping scatter density,
  geometry, navigation, seed selection, resources and all simulation rules.
- **Method:** compare 400 m OSM snapshots of Manaus, Goiânia, London, Helsinki
  and Las Vegas at noon with fixed framing. Imported geometry is real; relief
  is deliberately flat for this colour comparison. Public Overpass failures
  required the official OSM map API for four snapshots. This is a scripted
  visual review, not a botanical classification or a human playtest.
- **Observed after:** Manaus grass and crowns read greener; Goiânia keeps dry
  straw with warmer earth; Helsinki replaces yellow growth with muted grey-green;
  Las Vegas keeps sparse dry vegetation with sand-coloured tufts. London remains
  the restrained temperate reference. Buildings and roads remain readable.
  The London baseline framing differed, so it is not a pixel-aligned comparison.
- **Source of truth:** `packages/renderer/src/biomes.ts`; the palette is consumed
  by reclamation shaders, grass instances and leaf materials, for imported and
  generated cities. No simulation or map-generation rules changed.
- **Repeatable capture:** export imported `CityMap` JSON files as `manaus.json`,
  `goiania.json`, `london.json`, `helsinki.json`, and `las-vegas.json` into a local
  directory, then run `BIOME_REGION_MAPS=/path/to/maps pnpm exec playwright test
  tests/e2e/biome-regions.spec.ts --project=chromium --workers=1`. The optional
  spec uses local snapshots and never contacts map servers. OSM data is attributed
  to OpenStreetMap contributors (ODbL); snapshots are not bundled in this repo.
- **Sampling centres (latitude, longitude):** Manaus (-3.1304, -60.0234),
  Goiânia (-16.6804, -49.2564), London (51.5155, -0.1328),
  Helsinki (60.1674, 24.9475), Las Vegas (36.1674, -115.1388).
- **Validation:** `pnpm check` passed (503 tests), `pnpm build` passed, and all
  five real-region captures passed without browser/shader errors. The full Chromium
  suite passed (36 passed, 23 optional scenarios skipped).
- **Limits:** this reviews palettes under fixed noon lighting on flat terrain,
  not a full gameplay session. Biome inference is still geographic approximation;
  vegetation meshes still suggest broad forms rather than local botanical species.
  WebKit/Firefox and a manual gameplay session were not run for this palette pass.

## PR 125 CI follow-up (2026-12-04)

- **Intent:** preserve progress when saving and returning to a reclaimed city
  (pillars 1 and 4, count / continue). A saved confirmation must mean the
  IndexedDB transaction committed, not just that its request succeeded.
- **Fix:** await transaction completion, reject aborted transactions and close
  database connections. Four regression tests cover commit, rollback, reads
  and transaction creation failure.
- **Browser evidence:** the imported-map test now waits for the saved toast,
  uses a smaller desktop viewport and stops animation before saving. Its load
  assertions wait for the scene explicitly. Paused worksite fixtures stop their
  rendering loop and continue publishing controlled simulation/UI updates.
- **Validation:** `pnpm check` passed (503 tests); the imported save/reload and
  both worksite scenarios passed together. Desktop build passed. The tar
  create/extract API used by the desktop builder and cross-spawn argument
  handling were exercised successfully on Node 22.
- **Dependency audit:** targeted overrides upgrade cross-spawn 7.0.6 to 7.1.0
  and tar 7.5.22 to 8.1.2, including node-gyp's transitive copy. `pnpm run audit`
  passes with five moderate findings remaining; the high/critical threshold
  is unchanged. Full remote CI results are recorded on the pull request.
- **Limits:** this is a persistence and test-reliability correction, not a
  balance change. Snap installation and a live geographic survey were not run.

## Visual biomes — first slice (2026-12-04)

- **Fantasy / pillar:** reclaim a recognizable city, building by building (pillar 1).
- **Loop beat:** choose the headquarters and explore its surroundings.
- **Hypothesis:** ground, grass and vegetation communicate regional identity while
  streets, doors and survivors stay readable. Revisit if scenery hides these cues.
- **Scope:** five visual profiles, deterministic generated selection, approximate
  coordinate-based real-place selection and a manual override for both. Existing
  tree assets express density and silhouette; this is not a botanical atlas.
- **Source of truth:** world biome metadata and renderer visual profile table.
- **Excluded:** weather, resources, farming, movement, enemies and balance.
- **Observed:** scripted Chromium comparisons cover all five profiles on the
  same generated city (seed 4242) and an imported OSM fixture. Ground tints
  persist after textures load; building geometry stays identical. The humid
  profile has more growth, while arid soil stays exposed and parks remain distinct.
  The manual selector also works at 390 × 844 on the classic grid.
- **Validation:** `pnpm check` passed (499 tests in 61 files); production build
  passed. Determinism tests compare all profiles against the unchanged classic
  simulation and round-trip classic, varied and imported saves. The full Chromium
  regression suite passed: 36 tests passed, 18 optional capture/performance tests
  skipped. Biome captures were inspected for ground contrast, vegetation and
  menu readability.
- **Limits:** coordinates use coarse latitude bands plus the existing desert
  regions, not an authoritative biome dataset. Elevation and regional rainfall
  are not classified. Existing meshes suggest vegetation forms; cold has no snow
  or dedicated conifers. Browser checks use software WebGL and synthetic OSM data,
  not a live geographic accuracy survey or a human playtest.

## Construction progress polish — 2026-11-25 (hypothesis)

- **Fantasy / pillars:** reclaim a building and defend a street (1–2).
- **Loop:** plan, supply, build, locate the unfinished defense, prepare for night.
- **Hypothesis:** a named destination, honest piece/job progress and visible
  material flow let the player distinguish a queued blueprint from a defense
  that is ready, and choose between scavenging, automatic work and waiting.
- **Slice:** the existing task drawer and construction/conversion panels. Show
  delivered, in-transit and still-to-fetch materials; compare uncollected needs
  with current stores without claiming that stock is reserved for this job.
- **Source of truth:** task cost/delivered/inTransit/progress, structure progress,
  storage totals and the simulation's existing working hours. No new costs,
  schedules, worker assignment, pathfinding, save fields or cancellation rules.
- **Watch:** locate a job from the queue; identify its shortfall and workers;
  distinguish the selected wall segment from its whole line; inspect night wait.
- **Change again if:** delivery is counted twice, a partial shortfall is presented
  as a complete stop, a site is labelled unreachable without path evidence, or
  expanded task cards obstruct placement and portrait controls.
- **Observed (scripted Chromium, seed 4242, classic city, merged `main`
  `519fe79`):** a controlled half-built wall line showed 1/2 pieces complete,
  50% job progress and 0% on the selected unfinished piece. Inspection selected
  that second piece. Material labels showed 2 wood delivered, 1 in transit and
  1 still to collect, with a shortfall of 1 against empty wood storage. Priority
  still changed through its command, and cancelling the unfinished piece kept
  the completed wall. A conversion fixture showed off-hours at night, waiting
  workers by day, and navigation to the community at 390 × 844.
- **Visual review:** inspected queue, selected-piece and portrait captures. The
  supply breakdown, map-inspection action and priority controls remained legible.
- **Interpretation / decision:** keep for human evaluation. Scripted fixtures
  isolate presentation; they do not establish that new players understand it.
- **Validation:** `pnpm check` passed (476 tests in 55 files) and the build passed.
  The initial two browser scenarios passed. The full Chromium run with two workers
  had 30 passes, 2 failures and 18 optional skips. Both failures were the first-cycle
  fixture observing population 0 instead of 4 before its UI frame published.
  That fixture now uses the existing `expectPopulation` helper to drain the actual
  queued command and publish the UI frame, as the other scenarios already do.
  The new scenarios passed in the full run, including inspection of a repair
  created by the actual task system. All three first-cycle scenarios passed on
  the one-worker rerun (1.3 minutes), validating all 32 active scenarios across
  the full run and rerun, not one clean concurrent run. Final TypeScript, targeted
  lint/format checks and `git diff --check` passed. Tests used an isolated worktree
  on port 5295; browser and test workers needed local sandbox escalation.
- **Limits:** no uncoached human playtest, complete campaign or physical-device
  check. This pass does not diagnose path reachability or reserve stock for jobs.

## Community recovery polish — 2026-11-25 (hypothesis)

- **Fantasy:** keep a handful of survivors alive long enough to make one street work again.
- **Pillars / loop:** community (4), readable risk (3); return, hold, count and recover.
- **Hypothesis:** visible infection, wounds, hunger and manual orders in the existing
  selection panel let players identify who needs attention before sending the group
  out again. A paused handoff from dawn gives time to inspect the current community.
- **Slice:** group selection, individual inspection and the first dawn's review action.
  Reuse return-to-base and automatic-work commands; no new menu, simulation rules,
  resource costs, thresholds or save fields.
- **Watch:** identify an infected or hungry member without opening every detail;
  find that person on the map; understand that manual orders bypass automatic jobs
  and sleep; return to the group; review dawn without advancing the simulation.
- **Change again if:** status labels crowd out commands, inspection changes orders,
  a report snapshot is confused with current conditions, or review resumes time.
- **Source of truth:** survivor components, current health/max health and current
  orders; care guidance follows `systems/survivors.ts` and `systems/economy.ts`.
- **Observed (scripted Chromium, seed 4242, classic city, on merged `main`
  `a855367`):** a seeded wounded, infected, hungry survivor showed all conditions
  in the group list; inspection located the survivor, showed the indoor location
  and restored automatic work through the existing command. A retained dead entity
  disappeared from the care list. Advancing the hourly system to dawn opened the
  report; its review action selected the current group and paused without losing
  the previous 4× resume speed. Portrait inspection and return to the group worked
  at 390 × 844, without horizontal document overflow.
- **Visual review:** inspected desktop group/detail captures and the portrait
  capture. Expanded care prose pushed commands down in the first version, so care
  guidance now uses an optional disclosure; condition labels stay visible.
- **Interpretation / decision:** keep for an uncoached human playtest. These seeded
  browser checks verify UI state and controls, not natural-night survival or learning.
- **Validation:** final `pnpm check` passed (471 tests in 54 files), as did
  `pnpm build` and `git diff --check`. The complete Chromium suite passed in one
  run with two workers: 30 passed, 18 optional captures skipped, 8.0 minutes.
  `COMMUNITY_SHOT=1` captured both new scenarios on the final code; the group,
  individual disclosure and portrait screenshots were visually inspected. Checks
  used an isolated worktree and port 5294 to avoid reusing another checkout's
  development server. Browser/worker execution required local sandbox escalation.
- **Limits:** no human session, complete campaign, physical phone, hardware-GPU
  performance check or audible mix review in this pass.

## First-cycle polish — 2026-11-25 (hypothesis)

- **Fantasy / pillars:** reclaim a street and keep its community alive (1–4).
- **Loop:** choose the headquarters, select survivors, scavenge, deliver, build,
  return, hold and understand the first dawn.
- **Hypothesis:** short, dismissible contextual guidance, visible survivor markers,
  explained placement rejection and delivery/dawn receipts make existing decisions
  understandable without changing costs, combat, schedules or campaign length.
- **Watch:** finding the founding group behind buildings; first order and delivery;
  recovery from an invalid placement; distinguishing queued work from completed
  defenses; understanding stores, casualties and remaining needs at dawn.
- **Change again if:** guidance obstructs selection, markers overwhelm the scene,
  receipts count undelivered goods, old saves break, or dawn interrupts a pending
  event/defeat or resumes a deliberately paused game.
- **Observed (agent-operated browser, local baseline `63f1ec6` plus polish):** default varied city, medium size, seed
  4242; office HQ, one nearby shop explored, automatic workers enabled, one tower
  built, radio cache event resolved, contextual recall and threat view used.
  The group remained visible behind roofs. A rejected tower on a slope kept its
  tool active; a valid placement reported queued work, followed by completion.
  Guidance stayed in the night step after midnight. At day 2, 06:00 the report
  paused play: 4 alive, 1 wounded, 0 infected after treatment, 0 lost, 1 structure,
  HQ 3000/3000, 2 medicine used. Closing, saving, reopening and closing the report
  preserved a deliberately selected pause. No simulation state was injected in
  this played session.
- **Interpretation / decision:** keep this first pass for an uncoached human test.
  These observations verify the flow, not difficulty, enjoyment or learning.
- **Accounting boundary:** delivery means carried goods accepted by storage,
  not all new income. The existing daily consumption ledger covers meals,
  medicine and event costs; work-site allocations and personal equipment are
  separate storage withdrawals. Both result panels explain this boundary.
- **Automated checks on that local baseline:** `pnpm check` passed (471 tests in 54 files), including
  full storage, delivery aggregation, saved reports, old v2 saves, midnight
  guidance and placement verdicts. Production build passed. The full Chromium
  run with two workers had 22 passes, 6 timeouts and 18 optional skips. All six
  failed scenarios passed on a one-worker rerun after fixing the intermediate
  toolbar breakpoint (keep the volume slider at 1440 px), giving two-boot tests
  180 s and making expensive screenshots opt-in. This verifies all 28 active
  browser scenarios across those runs, not one clean concurrent run. The three
  new scenarios passed, including save/reload, pause, events and defeat. Targeted
  TypeScript, lint, formatting and build checks passed after the final changes.
- **PR base validation:** the polish was isolated onto `main` at `614315a`,
  excluding the pre-existing soundscape commit. `pnpm check` passed with 465 tests
  in 53 files and the production build passed on that base. Browser fixtures now
  drain queued pointer commands while paused and publish seeded event/outcome
  changes explicitly, rather than relying on software-rendered frame timing.
  All four focused Chromium scenarios passed across the initial run (audio and
  saved guidance) and the rerun after fixture synchronization (placement and dawn).
- **Limits:** no uncoached human session, full campaign, physical mobile device,
  audible mix review or player-GPU performance measurement in this pass.

A design change is a hypothesis. This file records what we expect, what we
actually saw, and whether we keep, change or cut the change. Headless tests
validate behavior; they do not validate feel.

## Before a session

Write these down before touching the build:

- **Pillar and loop beat**: which pillar in `docs/PILLARS.md` this session is
  about, and which beat of the core loop it changes.
- **Hypothesis**: what the player should do or feel differently.
- **What to watch**: completion time, failure point, resources left, a quote
  about confusion, or a specific decision the player makes.
- **Revert condition**: the result that would make us undo the change.

## Session script

Use the same slice for every comparison unless the change is about the slice
itself:

1. New game, generated city, seed recorded.
2. Choose a headquarters without being told which one is best.
3. Play until the first night is resolved or the run is lost.
4. Ask the player to explain what went wrong or right before showing any
   numbers.
5. Record the day reached, survivors alive, resources left, and the first
   moment of confusion.

Do not coach the player through the first minute. If the slice needs a
paragraph of explanation, that is a pacing finding, not a tutorial success.

## Observation log

Keep observations and interpretations in separate sentences:

- **Observed**: what happened, without explaining why.
- **Interpreted**: why we think it happened.
- **Decision**: keep, change again, or cut.
- **Evidence**: day, survivors, stock, failure point, quote, build/commit.

Do not treat the designer's own best run as the target. Say who played and
whether they already knew the system.

## Current baseline

### Scripted balance sweep

- Date: 2026-11-09
- Base: `main` after #42 (campaign, research and the cure)
- Command: `pnpm sweep 10 1 fort craft,econ,research 12` and the same without `research`
- Seeds: 1 through 10, twelve nights
- Result: **3/10 with research, 2/10 without**. One seed of difference is inside the
  noise of ten seeds, so the tree is recorded as unresolved, not as a gain.
- Caveats that matter more than the number: the scripted player is a five-night player.
  Its build order trades walls for conversions and never both, and a trace of one seed
  (`tools/campaign-probe.ts`) shows it spending the first day's wood on a wall ring and
  then leaving every conversion blocked for days. Three attempts to give it a strategy
  layer (a reservation, a paused workshop, a cheaper ammo recipe) all measured worse and
  are recorded in `docs/BALANCE.md`. **The sweep cannot answer whether the campaign is
  fun, fair, or even the right length.**

Historical: the five-night slice measured **open 29/40 (72.5%)** and **fort 31/40
(77.5%)** on 2026-10-31 (`main` at `02c8d10`). Those numbers belong to a game that ended
at dawn of day 6 and are kept only as a regression baseline for the first five nights.

### Human sessions

No human playtest has been recorded yet. The roadmap lists "balance with real
play" as the next step. Until a session is logged here, do not claim that the
game is fun, too hard, or too easy.

## Campaign session script (12 nights)

The next open question is not a number, it is whether twelve nights with a cure hold a
player's attention and feel fair. One session answers more than a sweep:

1. **Setup.** New game, generated city, seed written down. Difficulty untouched.
2. **Play, uncoached.** Do not say where the research panel is, do not say the lab exists.
   Stop at the first defeat, at the cure, or at dawn of night 13.
3. **Ask the ledger to be opened** at dawn of nights 3, 6 and 9 and read out loud: what
   the last day produced, what it consumed, and which resource has the fewest days left.
4. **Ask one question at every dawn, before anything else:** "what are you worried
   about right now?" Write the answer down verbatim. That sentence is the tension curve.
5. **After the run**, before showing any numbers, ask the player to explain what killed
   them or what they were doing when they won.

### Questions, each mapped to a decision

| ask | if the answer is bad, change |
|---|---|
| When did you first think you were going to lose? | before night 5 in most runs: the early curve is too steep |
| Which night felt unfair rather than hard? And what did you think caused it? | cannot name a cause: legibility failure (pillar 2), not a balance failure |
| Did you ever change a build because of a night you saw coming? | never: the night is a timer, not a promise |
| What did you buy first in research, and did you notice the effect on the next day? | cannot name an effect: the node is a multiplier, cut or recast it |
| Did you build a laboratory? If not, why? | never reached it by night 8: the cure path is too slow or too expensive |
| Did you ever stop a job to afford another one? Which resource ran out? | always the same resource every run: that is a design hole, not difficulty |
| Describe the last ten minutes of play. | "waited and repaired": the endgame is empty (the failure we are trying to avoid) |
| Would you start a second run, and what would you do differently? | no and nothing: no replay pull |

### Recording template

| run | seed | who | outcome | day | pop | research bought | first "I might lose" | first confusion | quote |
|---|---|---|---|---|---|---|---|---|---|

Separate observation from interpretation as above, and never treat the designer's own
run as the target.

## When the build changes

- If the change is about feel, readability or balance, play the affected slice
  before claiming it works.
- If the change is only a refactor or test, run the validators and say the
  playtest was not performed.
- After a balance change, rerun `pnpm sweep` and record the new numbers here
  with the commit and date.
- If a feature is cut, say so in `docs/GDD.md` instead of leaving a dead
  system behind.

## Character presentation — 2026-11-11

- **Fantasy / pillars:** keep a recognisable community alive (4), and read the
  infected threat before it reaches the defenses (2).
- **Loop beats:** scavenge, return, hold; presentation only, with unchanged rules.
- **Hypothesis:** shaped faces, layered clothing and equipment, distinct infected
  silhouettes, grounded strides and continuous pose blending make people feel
  alive and attacks readable at both close and tactical zoom.
- **Watch:** foot contact, silhouette separation, idle-to-walk transitions,
  animation at pause/1×/2×/4×, combat feedback and horde rendering cost.
- **Change again if:** feet detach or skate, enemies resemble survivors, poses
  snap, or the new geometry makes a normal horde impractical to render.
- **Observed:** Chromium rendered all six representative characters with layered
  clothing, independent palettes, readable faces and equipped weapons. Captured
  contact, passing, stride, windup and impact frames using the game's renderer.
  Visual inspection caught a limb-ring orientation flip that collapsed calves
  between poses; a stable transverse basis fixed it. The new GLB regression test
  failed on the old infected asset (mid-blend triangle area ratio 0.00645) and
  passed after regeneration. `docs/art/characters.png` is the inspection scene,
  with obstructing scenery hidden, not a normal gameplay screenshot.
- **Executed:** `pnpm check` (203 tests), `pnpm build`, and asset validation
  (44 assets, 2,195 KiB total). Full Chromium suite: 16 passed, 16 optional
  captures skipped. Final character capture passed; final infected-load and
  600-infected stress checks passed. Each infected material drew exactly 600
  instances in four batches. Three GPU-synchronized stress frames measured
  3.2 / 6.7 / 3.8 ms in this Chromium/SwiftShader configuration (60 total scene
  draw calls); this short diagnostic is not a hardware FPS benchmark.
- **Interpreted:** continuously blended gait and stable limb volume address the
  observed snapping and stick-like anatomy; silhouettes separate the three
  infected archetypes without changing gameplay.
- **Decision:** keep this presentation pass, pending human feel feedback.
- **Not executed:** a human playtest, a full campaign, cross-browser rendering,
  or a representative player-hardware performance benchmark. Speed-specific
  human review at 2×/4× remains open; automated checks cover distance/frame-rate
  independence and frozen animation while paused.

## Urban surfaces and vegetation — 2026-11-11

- **Fantasy / pillars:** reclaim an abandoned city (1); read safe routes and
  entrances while scavenging (3).
- **Hypothesis:** layered asphalt, weathered paving, road-aligned wear and varied
  Refloreste vegetation give streets a convincing history at tactical and close zoom.
- **Watch:** repeated stamps, decal spill beyond curved roads, flickering surfaces,
  canopy readability, visible entrances, loading fallbacks and scene cost.
- **Change again if:** vegetation hides access routes, decal noise overwhelms
  characters, or imported streets show dirt across unrelated courtyards.
- **Observed:** inspected actual Chromium renders of seed 4242 at street/park zoom
  and at 10:00/22:00, plus the synthetic imported-map fixture at midday. The first
  pass repeated bright clouds in asphalt/grass; reduced contrast and a rotated
  second texture scale corrected that. Lane paint was changed from uniform
  speckles to clustered wear after inspecting the crossing capture.
- **Implemented:** asphalt/paving bump and roughness, twelve road-aligned decal
  types, worn crossings, Refloreste manacá/pequi/bare trees/bushes with wind and
  earth around roots. Seed 4242 uses seven vegetation batches for 66 plants
  (44 trees and 22 bushes); this count is not a player-hardware benchmark.
- **Automated:** `pnpm check` passed (209 tests). V8 coverage passed all 68%
  thresholds (71.39% statements, 70.52% branches, 73.91% functions, 72.88% lines).
  Build and production debug-hook exclusion passed; all 52 art assets passed
  header/checksum/budget validation (3748 KiB, below the 8 MiB limit). Dependency
  audit passed its high/critical threshold, with three moderate advisories.
  The final complete Chromium run passed all 18 active tests; 16 optional capture
  tests were skipped. The dedicated environment/imported-map capture run also
  passed all three selected tests with the screenshot flags enabled.
- **Regression found during validation:** StrictMode discarded the first game
  controller but left its audio-unlock listeners registered. The added browser
  assertion reproduced two native audio contexts instead of one. Disposal now
  removes those listeners, closes the context, clears its diagnostic hook and
  prevents late loading from reviving it. Three concurrent audio regressions
  passed after the fix. The missing-asset case also uses the existing main-loop
  allowance for a queued base command, requiring exactly four founding survivors.
- **Evidence files:** `docs/art/environment_street.png`, `environment_park.png`,
  `environment_night.png` and the refreshed `osm_ground.png`.
- **Not executed:** a human playtest, a full campaign, WebKit/Firefox rendering,
  or a representative player-hardware performance benchmark.

## Buildings and urban objects — 2026-11-11

- **Fantasy / pillars:** reclaim a recognisable city (1), and read routes and
  destinations during scavenging (3); defenses should read as built by survivors (2).
- **Loop beats:** choose a headquarters, scavenge, build and hold.
- **Hypothesis:** shaped vehicles, authored street/roof equipment, layered facade
  details and material wear make the remaining scenery belong to the renewed streets.
- **Watch:** oversized props, blocked doorways, repeated facade details, lost
  resource/selection colours, night readability and extra rendering batches.
- **Change again if:** detail hides characters or entrances, a model outgrows its
  existing footprint, or a normal city becomes impractical to render.
- **Implemented:** 19 rebuilt street, roof and settlement models, packed vertex
  colours, per-instance vehicle/container paint, floor bands and upper-window
  sills, roof felt with relief/roughness and restrained facade weathering. Vehicles
  align with curbs, check their complete footprint and leave door clearance.
- **Observed:** inspected normal seed-4242 city renders at 10:00 and 22:00, a
  residential facade close-up, and all three model kits in isolated arrangements
  using the actual renderer. Body/glass faces initially pointed inward; the new
  ray regression failed before the winding correction. Close inspection also
  exposed displaced lamp arms and tower braces caused by baking the primitive's
  location before rotating it; explicit transform flags corrected the pivots.
  A second ray regression failed on the detached arm and passed after regeneration.
  Ground-floor sills were removed after a regression showed them projecting
  across a doorway; upper-floor depth remains.
- **Evidence files:** `docs/art/urban_street_day.png`, `urban_street_night.png`,
  `urban_facade.png`, `urban_objects.png`, `urban_roof_equipment.png` and
  `urban_structures.png`. The last three are inspection arrangements, not
  settlements or streets built through normal play.
- **Automated:** `pnpm check` passed (216 tests). Coverage passed all 68%
  thresholds: 71.61% statements, 70.56% branches, 74.24% functions and 73.10%
  lines. Production build and debug-hook exclusion passed. All 54 assets passed
  header/checksum/budget validation (5111 KiB total, below 8 MiB). The dependency
  audit passed its high/critical threshold with three existing moderate advisories.
  The optional urban-kit capture passed, including all 19 runtime models.
- **Browser load observation:** the first full Chromium run with three workers
  passed 18 tests and timed out in the combined start/scavenge/save test (120 s).
  The host reported a load average near 22 across 16 logical CPUs. That test
  passed unchanged in isolation with tracing (about 72 s); this supports runner
  contention as a contributor, but does not establish a player-hardware frame rate.
  The two-worker CI configuration also reached the total deadline, this time
  during the final population check after Continue. The test now has a 180 s
  combined budget for two scene boots and real-time scavenging, pauses before
  saving, and checks the saved population exactly plus preserved search progress.
  Its individual action/progress checks remain bounded. The final full run,
  `CI=1 pnpm test:e2e`, passed all 19 active tests in 4.2 minutes; 16 optional
  captures were skipped. Final TypeScript, targeted lint and formatting checks
  also passed after the browser-test changes.
- **Rendering diagnostic:** five frozen, GPU-synchronized frames measured
  1.1–1.6 ms with the full scene, 0.6–0.9 ms with props hidden, 0.8–1.0 ms with
  trim hidden and 0.7–1.0 ms without prop shadows in this Chromium/SwiftShader
  session. Full submission: 46 calls, 467646 triangles. This short diagnostic
  excludes simulation and loading and does not support a gameplay FPS claim.
- **Not executed:** a human playtest, a complete campaign, WebKit/Firefox rendering
  or a representative player-hardware performance benchmark.

## Abandoned vehicles and collision — 2026-11-11

- **Player report:** cars occupied sidewalks and civilians walked through them.
- **Pillars / loop:** reclaim an abandoned city (1), read routes while scavenging
  (3), and prepare defenses (2). Vehicles should look abandoned and be obstacles.
- **Implemented:** shared deterministic road placement for renderer and navigation,
  curbside and stranded vehicles, open doors, collision for survivors/infected,
  and recovery of saved characters overlapping new vehicle cells. Clear entrance
  approaches preserve defense construction space.
- **Observed:** inspected the actual road capture in `docs/art/abandoned_cars.png`.
  Unit movement tests exercise both agents crossing a vehicle's vicinity, checking
  every position and arrival. A save regression verifies relocation from a car.
- **Validation:** `pnpm check` passed (217 tests), `pnpm build` passed, and
  `CI=1 pnpm test:e2e` passed all 20 active Chromium tests (16 optional captures
  skipped). The vehicle capture also passed separately and was visually inspected.
  `pnpm test:coverage` passed its thresholds: 71.48% statements, 70.71% branches,
  74.01% functions and 73.04% lines. Human campaign playtesting and validation on
  representative player hardware remain open.

## Defense structure materials and joints — 2026-11-11

- **Hypothesis:** authored junction piers and distinct weathered materials make
  defenses read as reclaimed construction rather than stretched repeated blocks.
  This serves pillar 2 during building and holding the night.
- **Scope:** presentation only; navigation footprints, costs and health stay intact.
- **Implemented:** authored full-cell masonry junctions, a salvaged-sheet wall
  variant, deterministic tint/rotation, distinct material roughness/metalness,
  procedural pores/grain/rust, footings and base soiling, and health-driven cracks.
  Adjacent wells and farms no longer influence wall orientation.
- **Observed:** inspected the Chromium kit capture and real structure instances in
  L and T layouts (`docs/art/structure_joints.png`). Junctions meet the runs at unit
  scale; the damaged panel visibly carries fractures. These are inspection fixtures,
  not a human settlement playthrough.
- **Validation:** `pnpm check` passed all 220 tests; `pnpm build` passed; the asset
  checker verified all 56 assets. Both targeted browser captures passed. The first
  full run exposed an obsolete assertion requiring five models; it now checks the
  seven model names explicitly. The final `CI=1 pnpm test:e2e` passed 21 active
  tests in 3.7 minutes, with 16 optional captures skipped.
- **Limits:** cracks are surface shading, not mesh destruction. A human campaign,
  representative GPU performance and cross-browser rendering remain untested.

## Character presence and combat aftermath — hypothesis (2026-12-04)

- **Fantasy / pillars:** keep a community alive while reclaiming the city; legible
  night defense (2) and visible human losses (4), in the hold / count beats.
- **Hypothesis:** a short articulated collapse, briefly persistent bodies, contact
  shadows and distance-filtered sound make deaths and nearby threats easier to
  distinguish without changing combat, navigation, saves or balance.
- **Slice:** survivors and all three infected kinds moving and fighting at night;
  inspect the fall, ground contact, pause, cleanup and crowded-scene limits.
- **Revert criteria:** bodies obscure living threats, float or penetrate flat ground,
  disappearances at dawn become deaths, or the new audio muffles interface alerts.
- **Verification pending:** scripted browser inspection and automated checks are
  not a human playtest or a measurement on a representative GPU.
- **Implemented:** two additional skeleton poses per model (49 total), a curved
  collapse trajectory, local terrain alignment, eight-second remains with a
  two-second dither fade and extinguished infected eyes. At most 48 bodies use
  spare slots in the existing character batches; living units take precedence.
  Soft foot contact shadows add one draw call. World sounds beyond 15 m use
  progressive low-pass filtering; alerts bypass it and ended voices disconnect.
- **Observed:** Chromium captures show the lethal hit, mid-fall and grounded pose
  in real simulated combat at 23:00. A separate presentation fixture shows a
  survivor, walker, runner and brute standing and fallen at noon. Reviewed both
  normal software rendering and forced bloom/grade; no shader errors. The fade,
  pause, cleared-map pool, extinguished eyes and instance cleanup are asserted.
- **Validation:** `pnpm check` passed (514 tests, 63 files), production build
  passed, and all 62 asset hashes/headers passed. The additional slope regression
  passed in the four-test aftermath suite. Shipped-mesh tests sample 21 positions
  through the fall and verify floor clearance. Full Chromium: 38 passed, 23
  optional captures skipped; the final expanded aftermath test also passed with
  `AFTERMATH_POST=1` (51.4 s including startup).
- **Decision:** keep for human review. Models remain low-poly, share the same
  meshes/materials, and add only about 2.7 KB of pose data. Renderer, audio,
  Blender authoring scripts and their generated assets are the affected systems;
  simulation rules and save format are unchanged.
- **Not executed:** human playtest or listening review, hardware-GPU frame timing,
  WebKit/Firefox. Bodies follow a local terrain tangent, not ragdoll physics or
  collision against nearby walls; extreme ledges still need visual review. No
  claim of AAA completion or measured hardware performance follows from these tests.

## Visual identity and architectural detail — hypothesis (2026-12-04)

- **Fantasy / pillars:** reclaim a believable city (1) with a recognizable community
  (4), during inspection, exploration and defense.
- **Hypothesis:** portraits matching the selected survivor, clearer facial planes,
  distinct infected proportions, shallow window reveals and stronger panel hierarchy
  improve recognition and close inspection without changing game rules.
- **Slice:** compare two survivor portraits with their world colours; inspect all
  infected kinds and a street facade; read building, survivor and event panels on
  desktop and portrait layouts.
- **Revert criteria:** facial detail becomes noisy at RTS scale, faces disappear
  beneath hair, portraits misrepresent a person, facade trim crosses entrances,
  or panel controls lose contrast, keyboard access or mobile reachability.
- **Verification scope:** automated regression coverage and scripted browser
  inspection; human playtesting and representative hardware timing remain separate.
- **Implemented:** shared identity palettes for world meshes and 192 px cached
  portraits; brow, cheek, eye and hairline detail on both character meshes; runner
  and brute depth variation; upper-floor window frames and glass roughness;
  consistent panel sections, identity cards, skills and action rows. The mobile
  close control has an opaque full-width surface above scrolling content.
- **Observed:** scripted Chromium captures show distinct portraits, survivor and
  infected silhouettes, aligned residential window frames in daylight and office
  frames at night. Entrances remain unobstructed. Individual inspection works at
  1440 × 900 and 390 × 844, with keyboard activation and scrollable commands.
  Building inspection, community care, event choices and the dawn report remain
  legible; the mobile event fits all three choices without horizontal overflow.
- **Validation:** `pnpm check` passed (517 tests, 63 files), asset validation passed
  (62 assets, 5,151 KB), and the production build passed. Full Chromium: 39 passed,
  23 optional captures skipped. Targeted character and urban-kit captures were
  also reviewed. No page or shader errors were reported by the detail fixture.
  After the final mobile close-strip mask adjustment, the focused detail fixture
  passed again (52.5 s), formatting passed and the production build was rebuilt.
- **Asset cost:** the two GLBs add 6,192 bytes combined and keep the existing 49
  poses and material batches. Facial detail adds geometry, not separate textures.
  Window reveals share the trim group and are capped at three upper floors.
- **Scope / limits:** this is a renderer, UI and Blender-authoring pass. Balance,
  navigation and save data are unchanged. Shared face/body topology remains visible;
  this does not yet provide authored body or hairstyle variants. No human playtest,
  listening review, WebKit/Firefox run or hardware-GPU timing was performed.

## Character variety — hypothesis (2026-12-07)

- **Fantasy / pillar:** keep a recognizable group alive while reclaiming the city;
  the community is the resource (4).
- **Loop beat:** identify people when selecting scavengers, assigning work and
  reviewing the community after a night.
- **Hypothesis:** independently varied body volume, face shape and three authored
  survivor hairstyles make people distinguishable beyond clothing colour. Their
  portraits must show the same appearance as their world models.
- **Slice:** compare a small group standing, walking, aiming and fallen at close
  and ordinary RTS zoom; inspect their portraits and restore a saved game.
- **Revert criteria:** hair hides faces, clothing separates from the body, hands
  lose weapon contact, fallen bodies enter the floor, or animation/shadow cost
  grows disproportionately. Keep skeleton lengths, game rules and save data intact.
- **Verification scope:** shipped-asset deformation tests, browser captures,
  asset budgets and draw-call comparison; human recognition and hardware timing
  remain separate from scripted checks.
- **Implemented:** three independent body and facial profiles for both models,
  plus close-cropped, side-swept and tied survivor hair. Stable entity IDs select
  appearance; portraits use the same geometry offsets and palette as world meshes.
  Skinning and shadow passes share the deformation, retaining the 49 poses and
  existing skeleton lengths. Hands, feet and weapons remain fixed. Backpack and
  bedroll keep their size after a regression exposed a floating thin-body fall.
- **Observed:** reviewed scripted Chromium captures of nine survivors, all three
  hairstyles and their portraits, plus stride, attack and grounded survivor / walker /
  runner / brute poses. Hair leaves the forehead visible and equipment follows the
  existing poses. At distance, clothing colour and overall silhouette remain the
  stronger cues; facial changes are primarily visible in portraits and close views.
  Saving and loading the nine-person group produces identical portrait images.
  Additional captures use the normal tactical pitch at 40 m and the initial 120 m
  distance; individual facial detail is not readable at the initial zoom.
- **Asset / batch budget:** 62 assets total 5,191 KB; the two GLBs add 40,936 bytes.
  Survivor material parts increase from eight to ten, at most two extra populated
  batches per render pass. Infected keep the same parts and mirrored batches. No
  textures, gameplay changes or save fields were added.
- **Validation:** `pnpm check` passed (523 tests, 64 files), production build and
  all 62 asset hashes/headers passed. Final lint, formatting and type checks passed.
  Full Chromium: 40 passed in 8.1 minutes, 23 optional captures skipped. The three
  focused character/aftermath scenarios also passed; the final expanded tactical
  capture and save/load scenario passed again (49.2 s including startup), showing
  nine populated survivor batches for nine people and three instances per hairstyle.
  Direct comparison against the previous GLBs confirmed identical bones, rest
  positions and all 49 poses in both models.
- **Decision / limits:** keep for human review. This is the first variation pass
  on a shared outfit and topology, not a complete cast of unique character models.
  No human recognition playtest, listening review, WebKit/Firefox run or hardware
  GPU timing was performed. The changes affect Blender authoring, generated models,
  world/portrait rendering and their regression coverage.

## Character art direction reference — hypothesis (2026-12-08)

Earlier untextured iteration; superseded by the survivor reference board pass below.

- **Fantasy / pillars:** a vulnerable, recognizable community (4) facing a readable
  night threat (2), during inspection, scavenging and defense.
- **Hypothesis:** continuous facial planes, restrained eyes, softer anatomical
  surfaces and worn cloth will read as grounded people instead of wooden figures.
- **Slice:** one survivor and one walker, using the real animation renderer in a
  controlled day/night scene, close view, tactical view and a matching portrait.
  Keep the reference assets separate until the direction has been reviewed.
- **Revert criteria:** waxy skin, detached features, indistinct night silhouettes,
  weapon/foot drift or broken shadows. Scripted views do not establish human
  recognition, final art quality or hardware performance.
- **Implemented:** a separately exported survivor/walker pair, continuous head
  geometry with integrated nose, smaller eyes, lids and lips, rounded ears and
  a fitted short haircut. Local vertex paint adds restrained facial shading and
  cloth wear. The renderer retains authored normals and rotates them with bones;
  existing assets without normals remain flat-shaded. Equipment stays hard-surfaced.
- **Observed:** matched Chromium day/night captures and portraits show reduced
  faceting and facial protrusions. The first smoothing attempt lost expression;
  eyelids and lip volumes were revised before the final capture. At tactical zoom
  the posture and clothing remain stronger cues than facial detail. The remaining
  shared outfit, simple hair and smooth skin still need further art work.
- **Scope:** the GLBs and editable neutral `pair.blend` are in
  `docs/art/character-reference`, with reproduction instructions and comparison
  images. The comparison test routes those files only in its own browser context;
  this study has not replaced the default cast. Both rigs and all 49 poses compare
  identically with the existing models. No simulation, save or balance changes.
- **Validation:** `pnpm check` passed (533 tests, 64 files), production build and
  all 62 shipped asset checks passed. The 20 shipped/reference rig tests passed
  again after the final lip adjustment. Full Chromium: 42 passed in 7.5 minutes,
  23 optional captures skipped. The final current/reference comparison reported
  no page or shader errors, and movement/pause assertions passed for both models.
- **Decision:** retain as a concrete direction study for user review, before cast
  expansion. A human playtest, listening review, cross-browser run and hardware
  GPU timing were not performed. This is not a finished texture/outfit pass.

## Survivor reference board — hypothesis (2026-12-08)

- **Fantasy / pillars:** recognize the people being kept alive (4) and distinguish
  them from the night threat (2), in inspection, scavenging and defense.
- **Reference intent:** the user supplied a board of grounded apocalypse survivors:
  human anatomy, layered practical clothes, equipment and localized wear. Use its
  visual principles without reproducing an individual character from the board.
- **Hypothesis:** a stronger anatomical base, layered field clothing and distinct
  fabric/leather/skin surfaces will move the reference pair beyond mannequin-like
  shapes while keeping the existing animation and tactical readability.
- **Slice / checks:** rebuild the reference pair; compare portraits, close and
  tactical views, day/night and locomotion. Recheck weapon attachment, floor
  clearance, asset budgets and the untextured compatibility path before rollout.
- **Implemented:** a reduced CC0 MakeHuman anatomical head and skin detail map,
  fitted hair/eyes, an open field vest, shirt, neck wrap, cargo pockets and compact
  backpack. The infected retains a torn outfit with a gaunt face and asymmetry.
  Fabric albedo/normal maps are embedded; the renderer retains UVs and authored
  surface response, with explicit texture/bitmap disposal. Provenance is in
  `tools/blender/vendor/makehuman`; reference-board images are not used as assets.
- **Corrections found in review:** legacy Blender MixRGB export dropped textured
  vertex colours, making clothing white. A modern colour Mix node preserves them;
  a regression now checks this. Connected scalp geometry fixes inverted hair
  triangles. A degenerate shoulder strap and a shoulder fold that compressed
  between gait keys were corrected without relaxing the rig test thresholds.
- **Observed:** current/reference portraits show a more continuous, anatomical
  face. Day/night close views retain the survivor's upright outfitted silhouette
  and infected's hunched asymmetry; tactical views still rely on silhouette and
  posture more than facial detail. Neutral front/back captures expose the pack
  and layers without claiming that studio lighting is the game's normal lighting.
- **Validation:** Blender exports completed; both reference GLBs remain below
  512 KiB (445,564 / 385,736 bytes). All 22 asset/rig tests passed, including all nine
  shape profiles, fall clearance, gait interpolation, weapon offsets, normals,
  embedded PNG bounds and vertex colours. Both Chromium comparison cases passed
  with actual 512/128 px texture decoding, motion/pause assertions and no shader
  or page errors. Captures were inspected at portrait, close and tactical scales.
  `pnpm check` passed (535 tests in 64 files), production build and all 62 shipped
  asset checks passed. Full Chromium completed with 42 passed and 23 optional
  scenarios skipped in 6.9 minutes. The new Python generator also passed Ruff
  lint/format checks. These are local checks; no PR or remote CI was run in this pass.
- **Limits:** hands, body topology and clothing volumes still read as stylized;
  this is not AAA production art. One haircut and one outfit do not form a complete
  cast. The study remains separate from shipped art. Human playtesting, listening,
  cross-browser and hardware/horde performance were not measured.


## Playable character pair — hypothesis (2026-12-08)

- **Fantasy / pillars:** care about the people reclaiming a street (4) and read
  the infected threatening it (2), during scavenging and defense.
- **Hypothesis:** shaped shoulders/forearms, articulated hand silhouettes and
  cloth with thickness and folds will reduce the mannequin impression. A carried
  weapon should stay inside the grip while the free arm follows the gait.
- **Slice:** refine the existing reference pair and offer an opt-in playable art
  preview on normal generated/imported maps. Review movement, combat and portraits
  in a furnished street, in day/night light and at tactical distance.
- **Observe:** hand/weapon attachment, cloth clipping, planted soles, pauses,
  silhouette against buildings/vegetation, and additional rendering cost.
- **Revert criteria:** grasp or floor drift, lost threat readability, excessive
  payload, broken saved identity or a preview that changes simulation rules.
- **Scope:** visual authoring and model selection only; keep navigation, combat
  timing, speed, resources, audio and saved data unchanged. No cast expansion.
- **Implemented:** rebuilt clothed anatomy with tapered shoulders, forearms and
  trousers; individual finger volumes, a closed weapon grip and an uneven infected
  grasp; continuous vest rims, fabric wear, wrist cuffs and fitted backpack straps.
  The carried arm stays closer to the body; infected wrists are asymmetric. The
  existing foot paths, 17 bones and 49 poses remain the animation contract.
- **Playable preview:** `?characters=reference` selects the public reference GLBs
  on the normal game URL and permits an 8 m inspection zoom. It works with new or
  saved games and uses the existing renderer for generated/imported maps. The
  option is not serialized into saves. Normal URLs retain the current models.
- **Corrections during review:** the first trouser attachment compressed at a
  running hip transition. Changing the upper-leg weights fixed it without lowering
  the rig regression threshold. Neutral captures then exposed floating pack straps
  and a component-like shoulder seam; the straps now follow the shoulder and the
  sleeve roots overlap the shoulder volume through a chest-weighted transition.
- **Observed:** neutral front/back captures show separated fingers, continuous
  vest edges and the fitted pack. Furnished street captures retain the city's
  buildings, vegetation, street props, overlays and day/night light. Walk, manual
  run and attack commands move through actual systems; damage occurs and keyboard
  pause freezes the bones and simulation. Save/reload preserves the portrait.
  At 40 m the body and posture still carry recognition; facial detail is subtle.
  The side facing away from the streetlight stays dark in the night capture.
- **Motion evidence:** current/reference frames from seed 4242 were compared
  through 4.2 s walking, 3.2 s running and 6 s combat. The comparison encodes
  deterministic 0.1 s simulation steps at 10 fps, rather than measuring rendering
  speed. The test resets the fixture for its static day/night views. The native
  Blender scene, latest captures and reproduction commands are in
  `docs/art/character-reference`; GLBs now live in `apps/web/public/art/reference`.
- **Validation:** `pnpm check` passed (535 tests, 64 files), including all
  22 asset/rig regressions after the shoulder correction. Production build and
  all 64 asset checks passed (6,036 KB, verified hashes/headers). Both GLBs stay
  below 512 KiB: 469,996 and 394,836 bytes. New Python modules passed Ruff lint and
  format checks. The reference motion/save test and both matched art views passed
  after the last export, with actual texture decoding and no shader/page errors.
  Full Chromium then passed: 44 tests in 9.1 minutes, with 23 optional capture
  scenarios skipped. These are local results; no PR or remote CI ran in this pass.
  The compiled preview also loaded both model selections from their public URLs.
  Its reference session established an HQ and paused through the normal UI, with
  no page/console errors and no development-only controller. An earlier extra
  screenshot was interrupted by a browser closure during concurrent testing;
  repeating the reference smoke check alone completed successfully.
- **Limits / decision:** keep this opt-in pair for visual review. Fingers have
  separate geometry but no articulated animation; the outfit and haircut remain
  shared. Human recognition/play feel, listening, cross-browser coverage and
  representative hardware/horde timing were not evaluated in this slice.
- **Rendering scope:** in the street fixture, one crowbar survivor and one walker
  use 9 + 9 active material batches and 7,197 + 5,594 triangles per colour pass.
  The current pair uses 6 + 6 batches and 2,222 + 1,976 triangles. The reference
  roughly triples character geometry and adds six batches for this pair; those
  counts do not include extra shadow passes or establish a hardware frame budget.

## Characters v1 — review (2026-12-08)

- **Fantasy / pillars:** recognize the community being kept alive (4) and read
  the kind of threat approaching it (2), during scavenging and night defense.
- **Hypothesis:** three coherent clothing/equipment silhouettes and distinct
  walker, runner and brute anatomy will make individuals and threats easier to
  recognize in motion. Appearance stays stable across portraits, saves and death.
- **Slice:** expand the approved reference pair, review the group in the city,
  and compare the current/reference render cost with forty survivors and a mixed
  horde. Verify the browser's actual GPU before describing hardware results.
- **Observe:** outfit seams through locomotion and combat, hand/weapon attachment,
  floor clearance, kind recognition at tactical distance, active batches, payload,
  and warmed frame times with the same city, camera and population.
- **Decision gate:** adopt the new cast as default only if the visual review and
  measured horde cost support it. Otherwise retain an opt-in preview and record
  the concrete remaining limitation. A hardware sample is not universal coverage.
- **Scope:** character art, batching and measured presentation cost. Keep all
  movement, combat, resource and save-schema rules intact; no new classes or perks.

- **Observed (automated fixtures, reviewed by the implementation agent):** all
  three wardrobes, hairstyles and infected builds render in a real generated
  street and in neutral review light. Portraits match the selected parts and
  remain identical after save/load. Actual walking, running, combat damage and
  keyboard pause passed. No human recognition or feel score was collected.
- **Corrections from review:** narrowing the runner's chest exposed a shoulder
  gap; the sleeve root now follows chest width, with a geometry regression check.
  A back-first fall fitted against the field backpack left the scout roughly
  17 cm above ground. The shared survivor fall now lands forward, and tests
  measure each visible outfit/hair/body combination independently of hidden gear.
- **Measured:** the expanded GLBs plus shared maps total 849,613 bytes, 15,219
  fewer than the approved pair. With 40 survivors and 256 mixed infected at
  1080p/high/post on, the RTX 4050 sustains a median 16.7 ms display interval;
  Intel RPL-P is about 52–54 ms with the roster, versus 48 ms for the current
  cast. GPU queries and frame intervals are reported separately in [PERF.md](PERF.md).
- **Interpreted:** equipment silhouettes and kind anatomy provide stronger visual
  differences, but this is still an implementation-agent judgement. Integrated
  GPU cost is a concrete blocker for replacing the default cast.
- **Decision:** keep the playable roster preview; keep the current default.
  Next measure normal adaptive quality and the extra cost of distant character detail before rollout.
- **Unreviewed:** human recognition in motion, long play sessions, imported terrain
  with this roster, broader adapters, facial animation and articulated fingers.
  No gameplay balance, save-schema or audio values changed.
- **Executed:** `pnpm check` passed (538 tests / 64 files); production build and
  `pnpm assets:check` passed (67 assets / 6,021 KiB). Full Chromium suite passed:
  46 tests, with 27 opt-in captures/probes skipped in that run. The hardware
  horde probe was also executed separately on both adapters. Python Ruff passed.
- **Measurement correction:** final hardware samples explicitly resize and assert
  both the canvas and the post-processing scene target at 1920 × 1080. Earlier
  exploratory numbers could retain a reduced scene target from startup and are
  superseded by the raw samples linked in PERF.md.
- **Production preview:** the built reference route loaded both GLBs and all
  three shared PNG maps with HTTP 200, established an HQ through the normal UI,
  paused, and rendered without console/page errors. The dev hook is absent.

## Distant character geometry experiment (2026-12-08)

- Intent: pillars 2 and 4, holding the night and recognizing the community.
- Hypothesis: fewer submitted triangles at tactical zoom improve horde rendering
  while retaining full geometry for inspection. No simulation changes.
- Experiment: skin-aware vertex clustering at distant zoom with hysteresis.
  Adoption depends on visual comparison and the existing hardware horde probe.
- Implemented: full geometry within inspection range; skin-aware clustered
  indices at tactical zoom with 65/55 m hysteresis. Empty character batches skip
  rendering. Portraits, simulation, saves and authored assets are unchanged.
- Automated regression covers retained skin-joint separation, unchanged source
  geometry, and reversible zoom transitions for both character casts.
- Regression found and fixed: portraits originally read the active city geometry,
  so reloading at tactical zoom changed a portrait saved at inspection zoom.
  Portrait construction now explicitly asks the batch for full geometry. The
  existing walking/combat/save tests caught this for both casts; no assertion
  was relaxed. The first full-suite attempt was stopped to apply this correction.
- Final validation: `pnpm check` passed (539 tests, 65 files), production build
  passed, and the fresh full Chromium run passed 46 tests (27 opt-in skips).
  Six separate hardware cases passed: Intel full/far day/night and RTX far day/night.
- Final observed cost: Intel frame p50 57.8/60.8 ms full versus 52.7/52.3 ms far;
  RTX far 16.7 ms. Raw results and limitations are recorded in PERF.md.
- Visual review: day/night horde captures and near roster captures retain the
  sampled silhouettes. Existing concentrated night bloom still obscures part of
  the horde near HQ. Human transition/readability review remains outstanding.
- Decision: retain the tactical detail optimization and keep the roster opt-in.
  Remaining integrated GPU cost needs adaptive-quality and world/post investigation.

## Adaptive scene cost (2026-12-08)

- Intent: pillars 2 and 4, readable defense and community management on integrated GPUs.
- Hypothesis: honoring the governor's resolution floor reduces fill cost while
  preserving HTML HUD text and close character geometry. Measure normal startup
  and a mixed horde using actual frame intervals before selecting further changes.
- Diagnose post-processing, shadows and city scenery independently at fixed
  resolution; these diagnostic switches are not player-facing quality presets.
- Observed defect: a requested scale of 0.6 was clamped to 0.75 in the renderer.
  The browser regression reproduced the mismatch before the fix and passed after.
- Change: apply the governor scale to both render targets; the HTML HUD retains
  native layout. No quality thresholds, art assets, balance or save changes.
- Measured: automatic Intel samples ranged around 40–60 fps across short runs,
  using low quality without effects. A controlled low-tier 75%/60% comparison
  reduced GPU median from 21.44 to 17.95 ms; no universal FPS claim is supported.
- Reviewed the normal automatic and crowded lower-resolution captures. Scene
  sharpness decreases at the floor; near geometry and HTML controls are preserved.
- Remaining: sustained sessions, imported maps, other adapters and human assessment
  of the sharpness tradeoff. Effects plus environment are the largest measured
  diagnostic cost; the diagnostic removals are not shipped quality settings.
- Final checks: `pnpm check` passed (539 tests / 65 files); production build passed;
  full Chromium passed 47 tests with 35 optional cases skipped. Twelve hardware
  sample cases passed separately across the before/after and diagnostic runs.
- Shadow-control correction: the first diagnostic only stopped map updates.
  Recompiling lit materials removes sampling too; a fresh paired full/disabled
  run measured 63.12/56.47 ms GPU medians. Raw records distinguish these phases.
- Production preview serves the new bundle. No manual campaign session, new
  discrete-GPU benchmark or broad hardware validation was performed in this round.

## Fused output and grading (2026-12-08)

- Intent: pillars 2 and 4, readable defense with the approved lighting and colour.
- Hypothesis: grading after tone mapping in the same output draw removes a full
  screen pass and intermediate resolve without changing the intended appearance.
- Compare the frozen prior pipeline and the new pipeline on the exact same scene,
  day/night/weather moods and effects toggles. Keep bloom and environment unchanged.
- Implemented: grade in the output pass after tone mapping and sRGB transfer,
  with unchanged bloom/lighting/mood values. Explicitly dispose the output pass.
- Observed: independent legacy/new images differ by at most one byte level per
  colour channel in day/night/overcast comparisons on Intel and NVIDIA. One fewer
  draw is asserted. The effects toggle also renders successfully after comparison.
- Paired render-only GPU medians: Intel 41.48 to 35.42 ms; RTX 5.15 to 4.71 ms.
  These are static-city ABBA samples, not campaign FPS or the earlier mixed horde.
- Unit coverage checks output-material disposal with effects enabled and disabled.
- Final validation: `pnpm check` passed (540 tests / 65 files), production build
  passed, and full Chromium passed 48 tests with 36 optional cases skipped.
  Hardware visual/GPU comparisons passed on Intel and NVIDIA; two Intel automatic
  followup cases passed separately. The production preview serves the new bundle.
- Superseded automatic followup: the apparent 21.9 ms night-horde sample was
  rejected after its capture showed camera drift away from the horde. See the
  corrected probe and measurements below.
- Decision: keep fused output and the explicit disposal fix. Character preview
  remains opt-in. Longer sessions, more hardware and human review remain open.
- Probe correction: ignore pointer input, clear held keys and assert camera
  target/distance. Use equal fixed-step warmup for diagnostic controls. Four
  corrected hardware cases passed; the horde capture now retains the actual group.
- Corrected Intel automatic samples ended low/effects off, frame p50 32.3/35.1 ms
  for normal/horde. CPU variation prevents causal before/after FPS claims. Earlier
  adaptive figures without camera verification are marked historical in PERF.md.
- The frozen output comparison remains valid: no camera-input updates occur
  between its paired draws. No source rendering changes were made after full-suite
  validation; the followup correction affects only the optional diagnostic spec.

## Crowd animation invariant preparation

- Intent: pillars 2 and 4, hold the night and preserve readable individual survivors.
  Hypothesis: resolving immutable pose hemisphere relationships at asset load
  reduces per-character CPU animation work without changing motion or appearance.
- Change: cache quaternion hemisphere signs in CharacterRig. Keep frame frequency,
  pose blending, geometry, textures, lighting, shadows and simulation unchanged.
- Regression: compare complete Float32 skinning matrices with the frozen prior
  implementation for all four shipped rigs, every pose, partial/full/overweight
  blends, adjacent-pose transitions, opposite quaternion signs and output offsets.
- Performance scope: the optional RIG_PROFILE test measures 296 skinning updates
  per frame for 120 frames, with warmup and eight alternating paired rounds.
  This isolates animation CPU cost; it does not establish whole-frame FPS or GPU
  improvement. Full gameplay bottleneck attribution remains open.
- Validation: pnpm check passed (544 tests / 66 files), production build
  passed, full Chromium passed 48 cases with 36 opt-in cases skipped. Reviewed
  city day/night roster captures. Matrix comparisons are exact, not toleranced.
- Isolated CPU probe after the browser suite: median skinning time fell 3.9–6.9%
  across the four rigs. See art/crowd-animation/timings.json for all paired samples.
  This is a modest component improvement, not a whole-game FPS claim. Sustained
  crowded gameplay and GPU bottlenecks still require separate measurement.

## Snow-covered winter cities

- Intent: pillar 1, choose and reclaim a city whose environment reads as a place.
  Hypothesis: irregular accumulation on ground, roof tops, canopies and vegetation
  conveys winter while exposed facades and mostly clear roads preserve navigation.
- Scope: cosmetic snowy-winter biome, separately selectable from cold. Coarse
  automatic polar winter presentation begins at absolute latitude 66; this is
  an art default, not current weather, permanent snow or an elevation model.
  Generated maps can choose winter from a subset of the existing cold seeds;
  other seed biomes and explicit saved biomes retain their previous meaning.
- Constraints: no navigation, resources, damage, survival or balance changes.
  Snow is blended into existing material draws; no particles, new draw passes,
  snow meshes or textures. Actual seasonal simulation remains outside this slice.
- Revert criteria: buried/obscured entrances, snow on vertical windows or water,
  shader failures, material leaks after switching biome, or unreadable roads.
- Visual iteration: reduced the flat white appearance with multi-scale surface
  variation, and used the existing road mask to keep the carriageway clear while
  accumulating along shoulders. Resource/threat tints remain visible on snowy
  playable roofs; returning to normal removes that tint.
- Targeted validation: generated/imported maps, snow-to-cold switching, roof and
  facade material scope, resource/threat overlays and narrow-menu selection passed.
  Four browser cases (including audio) also passed with the hardware launch path;
  the matching driver probe reported ANGLE / Mesa Intel Graphics (RPL-P).
  Reviewed normal and threat-overlay captures. Imported scenery uses synthetic OSM
  geometry; no live weather or live polar map fetch was used.
- Final pnpm check passed: 545 unit tests / 66 files, types, lint and formatting.
  Production build passed. Full browser-suite result is recorded below.
- An earlier concurrent software run hit the audio-effect polling timeout and was
  interrupted to fix roof-overlay readability; it is not counted as a passing run.
  The final full run uses two workers after the other checks finish.
- Final full Chromium run: `pnpm test:e2e --workers=2` passed 48 cases with 36
  opt-in cases skipped (18.9 minutes), including the previously timed-out audio
  case. No test threshold or timeout was relaxed. No FPS benchmark, long campaign,
  Firefox or WebKit run was performed for this slice.

## Regional street transitions

- Intent: pillar 1, choose and reclaim buildings. Hypothesis: dry sediment and
  damp margins should distinguish regions while clean entrance approaches make
  access easier to read from the tactical camera.
- Scope: regional material response using the existing reclamation sample/noise,
  and a feathered entrance clearance in the cosmetic field. No navigation,
  geometry, simulation, additional draw passes or texture assets change.
- Reject if road centres lose contrast, access becomes obscured, snow breaks,
  or generated/imported maps produce shader errors.
- Observed: reviewed generated arid, humid and snowy captures; sediment reads
  along dry street margins, while humid margins darken and entrances stay clear.
  Generated and synthetic imported biome browser cases passed, including winter
  and tactical overlays. Captures are in art/street-transitions.
- Validation: pnpm check passed with 546 tests / 66 files; production build passed.
  The full hardware-path Chromium run had 47 passes, 36 optional skips and one
  timeout waiting for the New game button in area-size.spec.ts, before a city
  loaded. On 2026-12-14 that case passed separately in both software and hardware
  launch modes without test or timeout changes. This is coverage across runs,
  not a claim of an uninterrupted green full-suite run.
- No FPS benchmark, long campaign, Firefox or WebKit validation was performed.
  The layer reuses existing texture samples and draws but adds shader arithmetic
  and one entrance-distance field calculation when loading a map.

## Regional building weathering

- Intent: pillar 1, recognize and reclaim buildings in a coherent regional setting.
  Hypothesis: damp streaks and organic roof wear should read stronger in humid
  regions, while dry regions show restrained dust and less vegetation on buildings.
- Scope: existing building material draws, per-biome uniforms and existing noise.
  Preserve geometry, window emission, tactical colours, snow and gameplay.
- Reject if windows lose readability, overlays become ambiguous or shaders fail
  on generated/imported maps or after changing biome.
- Observed on 2026-12-14: generated arid and humid captures show reduced organic
  wear in dry regions and stronger base growth/roof moss in humid ones. Window
  openings and entrances remain readable. Reviewed the snowy threat overlay and
  a humid synthetic imported OSM fixture too; no live map/weather was fetched.
  Generated comparison captures are in art/regional-buildings.
- Validation: pnpm check passed (546 tests / 66 files, types, lint and formatting)
  and the production build passed. Browser-suite result is recorded below.
- No FPS benchmark, long campaign, Firefox or WebKit run was performed.
- Full Chromium hardware-launch suite passed: 48 cases, 36 opt-in skips in
  2.8 minutes (`PW_GPU=hardware pnpm test:e2e --workers=2`). Generated and
  imported biome cases verify the regional uniforms, unchanged city layout,
  snow/overlay compatibility and absence of shader errors. No timeouts or test
  thresholds were changed.

## Winter snowfall

- Intent: pillar 1, recognize and reclaim a city whose regional presentation is
  coherent while choosing buildings and scavenging. Hypothesis: slow, sparse
  flakes and wind should make winter feel inhabited without masking entrances,
  survivors or threat colours.
- Scope: replace rainy days with snowfall in the snowy biome only; retain the
  seeded calendar and clear first day. No simulation, accumulation, season or
  balance changes. Use one bounded particle draw, no new texture/audio assets.
- Reject if flakes obscure tactical reading, rain audio plays during snowfall,
  winter precipitation leaks into a new non-winter game or shaders fail.
- Observed: reviewed generated and synthetic imported winter captures, including
  a wide view and the night threat overlay. Flakes stay small and sparse, and the
  street network, entrances and roof colours remain readable. Captures are in
  art/winter-snowfall. Automated pixel comparisons confirm that flakes render
  and move at camera distances 60, 115 and 320; they do not establish human
  recognition in motion or performance under a horde.
- Validation: pnpm check passed (548 tests / 66 files, types, lint, formatting);
  production build passed. The full hardware-launch Chromium suite passed 50
  cases with 36 opt-in skips in 4.1 minutes. Generated and imported fixtures
  verify the snowfall HUD, rain/wind audio levels, dry road response, lack of
  shader errors, and returning to clear/rainy non-winter maps.
- No FPS benchmark, long campaign, live meteorology, Firefox or WebKit run was
  performed for this slice. Snow adds one draw while active; it is not free GPU work.
- Decision: keep the bounded snowfall presentation for visual review; no gameplay
  climate effects or accumulating snow depth are introduced.
- The software-rendered generated-city case passed separately (30.7 seconds).
  Its first attempt timed out waiting for the HUD after the scripted clock jump;
  the final test explicitly publishes a frame through the existing loop before
  checking the HUD. No product behavior, assertion threshold or timeout changed.
- After that test synchronization change, both generated and imported snowfall
  cases passed again on the hardware launch path (17.2 seconds).
- PR CI passed the snowfall cases but failed the existing exploration/save flow:
  search had not started after a wall-clock wait, or the restored population HUD
  had not updated. That scenario now controls rendered frames, runs the real
  movement/search systems with bounded simulation time at the UI-selected speed,
  and waits for save completion. It retains mouse input and save/load assertions;
  no gameplay state is fabricated and no timeout or assertion was relaxed.
- CI follow-up validation: all six main-loop browser cases passed on hardware;
  the final exploration/save scenario passed under software rendering in 24.3
  seconds. Typecheck, targeted ESLint, formatting and diff checks passed.

## Regional waterfronts

- Intent: pillars 1 and 3, recognize the city and read crossings while choosing a
  headquarters and scavenging. Hypothesis: regional water and bank colours plus
  snow on winter quays make waterways coherent with the surrounding city while
  keeping open water visibly distinct from traversable bridges.
- Scope: regional shallow/deep/lapping water colours in the existing shader,
  regional stone tint, and the existing snow layer on quay/parapet tops. No new
  geometry, textures, reflections, navigation rules or frozen-water gameplay.
- Reject if bridges become hard to distinguish, water looks walkable, banks
  move, or generated/imported waterways fail to render after switching biomes.
- Executed: `pnpm check` passed (549 tests in 66 files); production build passed.
  Full Chromium suite on the hardware launch path passed (52 cases, 36 opt-in
  skips, 2.7 minutes). The two waterfront cases passed again after centring the
  imported fixture's crossing (25.0 seconds); final test lint/format checks passed.
- Browser coverage: generated river seed 3 and a synthetic OSM river/bridge;
  humid, arid, cold, snow and temperate palettes, including winter-to-temperate
  reset. Water/bank geometry and navigation arrays stayed identical; no shader
  or page errors. Reviewed captures in `art/regional-waterfronts` show coloured
  open water, exposed crossings and snowy masonry tops.
- Not executed: live regional imports, a new FPS benchmark or a long campaign.
  These captures demonstrate art presets, not current weather at a real place.

## Regional daylight and sky

- Intent: pillars 1 and 2, reclaim a recognisable place by day and read the
  approach of night. Hypothesis: neutral winter daylight and regional sky/ground
  bounce make snow, damp streets and dry masonry belong to the same environment,
  while the existing night palette keeps threats and settlement lights legible.
- Scope: daylight sky/horizon, sun and hemisphere colours, and daylight split
  toning through existing uniforms. Keep weather timing, fog distances, light
  intensities, bloom, geometry, navigation and balance unchanged. No extra passes.
- Reject if snow becomes glaring, material/overlay colours lose their meaning,
  the night changes, or biome switching leaves the previous region's lighting.
- Executed: `pnpm check` passed (551 unit tests in 66 files), production build
  passed, and the full hardware Chromium suite passed (54 cases, 36 opt-in skips,
  3.4 minutes). Final browser-spec typecheck, lint and formatting passed.
- Browser coverage: generated and synthetic imported cities, arid/winter/temperate
  day and night, winter-to-temperate reset, low camera pitch, matching sky/fog
  colours, unchanged fog range and night light values, threats overlay, and
  post-processing disabled. No WebGL shader or page errors. Existing waterfront
  geometry/navigation checks and the all-biome cases also passed.
- Visual review: winter daylight is more neutral, dry horizons warmer, and roads
  and threat-coloured roofs remain distinguishable. Captures are in
  `art/regional-atmosphere`; this is scripted inspection, not a human playtest.
- Not executed: live-location weather validation, a new FPS benchmark, or a long
  campaign. The shared reflection environment and established night palette stay
  in place; regional season/time-zone simulation is outside this presentation pass.
- Software fallback: the generated regional day/night/reset browser case passed
  under SwiftShader (38.6 seconds), including post-processing disabled.

## Rain on urban surfaces

- Intent: pillars 1 and 3, read the abandoned city while choosing headquarters
  and scavenging. Hypothesis: rain should visibly wet sidewalks, roofs and quay
  coping as well as asphalt, so the city shares one coherent weather state.
- Scope: restrained darkening and patchy sheen on exposed upper surfaces through
  the existing materials. Reuse the rain front's easing; preserve winter snow,
  tactical hues, geometry, navigation and balance. No new textures or passes.
- Reject if surfaces look like mirrors, windows/facades change, winter gets a wet
  sheen, or a dry/new map retains the previous rain response.
- Executed: final `pnpm check` passed (553 tests in 67 files), production build
  passed, and full Chromium suite on the hardware launch path passed (56 cases,
  36 opt-in skips, 3.3 minutes). The initial browser check caught a reserved GLSL
  identifier; it was corrected before the passing full run.
- Pixel comparisons at a frozen rainy frame confirmed the new film changes the
  image in both generated and imported cities. Disabling the film restored the
  initial image with no pixels differing by more than two channel values. Tests
  also covered shared paving/roof uniforms, unaffected facade materials, gradual
  clearing, a dry winter/reset map, and unchanged layouts/navigation.
- Reviewed normal daytime, resources and night-threat views. The sheen remains
  restrained and roof colours stay legible. Captures in `art/rain-surfaces` are
  scripted review, not a human playtest. No live-location import, long campaign
  or new FPS benchmark was run.
- The generated-city regression also passed under SwiftShader (1 case, 27.5
  seconds), including the pixel comparison and winter/new-map reset. This checks
  compatibility, not frame-rate performance.

## Vegetation follows the weather front

- Intent: pillars 1 and 3, reclaim and explore an abandoned city that feels like
  one place. Hypothesis: trees and grass responding to the same passing front
  make rain and snowfall feel grounded in the city during headquarters choice
  and scavenging, without competing with survivors or threats.
- Scope: restrained foliage movement, shared weather strength and slow spatial
  gusts, with matching leaf shadows. Keep roots/trunks, plant placement, LOD,
  navigation, weather schedule and balance unchanged.
- Reject if crowns look elastic, roots slide, shadows detach, weather changes
  snap the animation phase, or foliage obscures doors and tactical colours.
- Executed: `pnpm check` passed (555 tests in 68 files, types, lint and format),
  production build passed, and the full Chromium suite on the hardware launch
  path passed (58 cases, 36 opt-in skips, 2.9 minutes).
- Generated and synthetic imported cities showed pixel changes with foliage
  movement and between animation times. Returning wind amplitude to zero restored
  the baseline within two channel values. Simulation state, navigation and plant
  matrices remained identical. Checks also covered gradual weather arrival,
  shared tree/grass strength, three camera distances, snow and new-map reset.
- Reviewed the generated/imported rain captures in `art/weather-wind` and winter
  composition. Leaf colour and shadow shaders share the same deformation and
  uniform objects, also covered by unit tests. This is scripted visual review,
  not a human playtest or a new FPS benchmark. Live imports and a long campaign
  were not run.
- The generated-city browser regression also passed under SwiftShader (1 case,
  26.1 seconds), including actual pixel motion, winter composition and clear-map
  reset. This is compatibility evidence, not a frame-rate measurement.

## Regional wildlife ambience

- Intent: pillars 1 and 3, reclaim and explore a place whose sound belongs to its
  surroundings. Hypothesis: separate insect and waterside wildlife layers make
  humid, dry and winter cities recognisable while nearby infected remain audible.
- Scope: regional gains for the existing cricket/frog beds, retaining the current
  bird activity, weather mix, spatial effects and threat cues. Winter has no
  insect/amphibian bed; dry regions keep a sparse layer near water.
- Reject if a winter/new map retains a previous wildlife layer, transitions click,
  daytime insects become audible, or danger/volume/mute controls are affected.
- Executed: `pnpm check` passed (558 unit tests in 69 files, types, lint and
  formatting), production build passed, and the full Chromium suite using the
  hardware launch path passed (60 cases, 36 opt-in skips, 3.6 minutes). The final
  browser-spec typecheck, lint and formatting also passed.
- Browser coverage: generated and synthetic imported maps, humid/arid/winter/
  temperate transitions, night/day bed levels, fresh neighbourhood cache,
  unchanged simulation/navigation, nearby moans and mute/volume controls.
  Unit checks preserve event sequences and weather/threat levels and cover
  fading a previously quiet bed completely to zero.
- Actual buffers rendered through the director in `OfflineAudioContext` produced
  four-second humid/winter WAV comparisons: peaks 0.0781/0.0541, RMS 0.0140/0.00990,
  no clipping. These isolate wildlife and wind beside the same shoreline.
- Not executed: a subjective headphone listening session, live-location imports,
  a long campaign or a new performance benchmark. Keep the technical integration;
  perceived mix quality still needs listening in play.

## Weather on settlement structures

- Intent: pillars 1 and 2, build a community whose walls and shelters belong to
  the surrounding city. Hypothesis: snow on construction tops and rain on their
  exposed surfaces connect player progress to the same weather as the streets.
- Scope: finished walls, junctions, gates, towers, gardens, wells, foundations
  and fallback meshes. Reuse snow/rain material layers; keep selection readable
  and leave construction ghosts unchanged. No construction, food, water or combat
  rule changes.
- Reject if snow takes the asset's timber/plant colour, selection disappears,
  dry maps retain winter cover, late-loaded models miss the weather, or the
  materials hide vertical damage marks and construction state.
- Executed: `pnpm check` passed (559 unit tests in 70 files, types, lint and
  formatting), and the production build passed. The three new browser cases
  passed with the hardware launch path and under SwiftShader (1.6 minutes).
- Browser coverage: generated and synthetic imported winter cities, missing
  structure assets, assets arriving after the winter map starts, actual snow/rain
  pixel changes, selection and damage attributes, transparent blueprints, and
  returning to a temperate city with the same material objects. Simulation and
  navigation state stayed unchanged during the visual comparisons.
- The first full Chromium run had 62 passes, 36 opt-in skips and one timeout in
  the existing main-loop test before the new-game form opened. Its menu remained
  visible. Three isolated repetitions passed without changes to menu code or
  assertions; the initial failure was not reproduced and its cause is unconfirmed.
  The final full Chromium run passed: 63 cases, 36 opt-in skips, 4.5 minutes.
- Reviewed the generated-city [snow](art/settlement-weather/snow.png) and
  [rain](art/settlement-weather/rain.png) captures. These are scripted specimens
  placed in a park with tree canopies hidden for inspection, not a played campaign.
- Not executed: a human playtest, live-location imports, a long campaign or a new
  FPS benchmark. Cover uses upward normals, without snow depth or shelter tests.

## Rain on urban props

- Intent: pillars 1 and 3, reclaim and traverse a city whose abandoned street
  objects belong to the weather around them. Hypothesis: wet car roofs, skips
  and rooftop equipment stop reading as dry inserts during a rain front.
- Scope: share the existing eased rain film with solid street, rooftop, litter
  and open-door materials. Retain existing winter snow and lamp halos. No
  placement, collision, navigation, asset or balance changes.
- Reject if clear skies retain the film, late-loaded props miss active rain,
  a previous city's kit appears after changing map, or winter snow and lamp
  visibility regress. Compare identical frames with only the prop film toggled.
- Executed: `pnpm check` passed (560 tests in 70 files, types, lint and formatting)
  and the production build passed. Both new Chromium cases passed with the
  hardware launch path (27.2 seconds) and under SwiftShader (53.1 seconds).
  The full Chromium suite passed: 65 cases, 36 opt-in skips, 4.5 minutes.
- Browser comparisons isolate street and rooftop props at fixed frames. The film
  changes actual pixels and returns exactly to the dry baseline within a two-value
  channel tolerance; instance transforms and navigation stay unchanged. The cases
  also cover delayed asset arrival during rain, clear-front easing, winter cover
  and a fresh temperate map. Unit checks cover nested/multiple materials and halos.
- Reviewed [street](art/prop-weather/street-rain.png) and
  [roof](art/prop-weather/roof-rain.png) captures. Keep the shared film: the props
  now respond to their surroundings without changing their palette or placement.
- Not executed: human playtesting, live-location imports, a long campaign or a new
  FPS benchmark. Rain remains a surface response, without shelter occlusion.

## Weather on open water

- Intent: pillars 1 and 3, reclaim and cross a city whose waterfront shares the
  weather visible in its streets. Hypothesis: stronger surface chop and small
  rain rings make a front readable on rivers without obscuring crossings.
- Scope: the existing water material follows the eased weather front. Clear
  weather preserves its current waves; winter has wind without liquid rain.
  No water level, geometry, bridge, navigation or balance changes.
- Reject if fronts jump wave phase, rings become a repeating grid or shimmer
  at RTS distance, banks lose their calmer edge, or winter retains rain rings.
- Executed: final `pnpm check` passed (562 tests in 71 files, types, lint and
  formatting), and the production build passed. Generated/imported water checks
  passed under SwiftShader (2 cases, 1.4 minutes). The final full Chromium suite
  with the hardware launch path passed: 67 cases, 36 opt-in skips, 5.1 minutes.
- Initial image checks found weak rain contrast under diffuse lighting and a
  fixture camera aimed between disconnected water bodies. Added restrained crest
  highlights and framed an interior water triangle. Reviewed and reduced the
  regularity of the first rain pattern by varying impact location and intensity
  between cycles. The assertions were retained.
- Browser comparisons isolate water from the rest of the city. Wind and rain
  change actual pixels, animation advances, distant rings fade, and clear weather
  restores the baseline within a two-value channel tolerance. Geometry, navigation
  and simulation tick stay unchanged; winter has wind without rain and a new
  temperate map starts clear.
- Not executed: human playtesting, live-location imports, a long campaign or a new
  FPS benchmark. Keep this as surface presentation, without ice, runoff or water
  level changes.
- Reviewed final hardware captures: [close rain rings](art/water-weather/rain-close.png)
  and [RTS waterfront](art/water-weather/rain-rts.png). These are scripted camera
  inspections, not a human session.

## Temporary snow tracks

- Intent: pillars 3 and 4, read the community's movement while scavenging through
  a winter city. Hypothesis: restrained footprints connect survivors and infected
  to the snow and make their recent passage visible at inspection distance.
- Scope: one bounded batch, 256 survivor and 128 infected marks, fading over 30
  simulation seconds. Step phase drives marks; clear roads, water, buildings and
  mounted/interior survivors do not receive them. No navigation or tracking rules.
- Reject if paused/stationary actors generate marks, teleports draw trails,
  terrain floats beneath soles, hordes erase the survivor allocation, or marks
  survive a map change. Inspect close and RTS zoom and exercise the capacity.
- Executed: `pnpm check` passed (567 tests in 72 files, types, lint and
  formatting), and the production build passed. Generated/imported movement
  cases passed with the hardware launch path (17 seconds) and under SwiftShader
  (2 cases, 2.3 minutes). The latter also verifies one additional draw call.
- Final full Chromium suite passed: 69 cases, 36 opt-in skips, 4.7 minutes.
  It used the hardware launch flags with `use.headless: true` through a temporary
  config override. An earlier headed run was interrupted after unexpected Escape
  input closed the welcome modal before assertions; instrumenting the UI confirmed
  the key handler. The unchanged character cases and full suite passed headless.
- Pixel comparisons isolate the marks; actual survivor and infected movement
  produces both allocations. Pause preserves the matrices and birth times
  without uploads; distant zoom, expiry and a new temperate map hide the batch.
  Unit checks exercise pool saturation, surface exclusions, rewind, terrain
  alignment and resource disposal.
- Reviewed [generated](art/snow-tracks/generated.png) and
  [imported/reference](art/snow-tracks/imported.png) captures. Keep the restrained
  sole contrast and the reserved survivor pool. These are scripted inspections
  with tree canopies hidden, not a human play session.
- Not executed: live-location imports, a long campaign or a new FPS benchmark.
  The fixed batch limits geometry, but does not establish dense-horde frame time.

## Rain contact on streets

- Intent: pillars 1 and 3, reclaim and traverse streets whose surfaces respond
  to the rain above them. Hypothesis: small, scattered impact rings connect the
  falling streaks to the paving without obscuring people, doors or routes.
- Scope: at most 256 ground impacts in one instanced batch near the camera
  target. Follow the existing eased rain and weather clock; exclude buildings,
  open water, bridge footprints, earth trails and winter. No simulation or navigation changes.
- Reject if rings float on slopes, form a visible grid, jump with camera motion,
  remain after rain clears, or compete with tactical readability at RTS zoom.
  Compare identical frames with the batch hidden and verify the draw budget.
- Executed: final `pnpm check` passed (573 tests in 73 files, types, lint and
  formatting), and the production build passed. Both generated/imported cases
  passed under SwiftShader on the final implementation (49.5 seconds).
- Final full Chromium suite passed: 71 cases, 36 opt-in skips, 3.3 minutes,
  using hardware launch flags with a temporary headless override. One earlier
  full run timed out waiting for the HUD after save reload while unit tests ran
  concurrently; the unchanged case passed twice in isolation and in the final
  full run. No assertions were relaxed.
- Browser comparisons isolate the batch at an identical rainy frame: it changes
  actual pixels, animates and adds exactly one draw call. Disabling it restores
  the baseline, and animation does not upload instance matrices. Rain easing,
  night intensity, distant hiding, winter and fresh-map resets are covered;
  city layout, navigation and simulation tick stay unchanged.
- Unit checks exercise capacity, stable overlapping samples during camera moves,
  surface exclusions including earth trails, terrain alignment and disposal.
- Reviewed [generated](art/rain-contact/generated.png) and
  [imported](art/rain-contact/imported.png) captures. The first closed rings read
  too much like markers; reduced their diameter and opacity and broke their
  contours. Keep the smaller, scattered impacts alongside the existing rain film.
- Not executed: human playtesting, live-location imports, a long campaign or a
  new FPS benchmark. This is surface feedback, without drop-to-impact matching,
  roof/shelter occlusion or physical runoff.

## Street object contact

- Intent: keep a community alive while reclaiming streets (pillars 1 and 3,
  choose a headquarters and traverse/scavenge). Hypothesis: restrained contact
  shading makes vehicles and substantial street furniture read as grounded
  obstacles even under diffuse light or with directional shadows disabled.
- Scope: one static batch under loaded cars, ambulances, containers, dumpsters,
  barriers and crates; match their scale, yaw and supporting slope. Preserve
  the approved character direction, lighting, placement and navigation.
- Reject if the effect looks like an outline or stain, floats above slopes,
  appears beneath missing models, or obscures routes in rain or snow. Compare
  identical frames with/without contact and measure the additional draw call.
- Executed: `pnpm check` passed (578 tests in 74 files, types, lint and
  formatting), and the production build passed. Both generated/imported cases
  passed under SwiftShader (1.4 minutes), including clear/rain/night frames,
  a snowy imported fixture, map replacement and actual pixel comparisons.
- The full Chromium suite passed: 73 cases, 36 opt-in skips, 4.0 minutes,
  using hardware launch flags with a temporary headless override.
- The first software comparison exposed an almost invisible contact on dark
  asphalt at night. Kept opacity at 0.32 and moved the fade's inner boundary
  from 0.35 to 0.55 in `buildPropContacts`; the unchanged pixel thresholds now
  pass. Shadow sampling is explicitly recompiled off in the inspection fixture.
- The batch adds exactly one draw call and two triangles per object (40 contacts,
  80 triangles in each fixture), with no matrix uploads while rendering. Hiding
  it restores the exact baseline; layout and navigation remain unchanged.
  Unit checks cover supporting slopes, yaw/scale, excluded kinds, missing assets,
  multiple model materials and geometry/material/instance disposal.
- Reviewed [generated](art/prop-contact/generated.png) and
  [imported/snow](art/prop-contact/imported.png) captures with sun shadows off.
  Keep the restrained footprint fade. These are scripted inspections, not a
  human play session.
- Not executed: live-location imports, a long campaign or a new FPS benchmark.
  The contact follows each model's supporting plane; abrupt terrain changes
  are not draped, and the technique is not general scene occlusion.

## City surface palette

- Intent: keep a community alive while reclaiming streets (pillars 1 and 3,
  choose headquarters and read scavenging routes). Hypothesis: distinct mineral
  paving, subdued soil and living greens make the city feel less uniformly
  ochre while retaining the established character and regional art direction.
- Scope: shared grass albedo, neutral paving tints and temperate ground/grass
  colours. Keep existing texture dimensions, geometry, scatter, navigation,
  lighting and post-processing; regional density, weather and snow stay intact.
- Reject if the city becomes uniformly grey, lush like a maintained lawn,
  hides entrances/routes, or loses the warm dry and cold winter distinctions.
  Compare the same generated/imported fixtures before and after, across all six
  biomes, and verify material fallback brightness as well as loaded textures.
- Executed: `pnpm check` passed (578 tests in 74 files, types, lint and
  formatting), production build passed, and `pnpm assets:check` verified all
  67 assets. The regenerated grass retains 512 px and decreases from 298,228
  to 297,473 bytes; its measured mean sRGB moves from [89, 103, 45] to
  [81, 101, 69]. Existing material tests retain the fallback brightness and
  the distinction between open lots and sidewalks.
- Five targeted Chromium cases passed before the change (55.8 seconds) and
  after it (1.3 minutes), using hardware launch flags and a temporary headless
  override. The generated/imported biome cases exercise all six regions and
  reset to cold; the contact cases also cover clear/rain/night and winter.
  All three biome/menu cases passed under SwiftShader (1.6 minutes).
- The full Chromium suite passed: 73 cases, 36 opt-in skips, 3.7 minutes,
  using hardware launch flags with a temporary headless override. Inspected
  the temperate night capture as well; lighting/grade checks stayed green.
- Reviewed the temperate [generated before](art/city-palette/generated-before.png)
  and [after](art/city-palette/generated-after.png), and
  [imported before](art/city-palette/imported-before.png) and
  [after](art/city-palette/imported-after.png). Also inspected the six regional
  outputs and the software-rendered temperate scene. Keep the more restrained
  soil/green/straw separation; dry regions still read warm and winter stays snowy.
- These are scripted visual inspections, not a human play session. No new FPS
  benchmark, live-location import or long campaign was executed. Geometry,
  texture sampling and draw structure are unchanged by this colour-only pass;
  this does not claim broader rendering or performance improvements.

## Grass silhouettes

- Intent: keep a community alive while reclaiming streets (pillars 1 and 3,
  choose headquarters and read scavenging routes). Hypothesis: narrower,
  asymmetric grass clusters with gaps between blades reduce the repeated star
  shapes seen from the RTS camera while preserving readable street margins.
- Scope: four distinct procedural blade masks on one atlas, unequal card
  directions/heights and restrained width variation. Keep eight triangles per
  tuft, one instanced draw, the same roots/scatter, regional colours, wind and
  door clearances. No simulation, navigation or character changes.
- Reject if roots appear hollow/buried, cards read as crosses, blades flicker
  away at normal zoom, winter loses its identity, or the draw/triangle budget
  increases. Compare generated/imported patches at close, play and overview
  distances; isolate grass pixels and check stationary roots during wind.
- Kept after inspecting generated and synthetic imported maps. The first narrow
  pass lost too much volume and exposed black back faces; widening the clusters
  and retaining upward lighting on both sides corrected those issues. The final
  silhouette is smaller and more upright than the old fans, with gaps between
  blades. Regional colours, sparse arid growth and snowy streets remain readable.
- Comparable noon inspection captures hide tree canopies to expose the grass:
  [generated before](art/grass-silhouettes/generated-before.png),
  [generated after](art/grass-silhouettes/generated-after.png),
  [imported before](art/grass-silhouettes/real-before.png),
  [imported after](art/grass-silhouettes/real-after.png).
- `pnpm check`: 582 tests / 75 files passed, including four new mask, geometry,
  terrain-root, wind-composition and resource-lifetime checks. `pnpm build` passed.
- Focused headless hardware Chromium: two grass cases and five biome/wind cases
  passed. Generated/imported grass remains visible and animates at distances 28,
  65 and 115; hiding it restores the baseline exactly, with unchanged simulation,
  navigation and instance matrices. Measured grass cost is one draw and eight
  triangles per tuft (9,981 generated / 9,977 imported instances).
- SwiftShader: both new grass cases passed at all three distances, using the
  existing reduced density. Inspected its play-distance capture, hardware
  close/play/overview captures, and generated/imported arid and snowy scenes.
- Full headless hardware Chromium suite: 75 passed, 36 optional scenarios skipped
  (3.4 minutes). These are scripted inspections, not a human
  play session or live-location import. No new FPS benchmark or long campaign
  was run. Atlas storage increases from 16 to 64 KiB before mipmaps; unchanged
  draw/triangle counts do not establish unchanged frame time on every device.

## Canopy lighting

- Intent: make the reclaimed city's parks and street vegetation read as volumes
  while choosing headquarters and scavenging routes (pillars 1 and 3).
  Hypothesis: lighting leaf cards from the crown's volume, rather than each
  flat card's orientation, reduces black patches and the cut-paper appearance.
- Scope: normals and two-sided lighting on living foliage only, with one shared
  crown reference across LODs. Preserve source assets, silhouettes, palettes,
  placement, trunks, wind/shadows, snow and existing draw/triangle budgets.
- Reject if crowns look flat or glow at night, snow loses its top-facing cover,
  LOD changes cause lighting jumps, or extra draws/per-frame uploads appear.
  Compare the same generated/imported trees at close, play and distant zooms,
  including weather, winter and software rendering.
- Kept after comparing the same trees: lighting is more continuous across cards,
  while the source cutout silhouette and bark remain intact. This does not remove
  the kit's low-poly geometry or all dark areas: self-shadow and building shade
  remain. Winter follows the new canopy normals, rather than individual flat
  cards, for top-facing accumulation.
- Comparisons: [generated before](art/canopy-lighting/generated-before.png) /
  [after](art/canopy-lighting/generated-after.png) at distance 110;
  [imported before](art/canopy-lighting/real-before.png) /
  [after](art/canopy-lighting/real-after.png) at distance 32.
- `pnpm check`: 586 tests / 76 files passed. Four new unit checks cover finite
  outward normals, unchanged positions/UVs/pigments, shared LOD reference,
  degenerate bounds, and composition with wind, snow and the depth pass.
  `pnpm build` passed.
- Hardware headless Chromium: seven canopy/biome/wind cases passed. The six
  generated/imported measurements at distances 32, 110 and 210 retained identical
  draw/triangle counts before and after. Animation remains visible, hiding the
  leaves restores the baseline exactly, and instance matrices and simulation
  stay unchanged. Reverse views and nighttime renders passed; the same scene is
  darker at night without an emissive foliage term.
- SwiftShader: both canopy cases passed, including the three distances and
  reverse/night views. Inspected the software close view, hardware comparisons,
  nighttime, reverse view and snowy city captures. Full headless hardware Chromium
  suite: 77 passed, 36 optional scenarios skipped (3.6 minutes).
- These are scripted inspections, not human playtests. No live-location import,
  long campaign or new FPS benchmark was performed. The render budget is retained;
  unchanged geometry and draw counts do not prove equal GPU time on every device.

## Reclaimed surface detail

- Intent: help the city read as worn streets being reclaimed, while choosing
  headquarters and scavenging routes (pillars 1 and 3). Hypothesis: restrained
  grain in soil and moss prevents reclaimed paving from becoming flat paint.
- Scope: colour detail inside existing soil/vegetation coverage only. Keep the
  field, planting, door clearances, palette, geometry, weather and gameplay.
  Fade fine grain with its screen footprint instead of adding distant shimmer.
- Reject if detail looks noisy, entrances become less readable, snow/parks
  change unexpectedly, or new textures/draw calls are required. Compare matching
  generated/imported street margins at close, play and distant zooms, including
  dry, wet, snowy and software rendering.
- Kept after inspecting matching street margins. The colour fill now carries
  coarse clumps and fine grain; paving at entrances and carriageway markings
  remains readable. This does not change the shapes of the existing growth
  patches or add displaced geometry.
- Comparable noon captures hide vegetation only in the inspection fixture:
  [generated before](art/reclaimed-detail/generated-before.png) /
  [after](art/reclaimed-detail/generated-after.png),
  [imported before](art/reclaimed-detail/real-before.png) /
  [after](art/reclaimed-detail/real-after.png).
- `pnpm check`: 588 tests / 77 files passed, including two checks for shared
  uniforms, isolation between cities and composition with weather. Build passed.
- Focused hardware headless Chromium: two new detail cases and five biome/rain
  cases passed. At distances 36, 85 and 170, toggling detail changes pixels and
  restores the baseline exactly without changing the field, city, navigation,
  tick, draws, triangles or texture count. Inspected close and distant comparisons,
  arid/snowy scenes and wet paving.
- SwiftShader: both new detail cases passed at all three distances, with the
  same exact restoration and draw/texture checks. Inspected its close capture.
  Full headless hardware Chromium: 79 passed, 36 optional scenarios skipped
  (3.8 minutes). These are scripted inspections,
  not human playtests. No live-location import, long campaign or FPS benchmark
  was run. One additional noise evaluation and derivative filtering add fragment
  work; unchanged draw/texture counts do not establish unchanged GPU time.

## Facade-local weathering

- Intent: make the city feel like real buildings being reclaimed (pillars 1 and 3),
  while choosing headquarters and reading scavenging routes. Hypothesis: rain
  marks should follow each wall and its openings, including diagonal footprints,
  instead of turning into broad stripes when a wall crosses the map axes.
- Keep the approved palette, regional moisture/dust, architecture, glazing,
  settlement lights and gameplay. Replace the regional streak pattern inside the
  existing material; add no geometry, textures or drawing passes.
- Reject if diagonal walls stretch the pattern, windows or doorways become less
  readable, or fine marks shimmer at distance. Compare generated/imported scenes,
  humid/dry/snow profiles and night lighting, and test rotated facade rendering.
- Kept after reproducing the diagonal failure in a bare-material fixture. Rotating
  the footprint and camera by -45 degrees used to collapse an entire wall onto
  one stripe; the mean channel difference against the axial wall was 1.697/255.
  With wall-local coordinates, both -45 and 90 degree captures match the axial
  capture exactly on hardware Chromium. Smooth vertical noise removes hard
  column edges and fades with screen footprint. Untextured iron keeps its prior
  material treatment.
- Regression fixture (no atlas or directional light, to isolate the pattern):
  [before](art/facade-weathering/diagonal-before.png) /
  [after](art/facade-weathering/diagonal-after.png).
  Synthetic imported city in a humid profile:
  [before](art/facade-weathering/imported-before.png) /
  [after](art/facade-weathering/imported-after.png).
- Three focused Chromium cases passed on hardware and SwiftShader: rotated
  geometry plus generated/imported scenes. Inspected close and play-distance
  temperate, humid, arid and snowy views; inspected settlement windows at night
  on hardware and software. The simulation clock is set by the fixture, so the paused HUD
  clock is not a time-of-day assertion.
- Across the 16 matching daytime hardware captures (two map sources, four
  biomes, two zooms), draws, triangles and texture counts match the baseline.
  Building layouts remain unchanged. These are scripted inspections, not a human
  playtest, live-location import, motion/shimmer review or GPU timing benchmark.
  The shader replaces a column hash with noise and derivatives; unchanged draw
  counts alone do not establish equal GPU cost.
- Final `pnpm check`: 588 tests / 77 files, types, lint and format passed.
  Production build passed. Full hardware headless Chromium: 82 passed, 36 optional
  scenarios skipped (3.9 minutes). The first full run had three navigation/context
  interruptions; all nine cases in the affected files passed in isolation, then
  the complete suite passed without changes to runtime code or assertions.

## Headquarters night light

- Intent: make the headquarters read as a warm refuge while keeping its entrance
  and returning survivors visible (pillars 1, 2 and 4; return/hold loop beats).
  Hypothesis: a restrained local pool of light preserves facade and character
  detail that the current headquarters bloom washes out at inspection zoom.
- Tune the existing headquarters light, keeping the approved global night grade,
  windows, street lighting, daytime and gameplay. Add no lights or shadow passes.
- Compare identical generated/imported headquarters at close and RTS distances,
  with post processing on/off and rain/snow. Reject if the entrance becomes hard
  to locate, characters lose readable silhouettes or the surrounding city brightens.
- Kept after comparing peak intensities 260, 80, 48 and 32 in matching generated
  and imported scenes. A peak of 32 retains a warm entrance without the original
  broad white glow. Snow still amplified the pool enough to obscure people;
  a peak of 16 in that preset improved their outlines.
- The regression fails on the original light. It compares the current source,
  the old intensity and no headquarters light at the same frozen frame. The
  entrance region must stay brighter than the unlit reference while containing
  less than half the former near-white area, and less than 25% near-white pixels
  with post processing. This is a display-luminance measure, not a calibrated
  HDR clipping or human-recognition score.
- Hardware Chromium: both cases passed across clear, rain and snow, post on/off,
  with unchanged simulation/navigation, draw calls, triangles and texture count.
  Daylight disables the headquarters light. Inspected close views and distance
  110; the warm landmark remains visible against the surrounding night.
- Paired renderer captures, without UI: imported headquarters
  [before](art/headquarters-light/imported-before.png) /
  [after](art/headquarters-light/imported-after.png), generated winter headquarters
  [before](art/headquarters-light/snow-before.png) /
  [after](art/headquarters-light/snow-after.png).
- These are scripted inspections. No human combat playtest, live-location import,
  sustained campaign or GPU timing benchmark was performed.
- Final validation: `pnpm check` passed (588 tests / 77 files, types, lint and
  format), as did the production build and all 67 asset checks. Both headquarters
  cases passed on SwiftShader (2.0 minutes). The full hardware headless Chromium
  suite passed: 84 cases, with 36 optional scenarios skipped (3.5 minutes).
  `pnpm audit --audit-level=high` passed with eight moderate advisories remaining.

## Night defense feedback under load

- Intent: keep the threatened community and the point of a breach readable
  (pillars 2 and 4; hold/count). The player should see who is firing, where the
  infected make contact and when a defense gives way.
- Hypothesis before tuning: simultaneous secondary effects can hide or displace
  the cues needed to read a crowded defense. Compare the same scripted encounter
  before and after any change, including rain and snow and both character casts.
- Watch emitted combat events, visible effect admission, character silhouettes,
  fixed pool budgets and hardware frame/GPU timing. Reject changes that remove
  action feedback, add unbounded effects or change the simulation outcome.
- This review uses a controlled encounter with real movement/combat systems;
  it is not a human campaign playtest or a difficulty/win-rate measurement.
- Observation: the original renderer dropped 203 of 275 muzzle sprites in the
  final tower fixture: secondary hits and death clouds occupied the 24 slots.
  Layer-isolation captures also showed additive particles washing out the firing
  line, with noise rings blooming into bright bands.
- Decision: keep bounded priority admission (collapse, then shot/melee, then
  hit/death, then work). Only lower-priority sprites can be replaced; the most
  advanced of equally ranked candidates goes first. Equal-priority animations
  are not restarted. Pool size, cloud caps and particle counts are unchanged.
- Night-only gains in `vfx.ts`: particles 0.04, spark sprites 0.12, muzzle/melee
  sprites 0.35; noise-ring colour gain 0.18 in `noiseRing.ts`. All ease back to 1
  in daylight. Particle gain 0.12 alone still obscured the line and was rejected.
  Global bloom/grade, character models/animations, tracer paths, noise radius,
  effect durations and combat rules stay unchanged.
- Outcome: 166 of 275 muzzle sprites admitted instead of 72. The 109 remaining
  drops are the bounded simultaneous-volley limit, not a claim that every shot
  now gets a sprite. No melee or collapse sprite was dropped in this encounter.
  All six final Intel fixtures and both NVIDIA fixtures ended with the same
  serialized simulation state as the baseline: 39 survivors, 149 infected and
  13 of the initial 14 structures. The tower fell through actual combat.
- A frozen-volley regression failed on the old renderer and passes after the
  change. With the global night grade fixed, near-white pixels in its central
  ROI fell from 8.82% to 0.16%, with 217 draw calls and 280 particles in both
  exposure comparisons. This measures display luminance, not human recognition.
- Inspected generated clear/rain/snow captures with both character casts and a
  silent recording of the reference cast: approach and fire, tower collapse
  around 7 s of recording, followed by the guard's death. Individual infected
  kinds remain difficult to distinguish in the densest crowd at tactical zoom;
  the cyan survivor markers also dominate body detail. Those remain review
  topics, not silently changed art in this pass.
- Paired captures: [before](art/night-defense/before.png) /
  [after](art/night-defense/after.png), plus reference-cast
  [snow](art/night-defense/snow.png) and [rain](art/night-defense/rain.png).
  GPU results and reproduction are in `PERF.md`.
- These are scripted visual inspections, not a human campaign playtest. No audio
  listening review or imported-city defense was performed.
- Final validation: `pnpm check` passed (592 tests / 77 files, types, lint and
  format), production build passed, all 67 assets verified, and the audit gate
  passed with eight moderate advisories remaining. Focused SwiftShader Chromium:
  3 passed (48.7 s). Full hardware headless Chromium: 85 passed, 42 optional
  scenarios skipped (2.9 minutes). The six Intel and two headed NVIDIA defense
  probes passed separately, as did the recorded reference-cast run.

## Survivor marker hierarchy

- Intent: keep the people entrusted to the player recognizable while recalling
  the community and holding a defense (pillars 2 and 4; return/hold).
- Hypothesis before tuning: a smaller ordinary diamond and a night-adjusted
  marker gain will expose more of the character silhouette in crowded scenes.
  Selection and infection need stronger cues than ordinary membership.
- Retain the through-roof marker, dark outline and existing infection colour.
  Compare a frozen crowd at close, tactical and wide zoom, day/night and snow,
  with post processing on/off; verify selection, indoor and mounted states.
  Reject if the community becomes hard to locate or selection/infection loses
  its distinction. Keep the same two instanced draws and simulation state.
- Observation: the original 8 px diamonds cast a broad blue bloom halo across
  the frozen 40-person group. At night the smaller, dimmer symbols leave the
  heads and clothing easier to inspect. On snow the dark outline remains
  important. At distance 240 the symbols still overlap; this pass does not
  introduce clustering or promise individual identification at every zoom.
- Decision: keep nominal radii of 5 px for ordinary members, 6 px for infected
  members and 8 px for selection in `survivorMarker.ts`. Selected infected
  members stay amber. `GameRenderer.ts` eases marker gain from 0.28 at night to
  the original 1 by day, using the existing daylight curve. Shapes, outlines,
  marker height, through-roof visibility and model/animation assets are retained.
- The frozen-frame test compares the current markers, the same sizes at full
  gain, the former uniform size/gain and hidden markers. This separates the
  exposure effect from the size change. At tactical distance 100 with post on,
  summed RGB difference against the hidden-marker frame falls to 3.8% of the
  former value in temperate night and 12.7% on snow. These are image differences,
  not recognition scores or a claim that the markers are that much dimmer.
- All 24 frozen combinations passed in local hardware Chromium: two biomes,
  day/night, post on/off and distances 45/100/240. The scripted checks retain
  selection/infection distinction, omit indoor survivors, offset mounted
  markers, preserve simulation state and use the same number of draw calls.
- Paired captures: [before](art/survivor-markers/before.png) /
  [after](art/survivor-markers/after.png), plus
  [snow](art/survivor-markers/snow.png) and
  [raw comparisons](art/survivor-markers/comparison.json). Reproduce with
  `pnpm test:e2e tests/e2e/survivor-markers.spec.ts --workers=1`.
- These are scripted inspections. No human selection/recognition study,
  imported-city defense or sustained campaign was played in this pass.
- Combat review: all six `NIGHT_DEFENSE=1` cases passed on the RTX 4050 with
  current/reference characters in clear weather, rain and snow (1.4 minutes).
  Their serialized end states match the preceding defense pass byte for byte.
  Matching combat captures retain the front line while removing the blue
  marker haze. Infected-kind recognition in dense shadows remains open.
- Validation: `pnpm check` passed (593 tests / 77 files, types, lint and
  format), production build passed and all 67 assets verified. The audit gate
  passed with eight moderate advisories remaining. The new browser regression
  failed against the original renderer, then passed both biome cases on
  SwiftShader (1.6 minutes). Its post-off comparison allows for the unchanged
  dark outlines, which account for more of the image difference on bright snow.
  Full hardware headless Chromium suite: 87 passed, 42 optional scenarios
  skipped (3.2 minutes), including the marker cases on Intel RPL-P.

## Character shadow readability

- Intent: identify the community and approaching threats while holding the
  night (pillars 2 and 4; return/hold).
- Hypothesis before tuning: a small night-only lift of character indirect
  diffuse light can retain clothing and anatomy in shadow without brightening
  the city or washing out the snow. Direct lighting and shadows stay intact.
- Diagnostic comparisons removed normal maps, albedo maps and received shadows
  independently. None alone resolved the dark crowd. Doubling the hemisphere
  light made the whole snow scene bloom and is rejected.
- Compare both casts, day/night and clear/snow at close and tactical views.
  Reject glowing characters, changed daytime appearance, lost shadow contrast,
  increased draws or changed simulation state. Recognition by human players
  remains a separate gate; these are scripted inspections.
- Decision: keep a 1.8 multiplier on character indirect diffuse light at night,
  easing to 1 in daylight. Compared 1.4/1.8/2.2 in a frozen snowy defense; 1.8
  retains more face/clothing detail with a restrained lift. This changes neither
  direct light nor emission and adds no light, texture, mesh or render pass.
- All four cast/biome comparisons passed on Intel RPL-P and SwiftShader.
  Daytime and hidden-character environment comparisons have no pixel changes
  above the test's 2/255 per-channel tolerance. Character night pixels gain
  approximately 0.05–0.07 display luminance on average; this measures exposure,
  not human threat recognition. Draw/triangle counts and simulation are stable.
- [Before](art/character-lighting/before.png) /
  [after](art/character-lighting/after.png): reference cast on snowy ground.
  Reproduce with `pnpm test:e2e tests/e2e/character-lighting.spec.ts --workers=1`.
- Validation: `pnpm check` passed (593 tests / 77 files, types, lint and
  formatting), production build passed and all 67 assets verified. The new
  browser regression failed against the original renderer, then passed all four
  combinations on hardware and SwiftShader. Full hardware Chromium: 91 passed,
  42 optional scenarios skipped. All six night-defense scenarios passed and
  retain byte-identical final simulation states to the marker pass. Inspected
  combat captures include snowy shadows. Concurrent setup activity makes this
  run unsuitable for a performance comparison; no frame-rate claim is made.

## Workshop activity feedback

- Intent: distinguish active construction from routine production while building
  and sustaining the settlement (pillars 1 and 4; build/count).
- Hypothesis before tuning: construction dust should identify masonry work, not
  ammunition production. Keep the workshop's existing tool sound, workers and resource output
  feedback; reserve the existing build event for build, conversion and repair.
- Source inspection corrects an old roadmap note: farming already returns before
  the build event. Verify farm/craft/haul do not emit construction dust, physical
  works retain it, and crafting time, materials and output are unchanged.
- Decision: keep the separate craft event. Six task regressions verify that
  physical work retains dust, crafting retains its tool sound mapping and
  production progress, and farming/hauling do not emit construction dust.
  The browser confirms WebAudio dispatch and an empty craft dust pool, followed
  by a visible construction puff using the existing asset.
- Validation: `pnpm check` passed (601 tests / 77 files), production build and
  67 assets passed; audit gate passed with eight moderate advisories. The first
  full browser run had two page-navigation failures (86 passed / 42 skipped).
  Both affected files passed unchanged in an isolated eight-test replay.
  After integrating the character-lighting pass, the complete hardware Chromium
  suite passed: 92 tests, 42 optional scenarios skipped. No human sound review
  or sustained production playtest is claimed.

## Mapped railway crossing detail

- Intent: recognize how a real street crosses the railway while reclaiming the
  city (pillar 1; choose/build).
- Hypothesis before implementation: small roadside crossing posts and raised
  barrier arms at explicitly mapped, barrier-equipped level crossings improve
  place recognition without implying that an open route is blocked.
- Scope: only OSM `railway=level_crossing` nodes with a declared barrier and
  nearby imported road/rail geometry. Do not infer crossings from overlaid
  lines, which may be bridges. Old saves and generated cities without railways
  retain their existing appearance. No navigation or traffic simulation changes.
- Verify placement under rotated streets and terrain, clear road space, absence
  for missing/negative barrier tags, stable navigation/save data and bounded
  merged draw calls. Inspect a browser fixture in temperate and snow biomes.
- Inspection also found that the road's polygon offset hid the steel rails
  inside crossings. The steel now uses a slightly stronger depth bias than
  asphalt; gravel and sleepers remain below it. A browser regression failed
  with zero changed rail pixels in the road-centre crop before the fix, then
  passed with 244 temperate / 234 snowy pixels. This is a visibility check,
  not an aesthetic score.
- Six geometry tests cover rotation, road clearance, missing data, duplicate
  junctions and rigid terrain grounding. Import tests preserve buildings and
  navigation. Both browser biome cases passed, including save/load metadata,
  unchanged navigation, and three colour batches (six draws with shadows).
- [Temperate](art/rail-crossings/temperate.png) /
  [snow](art/rail-crossings/snow.png). Captures use synthetic OSM geometry;
  they do not establish live regional mapping coverage. Unknown/unbarriered
  crossings intentionally receive no invented barriers.
- Final integrated validation: `pnpm check` passed (609 tests / 78 files,
  types, lint and formatting), production build and all 67 assets passed.
  Full hardware headless Chromium passed: 94 tests, 42 optional scenarios
  skipped. This run validates rendering and behavior, not a GPU timing gain.

## Facade inspection resolution

- Intent: retain believable window frames and worn surfaces when inspecting the
  buildings being reclaimed (pillar 1; choose/build).
- Hypothesis before baking: the 40 px/m facade bake is undersampled at the
  allowed 22 m camera distance on a 1080p display. Re-baking the same authored
  geometry at 80 px/m may sharpen inspection detail without changing palettes,
  facade bays, door alignment or lighting masks.
- Compare all four facade families at close and tactical distances. Keep only
  if the scene visibly benefits, streamed art stays below 8 MB with every file
  below 512 KB, and normal-view cost remains acceptable. No extra meshes,
  materials or render passes; preserve the fallback when maps are unavailable.
- Decision: rebake the existing four facade families and their lit-window masks
  at 80 px/m (1024 square, storefront 1024 by 256), with the same geometry,
  seeds, palette, UVs and light settings. Roofs, sidewalks and doors keep their
  existing files and bake density. The packer can now update only named assets
  and accepts an explicit installed Blender executable.
- Inspected all families at 22 m and the residential tactical view at 100 m,
  including occupied windows at night. Mortar and window edges retain more
  detail close up; the tactical composition and warm window placement remain
  consistent. Sixteen paired day/night views retain identical draw/triangle
  counts. Whole-frame pixel differences are recorded as diagnostics, not an
  aesthetic score, in [inspection.json](art/facade-resolution/inspection.json).
- Eight textures add 216 KB; the full 67-asset set is 6,632 KiB against the 8 MB
  ceiling, and the largest facade is 145 KB against 512 KB per file. The eight
  RGBA textures with mipmaps require approximately 34.7 MiB instead of 8.7 MiB
  (26 MiB extra GPU storage); JPEG transfer size is not GPU memory usage.
- Intel RPL-P paired frozen-scene GPU p50: 36.19 ms before / 35.93 ms after,
  p95 40.13 / 40.86 ms, 120 samples per arm in ABBA order. This short sample
  finds no material added frame cost and is not a speedup or sustained-FPS
  claim. Both texture sets stay resident in this diagnostic comparison.
- [Close before](art/facade-resolution/residential-12-22-before.png) /
  [close after](art/facade-resolution/residential-12-22.png) /
  [night](art/facade-resolution/residential-23-22.png) /
  [tactical](art/facade-resolution/residential-12-100.png).
- RTX 4050 repeated the same 16 comparisons with unchanged draws and no
  WebGL errors. Paired GPU p50: 3.25 / 3.31 ms, p95 3.57 / 3.75 ms. Raw
  [Intel](art/facade-resolution/intel-timing.json) and
  [NVIDIA](art/facade-resolution/nvidia-timing.json) samples and
  [source hashes](art/facade-resolution/sources.json) identify the measured assets.
  This does not establish behavior on lower-memory or mobile devices.
- Final validation: `pnpm check` passed (609 tests / 78 files, types, lint
  and formatting), production build passed (1,355.82 KB raw / 407.20 KB gzip),
  and all 67 assets passed. Full hardware Chromium: 94 passed, 43 optional
  scenarios skipped. The optional inspection passed on both adapters after
  correcting its selection to show a two-storey storefront and an unobscured
  industrial glazing row. No human playtest or mobile memory certification.

## Spatial building batches on large cities

- Intent: keep a dense real city responsive while choosing buildings and holding
  a street, preserving the approved city appearance (pillars 1 and 2; choose/hold).
- Hypothesis before implementation: the 1,129-building London snapshot submits
  1,832,540 building triangles as one uncullable batch. Partitioning only large
  batches into spatial sectors can let Three.js cull off-camera and off-shadow
  sectors while retaining the same vertices, materials, lighting and picking.
- Share the existing vertex attributes rather than duplicate art or geometry;
  keep small cities on their existing path. Reject missing or changed visible
  surfaces/shadows, incorrect picking or repainting, resource leaks, or a net
  GPU/CPU cost increase. Compare the same frozen imported scene in both modes,
  then run the normal adaptive controller in a sustained mixed-crowd session.
- This is a rendering hypothesis, not a campaign or human-readability playtest.
- Implemented only for batches with at least 512 buildings: 160 m sectors share
  the original vertex attributes and materials, with separate index buffers.
  Camera and shadow frustums cull independently. Bounds include the complete
  building, including terrain offsets and roofs beyond the nominal sector.
  Small generated cities retain the original single batch.
- The London Soho snapshot contains 1,129 buildings and 1,832,540 building
  triangles. Its 25 sectors add 21,990,480 bytes (about 21 MiB) of indices,
  without duplicating vertex attributes. The central high-quality view drops
  from 6,058,171 to 4,190,172 submitted triangles including all shadow passes;
  draws rise from 190 to 266. This trades submission and index storage for less
  vertex processing; it is not a blanket reduction in draw calls or memory.
- Six unit regressions cover complete vertex ownership, shared repainting,
  independent bounds/culling, legacy-equivalent picking, terrain/oversized
  buildings, automatic activation, the small-map path and geometry disposal.
- Paired central day/night views have no pixel differences above two byte
  levels on Intel and RTX. The open imported view initially failed the strict
  zero-difference assertion: 97 pixels on Intel high (81 on RTX) differed in
  a 2,073,600-pixel frame. Disabling culling and shadows retained the same
  difference; one indexed batch in original order removed it. The accepted
  imported-edge tolerance is below 0.01% changed pixels and 0.005 mean maximum
  RGB byte error. Generated-map views retain the zero-changed-pixel assertion.
  This is a small draw-order difference, not evidence of missing geometry.
  [Diagnostic controls](art/city-performance/sectors-order-diagnostic.json)
  retain the evidence; no claim of byte-identical output in every view.
- Controlled GPU measurements, reproducible commands and remaining hardware
  limits are recorded in [PERF.md](PERF.md). Selection and simulation state
  remain identical in the tested views. Human readability is still a separate
  gate.

## Cold-start visual comparison stability

- The final CI review exposed a pre-existing late dependency reload: the
  independent post-processing reference imports `ShaderPass` outside the app
  graph. On a cold Vite cache it could reload both the comparison and another
  concurrent game session. The same navigation error appeared before the
  facade-resolution change.
- Reproduced in software Chromium with a fresh isolated dependency cache,
  two workers and zero retries: post-output and generated prop-contact failed;
  the real prop-contact and portrait checks passed. Prebundling that reference
  dependency at server startup makes all four pass on another fresh cache.
- The comparison now explicitly asserts that its main frame did not navigate.
  No retries, assertion thresholds, concurrency limits or timeouts were relaxed.
  This changes development dependency preparation, not the production scene.
  The one portrait timeout seen in the older CI run did not reproduce here;
  do not infer that every possible runner timing fluctuation is eliminated.

## Characters v1 menu access

- Intent: support the fantasy of keeping a recognizable community alive (pillar
  4), and reading threats while scavenging and holding the night (pillars 2/3).
- Hypothesis: a named, remembered character choice in the main menu lets players
  compare the approved preview in their own campaign without editing a URL.
  Watch whether they can enable it, continue a save, and return to the original
  cast without losing progress or confusing the two choices.
- Scope: presentation preference only. Keep the current cast as the default;
  human recognition in motion and broader hardware remain rollout gates.
- Revert or revise if switching mixes casts, loses campaign state, leaks loaded
  models, or makes the menu harder to navigate. Automated checks and visual
  inspection are recorded below separately from human playtest evidence.
- Implemented: main-menu selector in English and Portuguese, remembered per
  browser. Explicit comparison links still win on startup; a menu change updates
  that override without navigation. Switching disposes the previous batches and
  rejects late model downloads while retaining campaign state and fallback meshes.
- Executed: `pnpm check` (617 tests), production build, and full hardware Chromium
  suite (98 passed, 46 opt-in probes skipped, no retries). Three new browser checks
  cover persistence/save continuation, delayed-download races, blocked storage and
  missing models. Desktop and 390 px menu captures were visually inspected.
- Decision: keep the menu access and retain opt-in rollout. No new performance
  claim or human recognition result follows from these functional checks.
