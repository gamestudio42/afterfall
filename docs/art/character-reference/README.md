# Character direction study

This is a survivor/walker review pair for the grounded direction discussed on
2026-12-08. It serves the community and night-threat pillars during inspection,
scavenging and defense. The user's reference board guides human proportions,
practical layered clothing and wear, rather than a copy of any depicted character.

The pair is playable with `?characters=reference` on the game's normal URL. It
loads `apps/web/public/art/reference/{walker,infected}.glb`; the default URL keeps
the current cast. The preview allows an 8 m closest zoom for inspection, versus
22 m normally. Start or continue a game as usual, on a generated or imported map.
Selection is URL-only and is not written into saved games. Removing the query
returns to the current cast. Only the selected pair is downloaded at runtime.

Current portrait and reference, with the same identity and portrait lighting:

![Current portrait](current-portrait.png) ![Reference portrait](reference-portrait.png)

[Day pair](reference-day-close.png) · [Night pair](reference-night-close.png) ·
[Neutral front](reference-studio-front.png) · [Neutral back](reference-studio-back.png)

[In the city by day](reference-day-street.png) ·
[In the city at night](reference-night-street.png) ·
[Tactical distance](reference-day-tactical.png)

## What changed

- The anatomical head adapts the CC0 MakeHuman base mesh to the existing rig,
  with integrated facial features, fitted eyes and a connected short haircut.
  The infected has restrained cheek/jaw asymmetry and its existing hunched stance.
- The survivor has a field shirt, open vest, neck wrap, pockets, straps, compact
  backpack and bedroll. Both bodies gain cargo pockets, knee reinforcement and
  boot laces. These layers are authored specifically for Afterfall.
- The latest pass rebuilds shoulders, upper arms, forearms and trousers with
  tapered volumes. Separate fingers define a closed weapon grip, relaxed free
  hand and uneven infected grasp. Fingers are fixed to each hand bone; there is
  no finger rig or finger animation.
- Continuous vest lapels and hems have edge thickness, restrained folds and
  worn fabric. Backpack straps follow the shoulders, cuffs meet the wrists and
  the boots use smooth leather shading. The carried right arm stays closer to
  the torso while the free arm counter-swings. Infected wrists are asymmetric.
  Leg paths, locomotion speeds and attack timing remain unchanged.
- Embedded maps provide neutral skin detail, fabric albedo and a subtle fabric
  normal weave. Vertex paint adds localized wear and preserves the game's per-ID
  skin/clothing palette. Map sizes are 512 × 512 and two at 128 × 128 per GLB.
- The loader preserves UVs, texture maps and authored normals, rotates normals
  with the bones and releases textures/decoded bitmaps when a batch is disposed.
  Existing untextured assets retain their flat shading and vertex-colour rendering.
- Export uses the modern Blender colour Mix node: the older MixRGB path silently
  replaced textured vertex colours with white. UVs match vertex IDs after winding
  correction. Connected hair and non-degenerate shoulder straps avoid export and
  interpolation artifacts found during the review.

## Evidence and limits

`character-reference.spec.ts` captures current and reference portraits, close and
40 m tactical views, in day and night light. Both use the same identity, map,
light and camera. Buildings/overlays are hidden while ground is retained. Separate
`studio-front.png` and `studio-back.png` captures use neutral authoring light and
no environment; these are not screenshots of the game's normal lighting.

The test checks actual embedded PNG loading in Chromium, UVs, material selection,
shader errors, motion and pause. `characterAssets.test.ts` checks geometry/rigs in
Node, with texture decoding stubbed there: all nine body/face combinations across
21 fall frames, gait interpolation, planted soles, weapon offsets, normalized
normals, PNG dimensions, byte budgets and retained vertex colours.

`character-preview.spec.ts` loads the public assets without request interception.
On a generated city it establishes an HQ and places one survivor on a clear
street, then advances actual walking, a move command, an attack command and a
keyboard pause. Buildings, vegetation, ground, overlays and lights stay visible.
It captures day/night at 11 m and 40 m, checks damage, verifies the portrait after
save/reload and writes active character batches/triangles to `character-cost.json`.
`CHARACTER_MOTION=1` also records 134 frames at 0.1 s simulation steps: walking,
running and combat. Encoding them at 10 fps preserves simulation time; this is
not a frame-rate benchmark. These fixtures are automated, not human playtests.

For one crowbar survivor and one walker in the street fixture, the reference has
18 active character batches and 12,791 triangles per colour pass; the current
pair has 12 batches and 4,198 triangles. Extra shadow passes are not included in
these counts. Hardware measurements with a populated scene are needed before
rolling out the reference across a full horde.

The pair is still stylized and shares one haircut/outfit. Shape profiles have
position offsets but no authored normal morphs. Facial detail contributes little
at tactical distance; posture, silhouette and outfit remain the stronger cues.
The unlit side is dark at night. A final wardrobe, cast-wide rollout, human
recognition test and representative GPU/horde measurements remain open. No new
combat rules, balance, save fields or audio are part of this study.

## Files and reproduction

- `pair.blend`: editable, textured neutral mesh pair. This is not an armature or
  animation editing scene. Regeneration replaces it; save manual variations first.
- `apps/web/public/art/reference/walker.glb`: 469,996 bytes, 7,265 triangles, eleven material parts (including the
  three mutually exclusive weapons).
- `apps/web/public/art/reference/infected.glb`: 394,836 bytes, 5,594 triangles, nine material parts, including
  separate lining, eye surface and emissive irises.
- Both retain the 17-bone animation contract and 49 poses, with floor fitting
  regenerated for their new geometry. Each stays below the 512 KiB asset ceiling.
- Authoring: `tools/blender/character_reference.py`, `reference_body.py` and the existing exporter in
  `tools/blender/characters.py`. Exported with Blender 5.3.0.
- External source, hashes, license and transformations:
  [`tools/blender/vendor/makehuman/README.md`](../../../tools/blender/vendor/makehuman/README.md).
  The CC0 data are authoring inputs; no MakeHuman application code or dependency
  is included. The user's reference images are not redistributed as game textures.

From the repository root, with Blender on PATH:

```sh
blender -b --factory-startup --python-exit-code 1 --python-expr 'import sys; sys.path.insert(0, "tools/blender"); from character_reference import generate_reference; generate_reference()'
pnpm exec vitest run packages/renderer/tests/characterAssets.test.ts
pnpm exec playwright test tests/e2e/character-reference.spec.ts --project=chromium --workers=1 --output=/tmp/afterfall-character-reference
CHARACTER_MOTION=1 pnpm exec playwright test tests/e2e/character-preview.spec.ts --project=chromium --workers=1 --output=/tmp/afterfall-character-motion
pnpm dev
```

Open the local URL printed by Vite with `?characters=reference`. The same query
works on a production/PR preview URL, including deployments under a subpath.
For a motion capture, encode each result folder's `frames/%04d.png` with
`ffmpeg -framerate 10 -i frames/%04d.png -c:v libx264 -pix_fmt yuv420p motion.mp4`.
