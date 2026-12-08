# Grounded character roster

Characters v1 expands the survivor/walker direction approved on 2026-12-08.
It serves community recognition (pillar 4) and readable night threats (pillar 2)
during inspection, scavenging and defense. The user reference board guides human
proportions, practical clothing and wear; it is not redistributed as game texture.

Play with `?characters=reference` on the normal game URL. It loads the reference
GLBs and allows an 8 m inspection zoom. New games and existing saves work on both
generated and imported cities. Selection remains URL-only; the default cast is
unchanged. Hardware results below support keeping this opt-in until integrated
GPU performance is addressed.

## The roster

- **Field:** open canvas vest, four pockets, neck wrap, fitted pack and bedroll.
- **Scout:** light shirt, rolled hood, fitted diagonal strap and shoulder bag.
- **Utility:** short work vest, broad patch pockets, belt pouches and tool roll.
- **Hair:** crop, swept crown or tied bun. Hair, body/face profiles and outfit use
  independent stable choices from the existing entity ID. These are cosmetic
  combinations, not classes or perks. Portraits and remains select the same parts.
- **Infected:** the walker retains the approved anatomy; runners have a narrower
  chest, jaw and sinewy limbs; brutes gain chest depth, shoulders, forearms and
  knuckles. Joint locations, gameplay size multipliers, speed and combat stay intact.
- Sleeve roots follow the changed chest width so the runner's shoulders stay
  attached. Survivors fall forward onto a shared contact surface: a back-first
  fit against the field pack left a packless scout 17 cm above the ground.

[Survivors in neutral review light](roster-survivors.png) ·
[Infected in neutral review light](roster-infected.png) ·
[The lineup in the city](roster-city-day.png) ·
[Night lineup](roster-city-night.png) ·
[Grounded remains](roster-grounded.png)

Earlier direction-pair captures are retained as historical comparison:
[old portrait](current-portrait.png), [approved reference portrait](reference-portrait.png),
[approved pair front](reference-studio-front.png) and [back](reference-studio-back.png).

## Geometry, materials and batching

The head adapts the CC0 MakeHuman base mesh to the existing 17-bone rig. Body,
clothes, fingers and equipment are authored for Afterfall. Fingers are shaped
geometry fixed to hand bones, without separate finger animation.

Both GLBs share three relative PNG files: a neutral 512 px skin map, 128 px fabric
albedo and 128 px weave normal. They ship with the application, without third-party
runtime requests. Vertex paint retains localized wear and per-ID colour. The
exporter removes embedded image buffer views and repacks aligned geometry views;
all accessor references are remapped. The manifest covers every map and GLB.

Only the selected wardrobe/hair parts receive instances. Namespaced material
families keep world tinting and portrait materials consistent. Infected anatomy
adds one vertex offset and uses the third component of the existing instance
shape attribute; the textured/tinted path stays within WebGL2's guaranteed sixteen
vertex attributes. Mirrored infected and shadow depth use the same shape.

- `walker.glb`: 428,528 bytes; 8,337 triangles across all optional parts and weapons;
  21 material parts. A person renders only their selected parts.
- `infected.glb`: 312,124 bytes; 5,434 triangles; 9 material parts, plus mirrored
  batches at runtime.
- The two GLBs plus shared maps total 849,613 bytes, 15,219 bytes below the previous
  textured pair. All 67 manifest assets total about 6,021 KiB. The 512 KiB file and
  8 MiB total ceilings are unchanged.

## Validation and decision

`character-roster.spec.ts` captures all three wardrobes and infected kinds in a
real street, under day/night lighting and separately in neutral review light.
It checks selected batches, uploaded anatomy weights, vertex-attribute capacity
and six retained bodies. `character-variety.spec.ts` checks both casts, portrait
identity and stable wardrobe selection after save/reload. `character-preview.spec.ts`
exercises actual walking, move orders, combat damage and keyboard pause in the city.

`characterAssets.test.ts` decodes geometry/rigs in Node, with texture decoding
stubbed there. It checks visible wardrobes separately, planted soles, fall
transitions, runner shoulder contact, kind anatomy, normalized normals, weapon
attachment offsets and triangle area through gait interpolation. Chromium checks
actual image decoding, material maps and shader compilation.

The optional hardware probe uses seed 4242, 40 survivors and 256 mixed infected,
1920 × 1080, high quality and post-processing enabled. It samples 180 RAF-paced
frames after sixty warm-up frames, measures asynchronous GPU timer queries and
asserts all thirty expected simulation ticks ran. The fixture gives units extra
health to keep the comparison population constant. It is not a campaign playtest.

The RTX 4050 sample held a median 16.7 ms displayed interval, with about 5.5 ms GPU
time. Intel RPL-P took about 52–54 ms per displayed interval with the new roster,
versus about 48 ms with the old cast. See [PERF.md](../../PERF.md) and the raw
[horde samples](horde-timings.json). These are two adapters in one laptop, short
controlled samples and one generated city, not universal 60 fps coverage.

**Decision:** keep the new roster as a playable preview. Integrated GPU horde cost
still blocks a default rollout. Tactical character detail now reduces submitted geometry; see the later
LOD results in PERF.md. Next evaluate adaptive quality and remaining scene cost
in normal play. Human recognition,
long sessions, imported terrain and broader hardware remain unreviewed for this
roster. Normals rotate with bones but have no authored body/face/kind normal morphs.
The unlit side remains dark at night; wardrobe recognition there still needs
human review. No combat, balance, save-schema or audio changes are part of this slice.

## Tactical zoom detail

The renderer now keeps the full mesh through close inspection and switches to a
skin-aware clustered index above 65 m camera orbit distance. It restores the full
mesh below 55 m; the gap prevents repeated switching during camera easing. This
is a camera-wide tactical zoom level, not per-person distance sorting. Portraits
continue to use the authored full geometry. Colour and shadow passes share the
same selected geometry, skinning, anatomy and instance attributes.

The 5.5 cm local-space clustering cell preserves separate bone influence pairs
and quantized weight groups. It reuses existing vertices, removes collapsed
triangles and introduces no new textures, downloads or gameplay changes. The
near/far geometries share attribute buffers but own their index buffers, and both
are disposed. Empty wardrobe batches are hidden until populated again.

At the 40 + 256 reference fixture, submitted character triangles decrease from
1,642,656 to 476,740 per colour pass (about 71%). This does not imply a matching
whole-frame speedup: world geometry, post-processing and lighting remain. Human
review of the transition and broader camera/hardware coverage remain useful.

## Authoring and reproduction

- `pair.blend`: editable, textured neutral lineup of three survivors and three
  infected bodies. It is not an armature/animation editing scene. Regeneration
  replaces it; save manual variations first.
- `tools/blender/character_reference.py`, `reference_body.py`, `characters.py`:
  Blender 5.3.0 authoring and export. The older untextured assets are unchanged.
- CC0 source, hashes, license and transformations:
  [`tools/blender/vendor/makehuman/README.md`](../../../tools/blender/vendor/makehuman/README.md).

From the repository root:

```sh
blender -b --factory-startup --python-exit-code 1 --python-expr 'import sys; sys.path.insert(0, "tools/blender"); from character_reference import generate_reference; generate_reference()'
pnpm exec prettier --write apps/web/public/art/manifest.json
pnpm assets:check
pnpm check
pnpm test:e2e --workers=2
PW_GPU=hardware CHARACTER_HORDE=1 pnpm test:e2e tests/e2e/character-horde.spec.ts --workers=1
pnpm dev
```

The hardware probe opens Chromium on X11 and rejects software rendering or
unavailable/disjoint timer queries. On the measured PRIME laptop, prefix the
probe with `__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia` to use the
RTX 4050. Without that prefix it selects the Intel GPU. Normal CI keeps SwiftShader.

Open the printed Vite URL with `?characters=reference`; the query also works on
production and PR-preview deployments under a subpath.
