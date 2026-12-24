# Roadmap

## Done — MVP vertical slice (phases 1–6)
- [x] Phase 1: procedural city (about 30 blocks, about 100 buildings), RTS camera, building selection and info panel, day and night lighting
- [x] Phase 2: survivors, box selection, squads, click-to-move, A* pathfinding, health indicators
- [x] Phase 3: loot, scavenging with ambushes, carrying, storage and stock HUD
- [x] Phase 4: building conversion, walls, gates, towers, farms, wells, task automation, food and water, beds
- [x] Phase 5: walkers, runners and brutes, perception and noise, hordes with weakest-wall pathing, combat with ammo, structure destruction, retreat
- [x] Phase 6: clock and speeds, night waves, alerts, events, policies, save/load and autosave, victory and defeat, main menu, pt-BR and en

## Done — balance pass and minimap
- [x] Second scripted player that walls the base in, and a seed sweep tool (`pnpm sweep`)
- [x] Window fire from settlement buildings, tower guards that help when the attack is out of reach
- [x] Cheaper walls, stronger nights 4 and 5, a little ammo in homes
- [x] Clickable minimap
- [x] GitHub Actions CI (typecheck, unit tests, build, E2E) and GitHub Pages deploy from `main`
- [x] Linux desktop shell (Electron) packaged as a snap, with a CI smoke test

## Done — real maps (OpenStreetMap)
- [x] Importer in `@afterfall/world` (`cityFromOverpass`): real building outlines, types from tags and points of interest, floors from `building:levels` or `height`, road center lines, parks, doors facing the nearest street, horde entry points where streets leave the map
- [x] Simulation, navigation and window fire on polygon footprints; saves embed the imported map
- [x] Extruded footprints in the renderer, outline selection, roads as ribbons, polygon minimap
- [x] New game: preset places, address search (Nominatim), area size, download from Overpass with browser cache, ODbL attribution in game

## Done — sound, impact effects and a balance instrument
- [x] `@afterfall/audio`: sound table and event mapping kept pure, a director that reads `sim.fx` and `sim.state.alerts`, 9 effects, 2 ambience beds with crossfade, voice caps, minimum interval per sound, volume and mute in the HUD persisted in `localStorage` (decision 19)
- [x] Impact particles instanced from the same events as the sound: one `InstancedMesh`, additive blending as the fade, deterministic RNG (decision 20); later replaced by the flipbook burst
- [x] Bots that build a workshop and an economy (farm, well, second shelter), a sweep that takes its options (`pnpm sweep 20 1 fort craft,econ`), a probe that proves the bot really builds, and `docs/BALANCE.md` with four measured experiments
- [x] Chromium flags against timer throttling in background tabs, so the frame-dependent E2E specs stopped being flaky

## Done — campaign, research and a ledger

- [x] **Research is a tree of capabilities, not multipliers.** Twelve nodes in four branches, from preserves and cisterns to floodlights and the cure, in `packages/content/src/research.ts`; points come from searching knowledge buildings and from a standing laboratory, and the lab is a plain building conversion so the engine of research is never locked behind research. `sim.unlockTech` refuses a node without its prerequisite or its points, and every node has a mechanical hook in the systems: meals, wells, carry weight, repairs, ammo, loot, accuracy, tower range, medicine dose and lab output.
- [x] **The cure is the ending.** 12 medicine and 12 research to start, then one step per dawn while its lab stands; `outcome.reason` gains `cured`, and the campaign runs twelve nights instead of five (`nightsToWin`), with the horde table extended to ten nights and a flatter extrapolation after it.
- [x] **A ledger answers "what did the day cost?".** `sim.produce` and `sim.consume` also count into `state.econ`, which rolls into `yesterday` at dawn; the panel shows produced, consumed, stock and days of stock per resource and names the bottleneck. Measured arms and the open mid-game problem are in [BALANCE.md](BALANCE.md).
- [x] **Saves carry research, the cure and the ledger.** `SAVE_VERSION` 2 with a migration that gives an old save an empty tree and an empty ledger, and a test that round-trips all three.

## Next
0. **The instrument can answer the campaign question now, and the answer is "not for survival".** The scripted player plays a real build order after three bot bugs were fixed (workshop asked for the shelter's own building, a strict if/else chain that skipped the towers when no building was searched yet, and an `hp > 0` filter that excluded every unconverted building), and A* stopped expanding the whole grid for unreachable destinations (400 s → 13 s per slow seed). Measured over twelve nights, seeds 1–60: **24/60 with the research tree and 25/60 without** — a dead heat on wins, and a different ending in every win, because the tree is what turns survival into a cure. The tree therefore buys the ending, not the survival; making it matter defensively is a content decision that now has an instrument to measure it. Details in [BALANCE.md](BALANCE.md) and [PERF.md](PERF.md).
1. **Balance with real play.** Follow [PLAYTEST.md](PLAYTEST.md) to collect human playtests and set a target win rate per difficulty. The scripts can already craft ammo and build an economy, and the measurements say ammo is **not** the bottleneck: difficulty has to come from the early economy, structural defence or nights 3–4, not from the last horde (see [BALANCE.md](BALANCE.md)). Any claim smaller than ten points needs 60–100 seeds per arm.
2. **Region overlays** (logistics, power).
3. **Real maps, next steps.** Done: multipolygon buildings with courtyards, street widths from OSM's own tags, and **water and railways** (a second, optional Overpass request: lakes, rivers mapped as areas with islands, rivers and canals mapped as lines, and `rail`/`light_rail`; the grid gets `CellKind.Water`, which nobody crosses or builds on, and `CellKind.Rail`, which is walkable but not buildable; a street across water is a bridge and stays a street; tunnels, culverts and trams are ignored). Open: a map view (MapLibre) to pick the area by dragging, a road graph for long trips on large areas, an offline importer for bigger regions, and the sea (`natural=coastline` is not read). Bridge decks with parapets are already rendered; mapped barrier-equipped railway level crossings now have raised roadside arms and rails remain visible over asphalt.
4. **Logistics and policies.** Done: a full store now refuses the harvest instead of losing it silently (`stats.wasted`, `alert.storageFull`, a column in the ledger), a `haul` task moves the excess of a store above `policies.haulAbove` into one with room, the policy is in the drawer, and the task queue has a panel with priority arrows. Open: "keep N food" (there is nothing yet that spends food outside meals, so the policy would either starve the settlement or do nothing), and a haul that pulls from a *production* site rather than from another store.
5. **The research tree, deepened.** Twelve nodes in four branches shipped with decision 25 — preserves, cistern, rations (survival); scaffolding, forge, salvage (construction); armory, marksmanship, floodlights (defence); serum, lab, cure (society) — so the tree itself is no longer the work. What is missing is the branch the game has no system for yet: **energy** waits on the power network (item 6), and the other four stop at four nodes each, which is two meaningful choices per branch, not a tree a player plans a run around. Deepen after the playtest says which branches are actually being taken.
6. **Energy and water networks**, vehicles.
7. **Performance: hardware horde timing is available; integrated GPU rendering remains open.** The simulation is under 1% of a frame with a horde (0.164 ms per tick with 256 infected), a 1.2 km map with 1,553 buildings builds in 845 ms and draws in 19 calls, and the two structural items — a worker thread and aggregated distant hordes — are rejected on those numbers rather than deferred. The character-roster probe now measures 40 survivors and 256 infected at 1080p: the RTX 4050 meets 60 Hz, while Intel RPL-P remains below target at forced high quality. Integrated GPU cost and broader hardware coverage remain open. Details in [PERF.md](PERF.md).
8. **Settlements and diplomacy:** the "rebuild society" stage.

## Done — art and asset pipeline (ArtCraft apps and Blender)
- [x] **Surface textures.** Four tileable maps (concrete, asphalt, grass, rust) generated by `tools/make-textures.ts`, applied with world-space UVs on buildings and the merged ground; a missing file falls back to the flat colour.
- [x] **Flipbook impact effects.** The `hit_sparks_final` render packed into an atlas and played by the burst pool, replacing the procedural gradient (0.081% of the screen before).
- [x] **Low-poly prop kit in Blender.** Car, dumpster, fence, sign, lamp post and barrier (12–148 triangles, 30 KB), instanced per part; 324 props placed deterministically on the default map.
- [x] **Survivors with a real silhouette.** `walker.glb` (244 triangles) instanced in place of the capsule, three draw calls for the whole squad.
- [x] **Night look.** Lamp-post halos in one `InstancedMesh` and fog that closes in after dark. No bloom pass.
- [x] **HUD and minimap.** Inline SVG resource icons, horde entry markers on the minimap after dusk, and a rendered survivor portrait in the side panel.
- [x] **A pipeline with a contract.** `manifest.json` with size and `sha256`; `pnpm assets:check` re-derives byte budget, PNG header, alpha channel and GLB header from disk and runs in CI.
- [x] **`tools/effectcraft/bake.sh`.** One command from recipe to shipped atlas: it builds the comp, renders the PNG sequence, renames EffectCraft's literal `f_%05d_00000.png` pattern into something ffmpeg reads, keeps every Nth frame from an optional offset when a sheet ships part of the render, reports per-frame alpha coverage, packs the sheet, and prints the atlas sha256 against the one read *before* anything wrote. `pnpm assets:vfx <recipe> <atlas_name> --cell N --cols N --rows N [--src N] [--every N] [--offset N]`. Proven by rebuilding the strike and the muzzle flash from their recipes and matching the shipped bytes exactly (`961a76cd…`, `29f82024…`) with `git status` left empty, and by refusing a wrong grid before writing anything (exit 1). Its counter-example is the noise ring: its recipe renders 30 frames while the shipped sheet is 8, and no `--every 4 --offset N` reproduces its bytes — `--offset 1` is refused outright because the last sampled frame is empty — so that recipe no longer describes how that atlas was made. Coverage matches to within 0.3 points, so it is visually the same sheet; the point is that the tool says so instead of shipping a different one. Two mistakes it owns, both made by hand once: the literal filename pattern, and a `--generator` that duplicated the builder's own suffix. A third was caught in review of the tool itself: comparing the new sha with the manifest *after* the packer rewrote it always answers "reproducible".
- [x] **A flipbook per event.** Shots play a white-hot muzzle flash over a shock ring, deaths a cloud of dust and dried blood, work ticks pale dust, infected strikes four claw streaks raked over an impact flash, gunfire a ring spreading over the ground to the radius that pulls infected (45 m pistol, 70 m rifle), and a fallen wall, tower or gate a dome of rubble dust with masonry thrown up, all rendered in EffectCraft from recipes in `tools/effectcraft/`; the spark is left to hits. Clouds blend normally and replace the particles of their event, the strike replaces its particles too and mirrors every other slash, noise rings lie flat and merge when shots come from within 10 m (three alive at most), collapses are capped at four, and construction dust is capped at six alive so a busy site never takes the slots shots and deaths need (decision 21).
- [x] **`tools/make-flipbook-atlas.ts`.** Packs a raw RGBA sequence into an atlas, rejects an empty frame and records grid and per-frame coverage in the manifest. Soft effects ship at 96 px cells or every other frame when 128 px would cost more than 100 KB.
- [x] **The strike was the weakest flipbook, and now it is not.** Each of the seven effects was measured with one camera, a paused simulation and a baseline of two identical frames (0.00% of the pixels differ) against an empty effect pool, at the combat zoom (60 m) and the default one (170 m). The old three-stroke sheet owned 0.04% and 0.01% of the frame with a mean contrast of 89 and 45 — the least of the six atlas effects at both distances, on the event the player sees on every infected strike. `tools/effectcraft/melee_swipe.build.json` was rebuilt with four thick staggered claws over an impact flash and embers: peak cell coverage 9.4% → 52.7%, every frame carrying content (the old sheet started at 2.9% and ended at 2.5%, so it blinked out mid-life), 59 KB in a 5 by 2 sheet, `MELEE_SIZE` 3.4 → 4.0 m and the life 0.24 → 0.30 s to match ten frames at 30 fps. The strike now owns 0.21% and 0.03% with contrast 140 and 131: fifth and third of the seven, up from last. Capture in `docs/art/melee.png` (`MELEE_SHOT=1`). The same measurement had put the muzzle flash last and it was rebuilt next, in the bullet below; the run-to-run noise of the method is about 15% at the combat zoom, measured by leaving the spark untouched and reading it twice (0.29% and 0.25%).
- [x] **The muzzle flash follows.** It fires on every single shot and owned 0.07% of the frame at 60 m with a mean contrast of 119 — the least of the seven once the strike was fixed. `tools/effectcraft/muzzle_flash.build.json` was rebuilt from two orange stars over a small core into a white-hot core, a six-point burst, a nine-point flare and a shock ring that keeps growing as the flare collapses: peak cell coverage 30.5% → 57.2%, first frame 18.6% → 24.8% (so the flash never starts empty), six frames instead of four, 75 KB. `MUZZLE_SIZE` 2.6 → 3.0 m and the life 0.11 → 0.13 s to match six frames at 30 fps. It now owns 0.16% with contrast 136 at the combat zoom (2.3 times the area) and at the default zoom the counted area is unchanged at 0.02% while the contrast rises from 96 to 128 and the box grows from 24×17 to 26×20 px: a flash that brief is a punctuation, and being legible at 170 m is its ceiling. Capture in `docs/art/muzzle.png` (`MUZZLE_SHOT=1`). The weakest by area is now the construction dust at 0.15% / 0.02%, which is deliberately quiet and capped at six alive.
- [x] **Textured ground keeps its colour.** The ground materials kept their flat colour under the map and were darkened twice (asphalt at sRGB 10 instead of 52); each now takes a tint derived from its map's mean, pinned by a test.
- [x] **Facades, roofs and a parapet.** `tools/blender/facades.py` bakes four facade modules in Cycles from real geometry (residential brick with boarded windows, office ribbon glazing, corrugated industrial, a storefront with roller shutters for the ground floor of shops) and a tar roof with vents, each with a lit-window mask; `tools/pack-facades.ts` ships them as JPEG (110 KB for all nine). Buildings get a cornice and parapet, facades follow the perimeter in 12.8 m modules shifted per building, and at night only settlement buildings light their windows (decision 22). Captures in `docs/art/city_day.png` and `city_night.png` (`CITY_SHOT=1`).
- [x] **Sidewalks, curbs and doors.** Blocks wear baked concrete slabs (tinted, cracked, mossy joints, the odd one missing) and a curb at the edge; imported maps get a sidewalk ribbon along every road. Every building has a front door with a canopy and a step, placed by casting from its entrance back to its wall, so it is where survivors actually go in; three draw calls for the city. Close capture in `docs/art/city_street.png`.
- [x] **Rooftop kit.** `tools/blender/roof_props.py` makes five pieces (water tank, AC unit, stair bulkhead, antenna, mushroom vent; 48–264 triangles, 41 KB in all), and `placeRoofProps` dresses each roof by its building: bulkheads from three floors up, tanks on homes, AC units on shops and offices, vents and the odd antenna anywhere, inside the parapet, apart from each other and square with the first wall. Same instanced loader as the street kit: one draw call per piece and material.
- [x] **Units walk instead of sliding.** Both models ship six baked poses of a stride plus a standing pose (`pose0`…`pose6`) from `tools/blender/survivors.py` and `infected.py`, and the renderer picks one per unit from the distance it has travelled — a unit that has not moved gets the standing pose, because freezing it on the contact pose left the squad permanently mid-lunge with its feet 0.9 m apart (measured model depth 0.947 m walking against 0.491 m standing) — the planted foot stays with the ground, where a clock-driven phase slides whenever the simulation changes speed. No skeleton: `InstancedMesh` cannot carry one and one `SkinnedMesh` per unit would cost a draw call per survivor. Costs `poses x materials` draw calls: measured 52 standing and 75 with thirty-three infected spread over the seven poses, against 1,141 KB → 1,372 KB of art (survivor 21 → 123 KB, infected 28 → 157 KB). The first attempt drove the cycle with `sin(2πi/6)` and produced two distinct poses out of six — `sin(60°) == sin(120°)` — so the cycle is a table of six gait keys; the exporter prints each pose's foot positions and its distance from pose 0 to prove they differ (0.26 m to 0.97 m). Survivors had no model script at all before this: `walker.glb` came from a one-off experiment. Seeing them walk also exposed the unit scale: at 1.9× life size a survivor was 3.65 m tall against a 1.41 m car, so units are now drawn at 1.0 and the default camera distance moved from 170 m to 120 m to keep them readable (decision 9). `tools/blender/infected.py` builds one hunched silhouette (504 triangles, 28 KB, three materials) and the renderer instances it in place of the capsule, three draw calls for the whole horde. The kind is not modelled: `INFECTED[kind].scale` and `.color` already separate walker, runner and brute, and the skin is the only part that takes the tint, so a horde reads at distance without three meshes to keep in sync. The eyes are the only emissive surface, which is what makes them visible after dark. The capsule stays in the scene and is hidden only once the GLB lands, so a missing file costs a silhouette and nothing else. `tests/e2e/infected-shot.spec.ts` asserts the swap; `INFECTED_SHOT=1` captures `docs/art/infected.png` (decision 23).
- [x] **Frame cost probe.** `GameController.cost` and `tests/e2e/perf.spec.ts` split simulation from render; results and their limits in [PERF.md](PERF.md).

Two constraints learned the hard way still apply to every new asset:

- **No video with alpha reaches either engine.** Godot 4.7.2 has no `VideoStreamWebm`, and an OGV transcode loses alpha (`Requested planes not available`). Anything animated goes PNG sequence → atlas → flipbook, never a video file.
- **No asset enters the repository unverified.** Every asset is listed in `manifest.json` and checked by `pnpm assets:check`; a render once claimed by an agent was fabricated and left no file on disk.

## Done — the five built structures have models

- [x] **Walls, gates, towers, gardens and wells are no longer one box.** `tools/blender/structures.py` builds the kit in metres to the simulation's own footprints (a cell is 2 m): a 2 m concrete wall with timber banding and a ruined parapet, a gateway with posts, a lintel and a barred leaf, a 6 m watch tower with railed platform, ladder, sandbags and roof, an 8 m garden of five raised beds with cabbages, fence, barrel and crate, and a stone well with an A-frame, windlass, rope, bucket and canopy. 144 to 1,820 triangles each, 218 KB in all.
- [x] **The renderer loads one instanced mesh per material per kind** (`loadStructureModels`), keeps the old box drawing until they land and if any file is missing, and picks a structure across every model. Gates read their neighbours in the navigation grid to decide whether the leaf runs north-south, so a gate in a north-south wall is not drawn sideways. Blueprints keep the box as a translucent ghost of the right size.
- [x] **Metal stays at 0.15 metalness.** Three.js here has no environment map, so the first export rendered every steel bar black; the same reason the towers' roofs and the gate leaf looked dead.
- [x] **Walls and gates follow the line they are built in.** The model is authored east-west, so a piece in a north-south run was drawn as a row of slabs lying across it, with the timber faces in the wrong plane; the neighbours in the navigation grid now decide the quarter turn (`axialYaw`, unit-tested). The construction ghost wears the same footprint and the same axis, so a wall being raised is a thin slab along its line instead of a blue cube. A junction needed one more piece of thinking: a slab only fills its own axis, so at an L or T the second run stopped at the cell edge and left a shoulder-wide notch. A cell with neighbours on both axes is drawn as a solid cell block — the first attempt drew both slabs crossed, which closed the notch but left two dead arms poking a metre out of every corner like battlements. The slab also went from 0.42 to 0.50 m thick, because next to a 1.92 m survivor the old one read as a fence panel. Captures in `docs/art/structures.png` and `docs/art/structures_walls.png`, and `campaign.spec.ts` asserts the five models load instead of silently falling back to the box.

- [x] **The streets carry wear, and the blocks speak their own language.** Three layers, one per decision: street wear as a single merged mesh (cracks, patches, oil, rubble, weeds through the kerb joints, drifted litter; an 8-tile atlas from `tools/make-decals.ts`, three thousand pieces in one draw call), a building's state on the street (grey and debris at the door once picked clean, swept doorstep and a flag in its function colour once taken), and district props (a container for the industrial blocks, crates for the commercial ones, an ambulance on any block with a pharmacy). Captures in `docs/art/street_wear.png`, `street_wear_close.png`, `settlement_day.png` and `settlement_night.png` (`STREET_SHOT=1`, `SETTLEMENT_SHOT=1`).

## Done — characters rebuilt on a skeleton

- [x] **One continuous body, posed by a skeleton, baked to morphs.** `tools/blender/characters.py` authors the body once as lofted rings bound to eleven bones, two bones per ring across a joint, so a knee or an elbow bends as skin; the old figure was rigid segments, six sides to a limb. Legs are solved by two-bone inverse kinematics from a foot path on the ground, so a planted foot stays planted; spine, arms and head are posed from angles. Survivors wear an open jacket, a pack with a bedroll, straps, a belt and a pouch; the infected are hunched, with a torn sleeve, a bare foot, a slack jaw and dried stains. 1,194 and 988 vertices, 486 KB and 401 KB, both under the 512 KB ceiling.
- [x] **Gaits that cover their ground.** Eight walk keys and twelve run keys (eight flattened the knee, where the shin swings a right angle in an eighth of a cycle), with heel strike, toe-off, pelvis bob, sway and counter-rotation, and arms swinging against their legs. Each gait's stance sweeps exactly the distance the renderer advances per cycle (asserted in the generator), and the survivor's cycle went from 1.65 m to 2.5 m: at 3.1 m/s that is 2.5 steps a second, a jog, where it used to be 3.8, a scurry. The infected walker drags its right leg; the runner claws forward.
- [x] **Standing is not freezing.** Idle blends breathing with an occasional shift of weight and a look over the shoulder; being hit has its own pose; starting, stopping and turning ease in. Trousers and hair take a colour per person as jackets and skin already did, and the infected's kind colour is pulled most of the way to a corpse's pallor, so the horde is no longer neon. Captures in `docs/art/characters.png` and `characters_attack.png` (`CHARACTER_SHOT=1`); pose sheets from `tools/blender/characters_preview.py`.
- Facial planes and matching identity portraits received a close-inspection pass (below), followed by body/face profiles and three survivor hairstyles. Infected vary in height, depth, mirrored gait, lean and sway. Deaths have an articulated collapse and temporary remains.

## Done — combat presentation and aftermath

- Survivor and infected rigs have knee-buckle and grounded fall poses. Visible lethal
  deaths retain the character briefly; retreating infected and people indoors do not
  leave false bodies. Infection transformations retain their existing presentation.
- Remains use the existing material batches, with at most 48 retained for eight
  simulation seconds and a two-second dither fade. Living units take priority at
  batch capacity. Pause stops the fall and fade; loading a map clears the pool.
- Soft contact shadows anchor living characters to the ground in one draw call,
  including at quality levels without directional shadows. Mounted survivors are excluded.
- Distant world sounds lose high frequencies gradually; nearby effects and interface
  alerts stay clear. Combat rules, perception, navigation and saves are unchanged.
- Still open: human review of movement and sound, representative GPU timing and
  broader character designs beyond the shared topology. Close-up facades and
  inspection surfaces received the pass below. Scripted captures do not establish
  AAA quality or a 60 fps hardware result.

## Done — visual identity and inspection detail

- Survivor portraits match each person's world skin, clothing and hair colours,
  including infection tint, with cached offscreen rendering and warm/cool lighting.
- Shared character meshes have clearer brows, cheeks, eyes and hairlines. Runners
  are shallower and brutes deeper; the existing rig, animation bank and batches remain.
- Residential and office windows gain shallow upper-floor frames aligned to the
  facade bays. Ground-floor entrances stay flush. Glass has a separate roughness
  response that dulls with decay, using existing textures and material groups.
- Survivor, building and event panels share warmer headings, clearer sections and
  action rows. Individual inspection has an identity card and recessed skill values;
  the portrait-layout close control stays opaque above scrolling content.
- Next: human readability review in motion, further character designs if needed,
  and hardware GPU timing before higher-resolution facade maps or more render passes.

## Done — first character variety pass

- Three independently selected body and facial profiles vary survivors and infected
  without changing skeleton lengths, weapons, locomotion or gameplay.
- Survivors have close-cropped, side-swept or tied hair, with the same shape and
  colours in world rendering and portraits. Saved IDs keep these choices stable.
- Authored shape offsets preserve equipment size and fallen ground contact. The
  survivor adds at most two populated material batches per render pass; infected
  retain their existing batches. Both GLBs together add 40,936 bytes, without textures.
- Shared clothing/topology is still apparent. More distinct outfits, facial features,
  recognition in motion and representative GPU timing remain future review topics.

## Next — art

The approved grounded direction is now a playable **Characters v1** preview in
`?characters=reference`: three wardrobes, three hairstyles, stable portraits and
save/load appearance, and distinct walker/runner/brute anatomy. The editable
Blender lineup and captures are in `docs/art/character-reference`. Locomotion,
combat and falls are verified automatically, including outfit-specific grounding.

**Next gate: integrated GPU horde cost.** With 40 survivors and 256 mixed infected
at 1080p/high/post on, the RTX 4050 holds 60 Hz; Intel RPL-P takes about 52–54 ms
per frame with the preview versus 48 ms with the current cast. Keep the new
roster opt-in. Measure reduced distant detail and normal adaptive quality before
default rollout. Human recognition in motion and broader hardware remain open.
See [PERF.md](PERF.md) for the controlled fixture and limits.

The goal before the first human playtest is a coherent, finished-looking city.
Done so far: facades, roofs, parapets, sidewalks, curbs, doors and the rooftop kit.
The inspection pass now rebakes all four facade families and lit-window masks
at 80 px/m (1024 px wide), retaining the authored style and tactical appearance.
Paired Intel/RTX samples found no material frame-cost increase in the frozen
scene; the tradeoff is 216 KB transferred and approximately 26 MiB more GPU
texture storage. Captures, measurements and limits are in [PLAYTEST.md](PLAYTEST.md).

1. **Broaden hardware coverage and lower the integrated GPU cost.** The Characters v1 probe covers a full mixed horde on RTX 4050 and Intel RPL-P. The discrete GPU meets the target in this fixture; the integrated GPU does not at forced high quality. Short automatic-quality and scene-cost samples are now recorded in `PERF.md`, and the inconsistent resolution floor is fixed. Imported maps, sustained sessions and broader hardware still need measurement.
2. **Bloom, grade and a sky environment: shipped and included in the character hardware probe.** `packages/renderer/src/post.ts` draws the scene into a half-float MSAA target, blooms what is over the moment's threshold (lamps and lit windows at night, only highlights by day), tone maps, then grades (split tone, saturation, contrast, vignette) by the hour. It and the sky environment are off under a software rasteriser (the environment alone took a SwiftShader frame from 334 to 523 ms and the e2e job past its timeouts), so CI and the probes cost what they did, and F4 or `?post=on|off` override it (decision 46). The light changed with it: a prefiltered sky lights by the normal, the hemisphere fill dropped from 1.6 to 1.0 by day so shadows have depth, and the moon rose from 1.0 to 2.3 so the night reads. The new probe includes the complete chain; an isolated effect-cost breakdown remains open, with item 1.
   - **Contact shadows.** A skirt around every outline and inside every courtyard, dark at the wall and gone a few metres out (`contact.ts`), in one geometric batch. Units have local foot contact (`unitContact.ts`); substantial street props now have a static footprint batch (`props.ts`), including when sun shadows are disabled. These approximate local occlusion without a screen-space pass. Wider hardware cost and terrain discontinuities still need inspection before considering a more expensive technique.
   - **A sky and a city beyond the map.** A dome with a gradient by the hour, sun or moon, drifting clouds and stars, drawn only when the camera tilts low enough to see it (the minimum pitch went from 0.45 to 0.24 rad; before, the camera never saw the horizon). The fog takes the sky's horizon colour. Past the map's edge, plain volumes on a loose grid thin out with distance and leave the corridors where streets exit clear (`sky.ts`).
   - **Weather, picture only.** Clear, overcast, rain or fog per day from the seed, always clear on day one (`weather.ts`). It eases in, dims the sun, pulls the fog in, greys the sky, drains the grade, wets the asphalt and draws rain as line segments moved in the vertex shader. The simulation does not know it rains, so no balance number can move; whether weather should cost something (vision, noise radius) is a design question for after the playtest. Rain and wind audio beds now follow the weather through the ambient planner.
   - **HUD and menu.** The top bar's parts sit in wells and fit at 1440 px (the research button used to be cut off), a strip under it shows where the day stands, the day's weather is named beside the clock, and the menu shows the city at night behind its card. Side panels and modals were not redesigned.
   - Measured under SwiftShader, warmed up and alternated: the outskirts cost about 4% of a frame and the sky about 5% when in view. Captures: `docs/art/sky_clear.png`, `sky_rain.png`, `sky_fog.png`, `sky_night.png` (`ATMOS_SHOT=1`).
3. **A facade texture** and a single atlas for the surface maps; today each map is its own file.
4. **Billboard atlas at distance versus GLB up close** for survivors and infected, decided by draw calls and frame time with forty units on screen.
5. **Crowded night defense: scripted review complete; human playtest open.** A 40-survivor/256-infected fixture now runs real movement, fire, a tower collapse and deaths in clear weather, rain and snow with both character casts. Combat sprites take priority over secondary effects, and local night gains reduce volley glare. See `PLAYTEST.md` and `PERF.md` for captures and hardware limits. Survivor markers now use smaller ordinary diamonds and lower night gain, with stronger selection/infection cues; see the separate marker review in `PLAYTEST.md`. Human recognition of infected kinds in dense motion, marker overlap at wide zoom, imported-city defenses and a sustained campaign remain open. Workshop work now keeps its existing tool sound without emitting construction dust; build, conversion and repair retain the dust. Farming already had separate feedback. See `PLAYTEST.md`.
6. **Review infected kind recognition in motion.** Characters v1 now has authored runner/walker/brute anatomy in one shared mesh using a signed shape target. Character-only indirect light now retains clothing and anatomy in night shadows, with unchanged daytime and environment comparisons; see `PLAYTEST.md`. Human readability and distant detail remain to be evaluated before the preview becomes the default.

## Budget

Every art item has to be measured against a declared ceiling, otherwise "looks better" wins every argument:

- **Initial payload ≤ 1.5 MB.** The JS bundle is 976 kB raw and 276 kB gzip (2026-11-05, up from 869/245 kB before the art pass). Art is not part of it: every map loads after the first frame and the renderer keeps its flat colours until it lands.
- **Streamed art ≤ 8 MB, 512 KB per file** (raised from 1 MB on 2026-11-06 for the city pass). `public/art` is 5546 KB after the six flipbooks, the facade, sidewalk and door bake, the rooftop kit, the two unit models with their walk poses; `pnpm assets:check` enforces both numbers. Atlases are shared and tiled, and nothing ships per object.
- **60 fps at 1080p** with about 100 buildings, forty survivors and one night horde. Shadows, bloom and particle counts are the three knobs that move this number.
- **Audio and large textures stay out of the bundle:** sound streams from `public/sfx` (372 KB), and no texture over 64 kB is inlined.
- An asset that cannot be measured against these numbers does not ship.
