# Frame cost

For the current character rollout decision, see **Characters v1: paired GPU and
frame timing (2026-12-08)** below. Earlier sections retain their historical setup
and results; CPU submission, software rasterisation and GPU timer queries are
different measurements.

Measured with `PERF_PROBE=1 pnpm test:e2e tests/e2e/perf.spec.ts`: the spec starts a
game on seed 4242, warms up, then runs the loop with a fixed 1/60 s delta and
reports the time split between simulation and render.

```sh
PERF_PROBE=1 pnpm test:e2e tests/e2e/perf.spec.ts --workers=1
```

The counters live in `GameController.cost`: `performance.now()` around
`sim.update`, around `renderer.render`, and around the whole frame body.

## Results

| Scene | entities | survivors | draw calls | simulation | render | frame |
|---|---|---|---|---|---|---|
| right after start, no base | 22 | 0 | 26 | **0.005 ms** | 1.7 ms | 1.8 ms |
| base set, squad of four | 25 | 4 | 31 | **0.045 ms** | 319.7 ms | 319.8 ms |
| 23:00, night | 25 | 4 | 28 | **0.041 ms** | 335.5 ms | 335.6 ms |

## What this says

**Decision 7 holds, with a lot of margin.** It claims the simulation costs "well
under 1 ms per frame"; the measured cost is **0.045 ms** with a city, a squad and
the task systems running — about twenty times under the claim.

**The render is the whole frame.** 320 to 336 ms of the frame is drawing, against
0.045 ms of simulation. Every optimisation that matters now lives in the
renderer, not in the core. Moving the simulation to a Web Worker, which decision 7
lists as a later step, would free 0.045 ms — it is not worth the complexity until
something else changes.

## What this does not say

- **These are software-rendered numbers.** Headless Chromium uses SwiftShader, so
  320 ms is CPU rasterisation of every pixel. A GPU would be far faster, but this
  probe cannot tell you how much: the 60 fps budget in `ROADMAP.md` still needs a
  measurement on real hardware.
- **The night sample is a quiet night.** The clock was jumped to 23:00, but no
  wave had spawned by the time the sample was taken (`entities` stayed at 25), so
  the 0.041 ms covers a night without a horde. A horde multiplies the entity count
  by two or three; the simulation cost would rise accordingly and is still
  expected to be small, but it was not measured.
- **The first row is not comparable.** With no base set, the camera sits over an
  empty part of the map and the render costs 1.7 ms. It is in the table to show
  that the simulation cost is small even before anything is built, not as a
  baseline for the art pass.

## Pathfinding was the wall, not the renderer (2026-11-10, PR #49)

A campaign seed with a twenty-two survivor settlement took **400 s of CPU** in the
headless runner, which made a 60-seed balance arm impossible. A CPU profile of one seed
(`node --cpu-prof`, 145k samples) put it beyond doubt:

| function | self time |
| --- | --- |
| `findPath` | 44.0% |
| `MinHeap.pop` | 40.6% |
| `passableIndex` | 8.5% |

The heap is a correct binary heap; it was simply popped millions of times. Once the
settlement walls itself in, a large share of destinations become unreachable — a task
site outside the ring, a building the ring sealed — and A* answered "no" by expanding
the whole 35k-cell grid, once per unit, on every retry. Nothing about the search was
wrong; the question was.

`NavGrid` now keeps connected components of its passable cells (one array per agent,
because survivors may cross a gate and infected may not), rebuilt lazily when `version`
changes — walls and gates, so rarely. `findPath` compares the start and goal components
first and returns in constant time when they differ. The flood fill uses the same
no-corner-cutting rule as the search, and `packages/world/tests/navgrid.test.ts` pins
that a rejected pair really is unreachable, that a gate splits the two agents, and that
a version bump recomputes.

Measured on the same seed: **400 s → 13 s**, and the result changed from a timeout to a
cure victory. Sixty seeds per arm now run in about eight minutes.

This is a simulation-side win; it says nothing about the 60 fps budget, which is still a
render question and still unmeasured on a GPU.

## The spatial hash stopped clearing the whole map (2026-11-10, PR #51)

With storage and hauling in, the slow campaign seed was back to 54 s, so it was profiled
again. The answer had moved: **44% of the samples were in `SpatialHash.clear`**.

The hash kept every bucket it had ever created and `clear()` walked them all, twice per
tick. Buckets are cheap and never removed, so over a twelve-night run the map filled with
the cells anything had passed through, and clearing them cost more than the queries the
hash exists to answer.

Clearing is now a generation counter: a bucket belonging to an older generation is treated
as empty and is emptied on its next insert. `query` skips stale buckets, `insert` claims
them, and `clear()` is an increment. The new `liveBuckets` accessor is what the test
asserts on: walking one agent across a thousand ticks must leave at most two live buckets,
which is the regression this fixes.

Same seed: **54 s → 23 s**. Together with the reachability change above, a seed that took
400 s before this work now takes 23 s.

What a profile shows after both fixes is flat — no function above 7.5% — which means the
next win is structural rather than local: the simulation in a Web Worker, or LOD and chunk
streaming for large imported cities. The 60 fps budget is still a render question and is
still unmeasured on a GPU.

## A large city could not be built at all (2026-11-10, PR #52)

Before deciding anything about level of detail or streaming, the obvious question was
what a large map costs today. The answer was not a cost: **it crashed.**

`BuildingBatch` concatenated its vertex groups with `push(...array)`. Spreading a
few hundred thousand numbers as call arguments overflows the stack, so a ten-block city
(435 buildings, 43k triangles) threw `RangeError: Maximum call stack size exceeded`
inside the constructor. Six blocks worked, ten did not — and a real imported
neighbourhood is far past ten. The fix is typed arrays and `set` with a running offset;
`owner` is per triangle, so its offset moves in triangles while the vertex buffers move in
vertices, which is the part that broke the existing ray-hit test until it was corrected.

Measured after the fix, one renderer per page load, eighteen blocks by eighteen:

| buildings | build | draw calls | triangles | frame (SwiftShader) |
| --- | --- | --- | --- | --- |
| 1,553 | 845 ms | 19 | 132,884 | 4.8 ms |

That is a 1.2 km square with more buildings than any imported map the game accepts (an
imported area is at most 800 m, and its building cap stays under this 1,553). The renderer still batches everything into 19 draw
calls and 133k triangles, and the frame time does not move between six blocks and eighteen.

**So chunk streaming and level of detail are deferred, on measurement rather than on
taste.** They exist to bound a cost that is not there yet: the geometry is a one-off
845 ms on map load, the draw-call count is flat, and the triangle count is a fifth of what
a single prop-heavy scene would cost. What would justify them is a map an order of
magnitude larger than the importer allows, or a measured GPU budget that this project has
never had. The crash was the real blocker for large maps, and it is fixed and pinned by a
test that builds 435 buildings and checks every triangle still points at a real one.

## The horde is not the cost either (2026-11-10, PR #53)

`docs/PERF.md` has said since the first probe that the night sample was quiet — no wave
had spawned when it was taken — so the one scenario the game is named after had never
been measured. Two hundred and fifty-six infected, a base, night, twelve hundred ticks:

| scene | ticks | infected | ms per tick |
| --- | --- | --- | --- |
| day, 28 survivors, 1,553-building city | 1,200 | 0 | ~0.13 |
| night, same map, horde at the walls | 1,200 | 256 | **0.164** |

A tick is 0.13–0.16 ms, and the simulation runs about one tick per frame at normal speed,
so the whole simulation is under 1% of a 16.7 ms budget with a horde.

The same night in the browser, drawing only — 283 infected, 111 buildings, 80 draw calls,
191,914 triangles — took **1.6 ms per `renderFrame`** at 1280 by 720 under SwiftShader. That
number is not comparable to the 320 ms in the first table of this document, which timed the
whole frame loop with the UI and the shadow pass; it says the draw submission is cheap and
nothing more, and it is still software rasterisation, not a GPU. Twenty-eight
survivors cost about as much as two hundred and fifty infected, because a survivor plans
paths and a horde mostly walks downhill on a flow field.

That closes the three structural items the roadmap still carried:

- **Simulation in a Web Worker** — moving 0.16 ms off the main thread buys nothing, and it
  costs a serialised boundary between the worker and everything that reads `sim.state`.
  Rejected on measurement, not on effort.
- **Aggregated distant hordes** — the horde is already cheap; aggregation would trade
  visible behaviour for a rounding error.
- **Chunk streaming and LOD** — one city builds in 845 ms and draws in 19 calls, flat from
  133 to 1,553 buildings.

What is left is the renderer, and the renderer cannot be judged here: every frame number
in this document comes from SwiftShader, which rasterises on the CPU. The 60 fps budget at
1080p with a hundred buildings, forty survivors and one night horde is still exactly as
unverified as it was on day one, and no amount of local optimisation changes that.

## Two megabytes a frame went to the GPU for nothing (2026-11-15)

Every earlier section timed JavaScript or a software rasteriser. This one counts something a
GPU run would also pay for: the bytes `bufferSubData` sends each frame. Probe: a twelve-block
city (661 buildings), a base, 513 built wall pieces, sixty fixed frames, with the WebGL
context's `bufferSubData` wrapped to add up what it is given.

| | before | after |
| --- | --- | --- |
| uploaded per frame | 1,978 KB | 63 KB |
| `bufferSubData` calls per frame | 50 | 14.5 |
| `updateStructures` | 0.88 ms | 0.07 ms |
| `refreshBuildingColors`, per call (five a second) | 6.2 ms | 0.9 ms |

Three causes, all the same mistake — `needsUpdate = true` uploads the whole buffer:

- **Instanced batches are sized for the worst case.** Structures hold 1,200 instances per
  material per kind, the infected 600, and each sent its full matrix, colour and damage
  buffers every frame with four people on the map. They now send the live instances only
  (`addUpdateRange`), and an empty batch sends nothing.
- **Structures were rebuilt every frame.** Walls stand still for minutes. A signature over
  what the meshes are built from (ids, built, progress, health, selection, grid version)
  skips the neighbour lookups, the matrices and the upload when nothing changed.
- **Every building was repainted five times a second.** The colour buffer of this city is
  megabytes and almost every repaint was the colour already there. `BuildingBatch` remembers
  what each building wears, skips the ones that match, and uploads only the repainted
  ranges.

At 60 fps the old figure is about 118 MB a second through the command buffer. What it costs in
frame time on a GPU is still not measured here: the probe ran under SwiftShader, and the
60 fps budget remains unverified on real hardware.

The same kind of run on the Eiffel Tower area (600 m, 89 buildings, 7 water bodies): the map
imports in 150 ms and the game is on screen 1.8 s after the click; a frame submits 583k
triangles in 60 draw calls, 361k of them shadow casters, and the per-frame JavaScript is under
0.5 ms.

## First numbers from a GPU: an integrated one, and it is fill-bound (2026-11-15)

Chromium with ANGLE on the laptop's integrated GPU (`Mesa Intel(R) Graphics (RPL-P)`), 1920
by 1080, vsync on, frames counted over `requestAnimationFrame`. The discrete GPU could not be
selected from Playwright in this Wayland session, so there is still no number for it.

| scene | fps | render scale the governor settled on |
| --- | --- | --- |
| Eiffel Tower area, 160 m | 42–46 | 0.7–0.8 |
| Eiffel Tower area, zoomed out to 320 m | 37–38 | 0.6 |
| 661 buildings, day | 28–35 | 0.6 |
| 661 buildings, night | 27–34 | 0.6 |

The 60 fps budget is not met on this class of GPU, with the resolution already at the
governor's floor. Turning one thing off at a time (resolution pinned at 1, 661 buildings,
39 ms a frame, samples of three seconds, a few milliseconds of noise between runs):

| change | frame |
| --- | --- |
| baseline | 39–44 ms |
| half resolution | 20.5 ms |
| no post chain | 28 ms |
| no ground | 32 ms |
| no props and litter (1.6M to 0.4M triangles) | 33 ms |
| no shadows | 36 ms |
| no buildings, no grass, no vegetation, 1024 shadow map | within noise |

**Pixels, not triangles.** Halving the resolution nearly halves the frame and the post chain is
about a quarter of it, while removing three quarters of the triangles buys six milliseconds.
Culling, level of detail and chunk streaming would not move this number; what a pixel costs
would (the half-float 4x MSAA target, bloom, PCF-soft shadows, the environment map on every
lit fragment).

One change came out of it: when the governor is at its floor and frames are still slow, the
`auto` post mode now gives up the bloom and the grade for the session (`governor.starved`).
On the default city that took the settled frame rate from 27 fps to roughly 37–40, with
readings between 22 and 40 across samples — the direction is clear, the size is not. A player
who turned the chain on with F4 keeps it.

That fallback became the low tier described next.

## A low tier for GPUs that run out of fill rate (2026-11-15)

`packages/renderer/src/quality.ts`. Two tiers, `high` and `low`; low is no bloom or grade
(unless forced with F4), a 2x MSAA target instead of 4x, plain PCF shadows instead of PCF-soft,
and no sky environment on lit fragments. The shadow map stays at 2048: shrinking it measured
within noise.

How a session lands on it:

- `auto` (the default) starts high. When the governor is at its resolution floor and frames
  are still slow (`governor.starved`), the renderer switches to low for the session.
- The web app then stores the driver's name (`afterfall.slowGpu`), and the next session on the
  same GPU starts low. Started that way there is no post chain at all: the canvas keeps its
  own MSAA and the scene is drawn straight to it.
- `?quality=low|high` forces a tier. F3 shows the tier in use.

Same GPU and method as the section above (integrated Intel, 1920 by 1080, vsync on, 661
buildings, resolution pinned at 1), switching tiers inside one session so that drift hits all
of them alike. The laptop was running hotter than in the first session, so the absolute
numbers are higher and must not be compared with the table above:

| tier | frame, two clean rounds |
| --- | --- |
| high | 60, 66 ms |
| high, no bloom or grade | 40, 44 ms |
| low | 33, 38 ms |
| low, bloom and grade forced on | 41, 46 ms |

Two of the four rounds were disturbed (readings of 50 to 73 ms in no order) and are left out;
this is a laptop that throttles, not a bench. What holds in the clean rounds: low is a little
over half the frame of high, most of that is the post chain, and the cheaper MSAA and shadows
are worth about another 15 %. Bloom and grade forced on over the low tier still cost
about a third less than high.

Checked end to end in `auto`: the session fell to low by itself, the driver name was stored,
and a second session started on low. Not measured: the discrete GPU, and how the low tier
looks next to high (no side-by-side captures were taken).

## Characters v1: paired GPU and frame timing (2026-12-08)

`tests/e2e/character-horde.spec.ts` supplies a reproducible comparison between the
current cast and the grounded roster. Seed 4242, classic city, the same HQ,
camera, 40 survivors and 256 infected cycling walker/runner/brute, by day and at
night. All scenery remains present. Full 1920 × 1080 drawing buffer and scene render target, pixel ratio
one, forced high quality and post-processing on; no adaptive resolution during
the fixed-step samples. A high-health fixture holds population constant while
normal AI, movement, combat and presentation execute. This is a render workload,
not a difficulty or campaign outcome experiment.

After sixty warm-up frames, 180 requestAnimationFrame-paced samples measure:
CPU wall time around the whole loop step, `EXT_disjoint_timer_query_webgl2` GPU
time and the actual RAF interval. Results are p50/p95 milliseconds. Timer results
are polled asynchronously; software adapters, disjoint queries and incomplete
samples fail the probe. Thirty simulation ticks must run in the three seconds
of fixed simulation time, ruling out a paused fixture. At lower display rates the
fixed-step simulation runs slower than wall time; this does not measure normal
real-time gameplay CPU demand. Vsync caps the RTX frame intervals.

The measured laptop exposes both **NVIDIA GeForce RTX 4050 Laptop GPU** through
ANGLE/OpenGL 4.5 and **Mesa Intel Graphics RPL-P** through ANGLE/OpenGL 4.6.
Per-scene raw results, adapter strings, batch/triangle counts and drawing-buffer/scene-target
sizes are in [horde-timings.json](art/character-reference/horde-timings.json).

- **RTX 4050:** both casts hold a median 16.7 ms display interval. The new roster
  costs about 5.5 ms GPU time; the old cast costs about 4.8 ms by day and 5.4 ms at
  night. These short samples support 60 Hz on this adapter in this fixture.
- **Intel RPL-P:** the current cast's median displayed interval is about 48 ms;
  the new roster takes about 52–54 ms, or about 19 fps. Its p95 intervals are
  82.5/91.6 ms by day/night, so this adapter also has substantial frame-time
  variation. Neither cast meets 60 Hz at forced high quality and full resolution on this adapter.
- **Population geometry:** the new roster submits 251,552 survivor triangles
  in 19 populated batches and 1,391,104 infected triangles in 18 populated batches
  per colour pass. The old cast submits 90,752/505,856 triangles in 8/12 batches.
  These character counts include mirrored instances but exclude extra shadow passes;
  the whole-scene draw count is separately recorded.

Earlier exploratory samples reset only the canvas pixel ratio: the scene target
could retain a startup reduction. They are superseded by these final samples,
which explicitly resize and assert both targets at 1920 × 1080.

**Decision: retain `?characters=reference` as opt-in.** The discrete GPU result
supports the direction, but the integrated GPU's measured extra cost prevents a
blanket default rollout. Next, measure the normal adaptive-quality path and compare reduced distant detail
against this exact fixture. The current cast also misses the target, so character
geometry alone cannot explain the integrated GPU cost. No billboard or new LOD
system is introduced merely from the triangle count. Long sessions, imported
terrain, other adapters and human readability at tactical zoom remain unmeasured.

Reproduce on a desktop with a hardware driver and X11 display:

```sh
PW_GPU=hardware CHARACTER_HORDE=1 pnpm test:e2e tests/e2e/character-horde.spec.ts --workers=1
```

On this PRIME laptop, prefix with `__NV_PRIME_RENDER_OFFLOAD=1
__GLX_VENDOR_LIBRARY_NAME=nvidia` for the RTX 4050. Without it the probe selects
Intel. The hardware option uses a headed Chromium; normal automated tests retain
SwiftShader and skip this optional probe. All timings include bloom, grading and
the normal scene lighting; they are not isolated character-only GPU timings.

## Tactical character detail (2026-12-08)

The camera selects a clustered index beyond 65 m orbit distance, restoring full
geometry below 55 m. Portraits always use full geometry. Colour and shadow passes
share the chosen topology; no simulation rule changes. Empty batches skip drawing.

The same 40-survivor/256-infected reference fixture now submits 476,740 character
triangles per colour pass instead of 1,642,656 (71% fewer). Attributes are shared;
only the additional index buffers and geometry wrappers are allocated.

Final sequential comparison, 1080p/high/post enabled, after the complete test suite:

- Intel full detail: frame p50 57.8/60.8 ms and GPU p50 55.30/57.84 ms (day/night).
- Intel tactical detail: frame p50 52.7/52.3 ms and GPU p50 50.18/49.65 ms.
  Frame p95 is 74.9/75.3 ms, versus 87.1/91.3 ms with full detail.
- RTX 4050 tactical detail: frame p50 16.7 ms for both scenes; GPU p50 4.50/4.58 ms.

The Intel displayed interval improved about 9% by day and 14% at night in this
comparison; it still yields only about 19 fps at these forced settings. This is
not a 71% frame-time improvement or universal performance guarantee. Short samples,
thermal variation and the earlier probe's fixed-step limitations apply. Both Intel
variants include empty-batch hiding, so this comparison isolates topology selection.
The roster remains opt-in. Normal adaptive quality and world/post-processing cost
remain the next measurements before any default rollout.

[Raw samples and source hashes](art/character-reference/lod-timings.json),
[full geometry capture](art/character-reference/horde-full.png),
[tactical geometry capture](art/character-reference/horde-far.png).

Force full detail in the existing hardware probe for reproduction:

```sh
CHARACTER_DETAIL=full PW_GPU=hardware CHARACTER_HORDE=1 pnpm test:e2e tests/e2e/character-horde.spec.ts --grep reference --workers=1
```

Omit `CHARACTER_DETAIL` for normal tactical detail. The capture now renders in the
same JavaScript task as canvas readback; reading after asynchronous timer polling
could otherwise save a cleared framebuffer. Timing samples precede this extra render.

## Automatic quality and scene diagnosis (2026-12-08)

**Measurement correction:** these initial samples did not neutralize edge-scroll
or assert the camera target. They remain historical raw observations, but their
framing and causal percentage/FPS claims are superseded by the corrected followup
below. The functional resolution-floor regression and its fix remain valid.

The previous ~19 fps result forced high quality and full 1080p resolution. It
must not be presented as the normal automatic-quality experience. The optional
`adaptive-profile.spec.ts` now exercises the actual controller frame method,
including its resolution observer and real-time simulation, for normal startup
and the mixed horde. It warms up for 20 seconds and samples 180 frames. Recorded
quality/scale describe the end of the window; adaptation can continue during it.

Before the fix, automatic quality reached median 16.7/16.8 ms RAF intervals
(normal/horde), with the low tier and effects disabled at 1440x810. The governor
reported scale 0.6, but an independent renderer clamp enforced 0.75. The clamp's
comment incorrectly assumed the HTML HUD text was rasterized in the WebGL canvas.
The renderer now applies the requested scale consistently to the canvas and the
post-processing target; HTML controls remain at native size. Governor thresholds,
quality choices and gameplay rules are unchanged.

The later automatic samples reported 25.0/24.9 ms, low tier, effects off and
1152x648. CPU timings also rose, and these runs advanced different amounts of
real simulation time. They do not establish a causal before/after FPS gain or
regression. Short-run host/thermal/scene variation remains a limitation.

A separate fixed-quality comparison keeps the same high-health horde, camera,
low tier and disabled effects, with fixed simulation steps:

- At 75% resolution: GPU p50 21.44 ms, RAF p50 22.6 ms (p95 35.4 ms).
- At 60% resolution: GPU p50 17.95 ms, RAF p50 16.9 ms (p95 33.4 ms).
- GPU median is about 16% lower in that comparison. The lower resolution is less
  sharp; this trades scene pixels for headroom and does not promise constant 60 fps.

Independent full-resolution/high-tier diagnostic samples measured GPU medians
48.67 ms complete, 27.65 ms with effects AND sky environment disabled, 43.84 ms
with shadow-map updates disabled and 33.16 ms with cityGroup hidden (ground and vegetation).
A later paired shadow control recompiles lit materials as well as disabling map
updates: GPU p50 was 63.12 ms complete versus 56.47 ms without shadow sampling.
Its higher complete-scene baseline also demonstrates variation across runs; do
not compare those absolute values directly with the earlier 48.67 ms sample.
These interventions overlap and their differences must not be added. Effects
and environment deserve the next targeted investigation; disabling them globally
would change the approved appearance and is not part of this fix.

[Raw samples](art/adaptive-quality/timings.json),
[normal automatic frame](art/adaptive-quality/normal-auto.png),
[75% control](art/adaptive-quality/floor75.png),
[60% control](art/adaptive-quality/floor60.png).

```sh
PW_GPU=hardware ADAPTIVE_PROFILE=1 pnpm test:e2e tests/e2e/adaptive-profile.spec.ts --workers=1
```

The eight optional cases include automatic mode, diagnostic switches and forced
resolution controls. The regression `adaptive-resolution.spec.ts` also runs in
software CI: it deterministically feeds slow intervals and checks actual canvas
and scene-target sizes, preserved forced quality and unchanged HTML control bounds.

## Fused output and grading (2026-12-08)

`PostFx` now applies the existing grade inside Three's OutputPass, after its tone
mapping and display transfer. Bloom, sky environment, exposure, MSAA and all mood
values remain unchanged. This removes one full-screen draw and its intermediate
write/resolve. The output material is now explicitly disposed when the pipeline
is replaced; EffectComposer does not dispose added passes.

A frozen city comparison alternates legacy/new/new/legacy on the same renderer,
scene, camera and lighting. Both use high quality at full 1920x1080. Each pipeline
gets 30 warmup draws and 180 asynchronous GPU timer samples; every draw updates
shadows. It measures rendering alone, not normal frame rate or a running horde.

- Intel RPL-P GPU p50: 41.48 to 35.42 ms (about 15% lower); p95 57.31 to 49.90 ms.
- RTX 4050 GPU p50: 5.15 to 4.71 ms (about 9% lower); p95 5.37 to 4.86 ms.
- Both pipelines draw the same city; calls decrease from 175 to 174.

The frozen pre-change implementation lives only in the test fixtures. The browser
regression compares exact frozen frames at day, night and an overcast grade, and
exercises effects off/on afterwards. Both adapters differ by at most one byte
level per colour channel; no channel differed by more than two. This is expected
from removing the half-float intermediate, not an art-direction change.

[Raw timings, image differences and source hashes](art/post-output/comparison.json),
[day before](art/post-output/day-before.png), [day after](art/post-output/day-after.png),
[night before](art/post-output/night-before.png), [night after](art/post-output/night-after.png).

```sh
PW_GPU=hardware POST_PROFILE=1 pnpm test:e2e tests/e2e/post-output.spec.ts tests/e2e/post-profile.spec.ts --workers=1
```

Use the documented PRIME NVIDIA environment variables for the discrete adapter.
The visual regression runs in software CI too; only hardware timings are optional.
These short render-only samples do not establish sustained gameplay FPS. The sky
lighting remains unchanged; reducing its sampling cost would need a separate
appearance/performance comparison.

The first automatic followup was rejected after its capture showed camera drift:
edge-scroll had moved the view away from the horde. Its ~46 fps observation is
retained only under `supersededAutomaticFollowup` in the raw report and is not
valid horde performance evidence. The frozen ABBA comparison does not execute
camera-input updates and is unaffected.

The corrected probe ignores pointer input, clears keys and asserts the camera
remains at its expected target and 92 m orbit distance. Non-adaptive comparisons
also warm up for 60 fixed steps, keeping simulation advancement equal. The valid
Intel automatic snapshots ended at 1152x648, low tier/effects off: normal frame
p50 32.3 ms (about 31 fps), horde 35.1 ms (about 28 fps), with p95 44.6/68.1 ms.
These are short current-load observations, not guaranteed gameplay performance.

The corrected resolution controls also showed substantial CPU variation (14.1
versus 5.3 ms medians), so their raw GPU/RAF differences are not a defensible causal
percentage gain. No further speedup is claimed from them. The reliable result of
this round is the removed draw and the paired frozen-scene output comparison;
long-session performance on integrated GPUs remains open.

## Crowded night defense feedback (2026-12-24)

`tests/e2e/night-defense.spec.ts` now exercises genuine combat for ten fixed-step
seconds: 40 rifle survivors, 256 mixed infected, 13 walls and an exposed tower
with deliberately weakened health. Seed 4242, day 2 at 23:00, camera distance 92,
1920 by 1080, high quality and post processing on. This is a stress/review
fixture, not a valid campaign build order or difficulty measurement.

Sixty paused frames warm the scene. GPU queries sample 180 frames after four
seconds of combat; screenshots occur outside that interval. Camera, canvas,
quality, population outcome and query completion are asserted. Counts decline
through real combat, ending at 39 survivors and 149 infected. All recorded final
states match the old renderer's serialized state. Raw samples, configuration
and source hashes: [timings.json](art/night-defense/timings.json).

- Intel RPL-P, headless Chromium: GPU p50 29.98–40.73 ms across current/reference
  characters and clear/rain/snow; p95 33.12–46.82 ms. Forced high quality remains
  over the 16.7 ms GPU budget. Headless RAF scheduling is irregular, so its frame
  medians must not be presented as display FPS.
- RTX 4050, headed Chromium: clear-weather GPU p50 4.67 ms current / 4.22 ms
  reference; p95 6.80 / 4.43 ms. Both short samples held RAF p50 16.7 ms and p95
  16.8 ms. This does not establish sustained campaign performance or a relative
  advantage for either character cast.
- The initial NVIDIA headless attempt fell back to SwiftShader and was rejected
  by the probe; it supplies no hardware measurement. The headed rerun confirmed
  the NVIDIA adapter and passed.
- The identical clear/current fixture submitted at most 270 draw calls and 510
  live particles before and after. Sprite capacity remains 24. GPU p50 was
  29.41 ms before and 32.16 ms after in single Intel runs. These were not repeated,
  alternating A/B measurements and do not establish either a speedup or equal GPU
  cost; the purpose of this change is feedback readability. Snapshot/event
  instrumentation adds CPU work, with event tracking inside the sampled steps.
  Broader performance work remains open.

Reproduce on a hardware desktop, serially:

```sh
NIGHT_DEFENSE=1 PW_GPU=hardware pnpm test:e2e tests/e2e/night-defense.spec.ts --workers=1
```

For the laptop's discrete GPU, prefix with
`__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia`.
The regular CI suite skips these six hardware probes but runs the frozen-volley
visual regression and effect-priority unit tests. No new runtime assets or
rendering passes were introduced.

## City sectors and isolated render cost (2026-12-24)

The approved character preview remains opt-in. These measurements investigate
render cost without changing the simulation, material palette, animation or
lighting. They do not replace human recognition or campaign playtests.

### Dense imported buildings

`BUILDING_PROFILE=1` runs `tests/e2e/building-sectors.spec.ts` against the archived
800 m London Soho import (1,129 buildings), with 40 survivors and 256 mixed
infected frozen on a central street. It compares the original merged submission
with 160 m indexed sectors in the same renderer. Each arm receives 120 GPU query
samples in ABBA order, after 30 warm-up frames per block. GPU disjoint/software
results fail the probe. Shadows, materials, camera and resolution stay fixed.

- Intel RPL-P, high / 1920 × 1080 / post on: GPU p50 **63.43 → 50.38 ms**,
  p95 **69.65 → 57.01 ms**. CPU submission p50 **3.0 → 3.4 ms**.
- Intel RPL-P, low / 1152 × 648 / post off: GPU p50 **40.38 → 26.59 ms**,
  p95 **44.47 → 28.17 ms**. CPU submission p50 **2.4 → 2.8 ms**.
- RTX 4050, high: GPU p50 **8.16 → 6.93 ms**, p95 **8.25 → 7.00 ms**.
  CPU submission p50 **1.6 → 1.7 ms**.
- RTX 4050, low: GPU p50 **6.08 → 4.97 ms**, p95 **6.28 → 5.02 ms**.
  CPU submission p50 **1.5 → 1.6 ms**.

The high central view submits 4.19 M rather than 6.06 M triangles including
shadows, at 266 rather than 190 draw calls. The 25 sector index buffers cost
about 21 MiB; vertex buffers are shared. The gain is lower GPU work, with slightly
higher CPU submission and memory use. These frozen GPU timings are not display
FPS and do not prove 60 Hz on the integrated GPU. Maps below 512 buildings keep
the original path. See [PLAYTEST.md](PLAYTEST.md) for the pixel-order tolerance,
picking, repainting, shadow and geometry checks.

Raw reports: [Intel high](art/city-performance/sectors-intel-high.json),
[Intel low](art/city-performance/sectors-intel-low.json),
[RTX high](art/city-performance/sectors-nvidia-high.json),
[RTX low](art/city-performance/sectors-nvidia-low.json).

### Environment, post-processing and characters

`ENVIRONMENT_PROFILE=1` runs `tests/e2e/environment-profile.spec.ts` on generated
seed 4242, with the same 40/256 preview cast, 1080p/high/post on and frozen
noon/night views. Four modes run in forward/reverse order, 120 GPU samples each:
full rendering, no environment lighting, no bloom/grade, and hidden character
meshes. All retain the same MSAA target; markers and contact shadows remain in
the last mode. These are diagnostic controls, not proposed quality settings.

Intel GPU p50 at noon: full **37.79 ms**, no environment **33.93 ms**, no effects
**32.86 ms**, no characters **33.79 ms**. At night: **38.10 / 33.24 / 32.03 /
33.60 ms**, respectively. Removing character meshes saves only about 10–12% in
this fixture; a billboard substitute cannot be assumed to recover all of that
cost. Environment and post-processing matter too, but removing them changes the
approved appearance. These overlapping differences must not be added together.

RTX full p50 was **5.75 ms** at noon and **3.48 ms** at night. Its controls show
unstable relative timings (night without environment: **5.42 ms**), consistent
with changing device clocks; no causal percentage is inferred from that run.
All four modes preserved simulation, entity counts and target dimensions.

Raw reports: [Intel noon](art/city-performance/environment-intel-12.json),
[Intel night](art/city-performance/environment-intel-23.json),
[RTX noon](art/city-performance/environment-nvidia-12.json),
[RTX night](art/city-performance/environment-nvidia-23.json).

### Reproduction

```sh
PW_GPU=hardware BUILDING_PROFILE=1 pnpm test:e2e tests/e2e/building-sectors.spec.ts --workers=1
PW_GPU=hardware ENVIRONMENT_PROFILE=1 pnpm test:e2e tests/e2e/environment-profile.spec.ts --workers=1
PW_GPU=hardware ENDURANCE_MAP=tests/fixtures/imported-city/london-soho.json.gz ENDURANCE_MINUTES=12 pnpm test:e2e tests/e2e/imported-endurance.spec.ts --workers=1
```

Use a visible hardware browser for sustained display-frame measurements. On
this hybrid laptop, RTX selection also requires
`__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia`; verify the adapter
in the output. Do not run other GPU probes or heavy builds simultaneously.
The compressed import and provenance are in `tests/fixtures/imported-city` and
are test-only, not part of the shipped game. © OpenStreetMap contributors, ODbL.

### Sustained-session gate

The imported endurance probe runs the normal adaptive controller for 12 minutes
with 40 survivors and 256 mixed infected on the archived London map. Test-only
high health retains the stress population; it is not a campaign balance test.
Each minute records real display-frame intervals, CPU submission, simulation
progress, quality/resolution, entity counts and Three.js resource counts. GPU
timer polling is excluded because it disturbed frame pacing in the preflight.

The final execution results and remaining limits for this change are recorded
in [PR #161](https://github.com/gamestudio42/afterfall/pull/161). That validation
must pass before merge. Stable geometry/texture counts do not certify total RAM
or VRAM use, and this controlled session does not replace human play or broader
hardware coverage.
