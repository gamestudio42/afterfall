# Environment art

The environment pass supports reclaiming an abandoned city while keeping travel
routes, building entrances and threats readable from the RTS camera. It changes
surfaces and vegetation without changing park generation. Abandoned vehicles also
participate in navigation, using the same placement data as the renderer.

## Surfaces and street wear

`tools/make-surfaces.ts` creates deterministic 512 px asphalt, slab paving and
grass maps. Asphalt and paving also have packed detail maps: red stores bump
height and green stores roughness. Detail maps use linear data, while colour
maps use sRGB. Asphalt and grass combine two texture scales to reduce repetition.

The shared grass albedo uses a subdued living green, with enough blue to avoid
baking an ochre cast into every region. Temperate soil, moss and dry tufts have
separate, restrained palettes; paving and curbs use mineral greys. The fallback
colours and loaded-map tints are calibrated together, so adding a texture does
not double-darken the surface. Regional warmth still comes from each biome's
soil, vegetation and existing daylight rather than a new global filter. This
pass changes colour only, retaining the texture resolution, shader work, scatter
and the character/lighting direction.

`tools/make-decals.ts` creates the 512 × 384 atlas of fractures, repairs, oil,
rubble, weeds, leaves, soot, manholes, drains, puddles and paper. The placement
follows each actual road segment, including imported curves, with litter at the
edges and repairs on the carriageway. The entire layer is one merged mesh.
Generated streets also have faded, chipped lane paint and zebra crossings.

```sh
node --import tsx tools/make-surfaces.ts
node --import tsx tools/make-decals.ts
pnpm exec prettier --write apps/web/public/art/manifest.json
pnpm assets:check
```

Both generators update their own manifest entries without removing other assets.
The old `sidewalk.jpg` and `roof.jpg` remain archived source assets; the renderer
uses the new PNG slabs and roofing rolls. Roof felt also carries packed height
and roughness, with staggered overlaps, repairs and mineral grit.

## Reclamation: nature taking the city back

`packages/renderer/src/reclamation.ts` builds one field per map that measures how
overgrown each square metre is. The field is a texel per metre on a generated city,
and at most 512 texels a side. It rises against walls, in the gutter and at the
curb, around parks, and in broad noise patches. The middle of a carriageway stays
the clearest surface, so streets remain readable. Distances come from a chamfer
transform over building, road and park masks, so imported maps work the same way.

The ground shaders sample that field. Soil, then moss or straw, cover the paving.
Sidewalks also break into 0.8 m slabs, each with its own shade, and heavy growth
removes some of them. Regional wear makes one stretch of paving greyer than the
next. Park lawns turn rank and dry in patches. Growth is matte, so rain sheen stops
where moss starts.

Soil and moss retain colour grain inside their coverage instead of replacing the
paving with nearly uniform paint. The existing reclamation grain supplies coarse
variation; one extra world-space noise evaluation supplies fine mineral detail.
Screen derivatives fade that fine term before it becomes subpixel. The detail
changes pigment only: coverage, lost slabs, vegetation placement and regional
roughness keep their existing inputs. Snow is applied afterward; park lawn colour
is unchanged. All ground materials share one `uReclaimDetail` uniform per city
(zero restores the old pigment), without another texture or draw. This adds
fragment shader work and is not a claim of unchanged GPU time.

The same field drives the vegetation scatter, so ground and plants agree:

- `grass.ts` scatters up to 10,000 tufts of tall grass in one instanced draw. Each
  tuft uses four unequal alpha cards, distinct curved blade silhouettes and wind
  sway. A padded 128 px procedural atlas replaces the repeated 64 px mask;
  narrower, varied widths break up the broad star shapes at the RTS camera.
  Both faces retain upward lighting, avoiding black backs on upright cards.
  The budget remains eight triangles per tuft, with no per-frame instance uploads.
  Atlas storage grows from 16 to 64 KiB before mipmaps; this is not an FPS claim.
  Tufts are
  cosmetic: they never block movement or building, stay under 1.2 m, and keep 2.8 m
  clear of doors. Every root sits at the sidewalk's height (`ROOT_Y`, 0.07 m). A root
  below the surface buries the foot of each outward-leaning card, and the clump shows a
  square of bare ground at its heart.
- `placeVegetation` keeps the map's park trees. It then fills parks with more and
  larger trees and brush, adds up to 220 self-seeded street trees in lots and
  plazas, and puts brush against walls. Street trunks keep 6 m from doors. The total
  cap is 900 instances.

On a software rasteriser (CI) the renderer keeps an even 16 % of the plants and 12 %
of the grass. Crowns and their shadows are thousands of triangles each, and the full
set made a CPU frame 75 % slower, which starved the timing-sensitive e2e specs.
Measured with a synced frame at 1440 × 900: about 1.05 s on `main`, 1.15 s now.

### Level of detail and resolution

The crowns of the manacá and the pequi are 3,556 and 1,080 triangles of leaf cards, drawn
twice (colour and shadow), and they were more than half of a frame. The kit ships LOD1 and
LOD2 for trunks and bushes but not for those crowns, so `vegetationLod.ts` makes them: it
keeps 40 % and 14 % of the cards and grows the survivors about their own centres to keep
the cover. Every species has one instanced mesh per level. `Vegetation.update` gives each
plant a level from its distance to the camera (85 m and 160 m, with an 8 m hysteresis so
nothing flickers) and drops it from every draw when its crown is 40 m or more outside the
view. The margin keeps the shadow of a tree just off screen.

Measured at 1440 × 900, with the GPU path forced under SwiftShader: triangles per frame
fell from 2.08 M to 0.72 M with the camera 80 m out, 0.68 M at 40 m and 0.81 M at 280 m.
Draw calls rose from 86 to 110, one mesh per level.

`governor.ts` trades resolution for frame rate. It watches the real interval between
frames. Under 40 fps for 1.5 s the render scale drops by 0.1, down to 0.6, never below
0.75 device pixels per CSS pixel. After 6 s at the display's own refresh, and 10 s after
the last drop, it climbs back by 0.05. It is off on a software rasteriser. The debug
overlay shows the current scale.

The sun's shadow map is redrawn every other frame, and at once when its camera moves
6 m or resizes (`shadowCadence.ts`). Three.js keeps the shadow matrix of the last draw,
so a stale map lags a frame but never slides. The shadow camera's centre snaps to whole
texels along the light's axes, which stops shadow edges crawling while the camera pans.
With the post chain on, the canvas no longer asks for MSAA: the chain draws into its own
4x target. Turned off with F4, the frame still goes through that target with only the
output pass, so the edges stay antialiased; the next load reads the saved choice and
gives the canvas its own MSAA instead.

### Litter and decay

`tools/blender/debris.py` authors five low pieces into `public/art/props/`: concrete
rubble with brick and rebar, bin bags, tyres, a broken pallet with roofing sheet, and a
mattress with a chair. Each is 360 to 880 triangles in one or two batches. `litter.ts`
scatters up to 600 at the foot of walls, more where the reclamation field is high and
by the worst buildings. They stay off carriageways, 3 m from doors and away from street
furniture. Litter is cosmetic: it has no collision and only rubble casts a shadow. A
software rasteriser keeps about a third.

```sh
blender --background --factory-startup --python tools/blender/debris.py
pnpm assets:props props
pnpm exec prettier --write apps/web/public/art/manifest.json
```

Every building has a decay from 0.12 to 1 (`buildingDecay`), most in between and about
a quarter past 0.7, which read as wrecks. The facade shaders read it. Burnt-out windows are black, with a
soot plume fanning up the wall over them; the window positions follow the facade bake.
Plaster spalls in patches, creepers climb from the ground in uneven columns, and grime
rises higher on worse buildings. Roofs gather moss and water stains. A building the
settlement uses shows no fire damage, and a burnt window never lights at night.

The day grade is desaturated (0.88), with olive shadows and dusty highlights. The
sun is a little warmer, the bounce light is olive, and the day haze starts nearer.
The post chain stays off on software renderers, so CI captures do not show the
grade. Force it with `renderer.setPost("on")`.

## Buildings and urban objects

The street kit now has shaped car bodies, sloped glass, wheel rims, emergency
vehicle details, corrugated containers, hinged dumpsters, jersey barriers,
planked crates and weathered fences. Car and container paint varies per instance;
glass, tyres and fittings retain their own colours. Vehicles occupy the road,
with curbside parking mixed with skewed cars stranded in traffic. One third of
cars have open doors. `packages/world/src/vehicles.ts` supplies deterministic
positions and oriented footprints to both rendering and navigation. Both agents
avoid bodies and open doors. Roads narrower than 7 m receive no vehicles; entrances
retain clearance for access and defenses. A loaded character occupying a newly
blocked vehicle cell is moved to nearby walkable ground and its route replanned.

Roof tanks have bands, braces and ladders; AC units have grilles and louvers;
stair bulkheads have door frames, a step and drainage. Antennas have guy wires.
Building batches include shallow floor bands and residential window sills, plus
subtle dampness at ground level and rain streaks. These remain in the existing
material groups and retain building ownership for picking and overlay colours.

The settlement kit adds wall joints, gate hardware, tower braces and roof seams,
raised farm beds and a hollow stone well with visible water. The geometry and
materials change; build costs, collision, save data and construction rules do not.

`tools/blender/propkit.py` shares geometry helpers and packs authored palettes into
vertex colours. Each of the 21 GLBs uses one to three material batches, at most
6,500 triangles and at most 512 KiB. This lets the existing instanced renderer
retain small details without a draw call for every paint colour. Large street
silhouettes, roof tanks and stair bulkheads cast shadows; small roof clutter does not.

Cars, ambulances, containers, dumpsters, barriers and crates also receive soft
local contact shading (`buildPropContacts` in `props.ts`). A single static
instanced batch uses two triangles per object and the model's supporting plane,
yaw and scale. It remains visible under diffuse light and without sun shadows;
it does not add a screen-space pass or change placement, navigation or lighting.
The fade is confined to the footprint and a narrow margin, excluding open doors,
thin poles, fences, rooftop pieces and loose litter. Contacts are created only
for models that loaded successfully and released with the kit on map changes.
This approximates local occlusion; it does not drape across terrain discontinuities.

```sh
blender --background --factory-startup --python tools/blender/props.py
blender --background --factory-startup --python tools/blender/roof_props.py
blender --background --factory-startup --python tools/blender/structures.py
pnpm assets:props props structures
pnpm exec prettier --write apps/web/public/art/manifest.json
pnpm assets:check
```

The optional directory arguments update only those manifest entries, preserving
other kits' generator provenance.

## Refloreste source and adaptation

The four GLBs and leaf mask in `apps/web/public/art/vegetation/` come from the
GameStudio42 Refloreste vegetation kit supplied for this task. The kit describes
its meshes as procedurally generated with Blender for Refloreste. Exact source
paths and checksums are recorded in the art manifest. The selection contains
mature manacá, mature pequi, dead manacá and a Mata Atlântica bush.

```sh
node --import tsx tools/import-vegetation.ts /path/to/vegetacao-refloreste
pnpm exec prettier --write apps/web/public/art/manifest.json
```

The importer copies assets without modifying the source kit. Afterfall loads the
kit into instanced Three.js batches, normalizes model height, applies its own
materials and animates a small wind displacement in both colour and shadow
passes. The kit's Godot shaders and their third-party shader code are not used.
The original leaf mask provides alpha-cutout foliage. Scale, rotation and shade
vary per instance, with occasional bare trees, low bushes and soft earth around
the roots. Trunk placement
excludes roads and building margins; total placement is capped at 900 plants.

Living foliage uses smooth outward/upward normals derived from the full crown's
bounds (`canopyLighting.ts`). Both faces sample the same volume instead of
inverting the normal behind each card. The full-detail bounds remain the reference
for authored bush LODs and thinned tree crowns, so a change of detail does not
re-centre the lighting. Positions, UVs, pigments, alpha cutouts and shadow geometry
are unchanged. Snow uses these normals too, gathering on upward-facing canopy
areas; trunks keep their original normals. Normal preparation runs once at load,
replacing the existing attribute without another texture, draw or animated upload.

Primitive trees remain visible until every requested model has loaded. An asset
failure keeps that fallback rather than displaying a partially loaded park.

## Verification

`packages/renderer/tests/decals.test.ts` checks that complete decal footprints
stay within a bent imported carriageway. `vegetation.test.ts` checks deterministic
placement, diversity, the instance cap and exclusion of roads/buildings.
`tests/e2e/environment.spec.ts` checks actual WebGL loading, instancing, material
maps, fallback replacement and shader errors. A second browser case deliberately
fails one model and the decal atlas, verifying that primitive trees remain visible,
partial vegetation is released, blank decal rectangles never appear and a base
can still be established.

```sh
ENVIRONMENT_SHOT=1 pnpm test:e2e tests/e2e/environment.spec.ts --workers=1
```

Optional captures are written to the Playwright output directory, showing a street
and park by day and a park at night. They are renderer inspections, not a human
playtest or a player-hardware performance benchmark.

`urbanAssets.test.ts` loads all 21 shipped GLBs, checks colour attributes and
geometry/batch budgets, and casts rays to detect inward-facing vehicle surfaces
or a well shaft blocked above its water. `props.test.ts` checks vehicle alignment
and rejects footprints that intersect a wall even when their centre is free.
`urban-kit.spec.ts` verifies the actual runtime colours, instancing and linear
roof detail map in WebGL.

```sh
URBAN_SHOT=1 pnpm test:e2e tests/e2e/urban-kit.spec.ts --workers=1
```

That capture includes normal city views at 10:00 and 22:00, a residential facade
close-up, and three inspection arrangements of the runtime models in a cleared
park. The latter are art fixtures, not a settlement built through gameplay.

`URBAN_PROFILE=1 pnpm test:e2e tests/e2e/urban-kit.spec.ts --workers=1` compares
five frozen render frames with props, trim or prop shadows disabled in turn.
It synchronizes WebGL with `finish()` and reports submitted triangles and calls.
This diagnostic excludes simulation, camera motion and asset loading; it is not
a gameplay FPS benchmark.

## Defense surfaces and junctions

Walls now use authored masonry piers at orthogonal junctions, plus regular and
salvaged-sheet repair variants. Only adjacent walls and gates influence alignment.
The pier occupies the existing full navigation cell without stretching the wall's
bracing. Module rotation and tint vary deterministically by cell.

Structure materials preserve masonry, timber and hardware roughness/metalness.
`structureMaterial.ts` adds metre-scaled procedural grain, pores, rust and base
soiling; no external texture downloads or simulation randomness are required.
An instance damage attribute reveals dark fractures as health falls, alongside
subtle darkening. These are surface cracks, not destructible mesh fragments.

`structure-joints.spec.ts` renders real structure instances in L and T layouts,
checks unit-scale piers, excludes an adjacent well from wall connections, and
checks the damage attribute. `STRUCTURE_SHOT=1` saves its inspection image.

## Inspection detail and identity

Survivor portraits use the same deterministic skin, jacket, trousers and hair palette
as the world batches. The renderer caches 192 px portraits by person and infection
state, caps the cache at 128 entries and clears it when loading a map. Offscreen
rendering restores the previous render target even on failure. Portraits show the
neutral authored body without weapons or selection tint, with a warm key and cool rim.

The character generator separates brow, cheek and eye-socket planes, brings eyes
in front of the skin, and raises the front hairline to leave the forehead visible.
Survivors have restrained eye highlights and pupils; infected retain the existing
emissive eyes. Runner depth is 0.86 and brute depth 1.18 relative to their existing
size, preserving the shared rig and material batches.

Residential and office windows have shallow upper-floor jambs and lintels. The
whole-bay layout follows each real wall, with richer reveals limited to three upper
floors and the entrance floor kept flush. Glass roughness differs from masonry and
becomes duller with decay. These details reuse the existing building material groups
and textures; no facade-resolution or texture-payload increase is part of this pass.

Inspection panels use a matching identity card, recessed skills, stronger section
hierarchy, warm headings and clearer action rows. Existing labels, commands and
portrait-layout collapse/scroll behavior remain in place. Reduced-motion settings
suppress meter transitions, and expandable summaries have keyboard focus indicators.

## Character shape and hairstyle variety

`appearance.ts` derives independent compact/neutral/broad body and facial profiles
from the saved entity ID. Survivors also select one of three authored hairstyles:
a close crop, a side-swept fringe or tied hair. World batches and portraits use the
same choices and palette; loading, selection and death do not reroll appearance.
These are visual profiles, with no new save fields or simulation random draws.

`tools/blender/characters.py` exports signed `body` and `face` shape offsets after
the bone-binding target. The world shader applies them before skinning, including
the shadow pass. The portrait applies the same offsets to a temporary geometry
clone, disposed with the offscreen scene. Older models without these targets get
zero offsets and can retain their single `hair` part.

The volume field changes torso and limb thickness while keeping joints, hands,
feet and weapon geometry fixed. Facial offsets carry the eyes, brows and hair with
the jaw and cheeks. Backpack and bedroll keep their size: shrinking them caused
the thinner fallen profile to float above its intended ground support. All nine
body/face combinations are checked against the shipped meshes through 21 fall
positions. The 49-pose bank and locomotion distances remain unchanged.

The survivor model is 130,184 bytes and the infected model 104,636 bytes, a combined
increase of 40,936 bytes. Survivor material parts increase from eight to ten; only
the selected hair part draws each person, adding at most two populated batches
per render pass. Infected retain their existing six material parts and mirrored
twins. No texture files or per-person world meshes are added. This is a batch/payload
budget check, not a hardware frame-time measurement.

`character-variety.spec.ts` checks compacted instance attributes, one hairstyle per
person, and exact portrait restoration after saving/loading nine survivors. It
also captures the group and portraits for visual review. Recognition during a
human playtest and performance on a representative GPU remain to be evaluated.

## Grounded character direction study

The 2026-12-08 direction review rejected the wooden, component-like facial style.
A separate survivor/walker pair, documented in `docs/art/character-reference`, tests continuous
anatomical head geometry adapted from CC0 MakeHuman data, restrained features,
layered field clothing, fitted equipment, local vertex wear and smooth surfaces. It includes an editable neutral Blender scene and generated GLBs; see
that directory's README for reproduction and the current limitations.

The character loader retains authored normals when present and rotates them with
the skinning bones. Skin, cloth, trousers, hair and leather use smooth shading;
metal fittings and weapons keep flat faces. Existing models without normals retain their
flat shading. This support is shared by the live batches and portrait materials.
The loader also keeps albedo/normal maps and UVs, and disposes their GPU
textures and decoded bitmaps with the batch. The reference uses a 512 px neutral
skin map and two 128 px fabric maps, shared as local PNG files by both GLBs;
no third-party runtime downloads or new dependencies.
Source provenance and CC0 license are recorded under `tools/blender/vendor/makehuman`.

The study is playable through `?characters=reference` on the normal game URL,
loading the bounded GLBs under `apps/web/public/art/reference`. These files are
included in builds and the asset manifest; normal sessions only fetch the current
cast. The preview also permits an 8 m closest zoom. The URL option is not saved
and does not change simulation rules. The latest pass refines shoulders, hands,
clothing thickness, backpack fit and carried-arm posture. A furnished street
fixture verifies real walking/running/combat, day/night views and save/reload.
Characters v1 extends the approved pair with field/scout/utility wardrobes and
crop/swept/tied hair, selected independently from the saved entity ID. The same
parts appear in portraits, mirrored batches and remains. Runner/brute morphs
change chest, jaw and limb volume; sleeve roots move with chest width. The
survivor's forward fall contacts common anatomy instead of an optional backpack.
Shared PNGs keep the expanded roster below the previous pair's combined asset size.

A 40-survivor/256-infected hardware probe held 60 Hz on the RTX 4050, but took
about 52–54 ms per frame on Intel RPL-P at forced high quality and full 1080p.
The default cast therefore remains current. Details and measurement limits are
in [PERF.md](PERF.md); the next rollout gate is integrated GPU horde cost.

## Snowy winter presentation

The `snow` biome is a selectable winter look for generated and imported cities.
Automatic import uses it at absolute latitude 66 and above as a coarse art default;
`cold` remains snow-free. There is no live weather, altitude-based snow line or
season calendar. Existing explicit biome metadata in saves takes precedence.
For new generated maps, a separate hash turns some cold seeds into winter without
changing the other existing palettes or consuming simulation randomness.

`snow.ts` composes with existing material shaders. World-space patch noise breaks
up accumulation, upward normals keep facades and windows exposed, and road-mask
samples concentrate snow along shoulders rather than in isolated carriageway blobs.
The layer covers ground, parks, sidewalks, roofs, parapets, canopies, props and tree
crowns; water keeps its existing material. Frosted surfaces become matte instead of
metallic. No geometry is displaced, so doors and character feet retain their height.

There are no extra draw calls, particle systems, meshes or texture assets. Snow does
add fragment work on winter surfaces (especially road-edge samples); this is not a
claim of zero GPU cost. Non-winter materials do not install the snow shader.
Seasonal changes, deep drifts, footprints and frozen-water gameplay are not part
of this presentation slice. Falling snow is described below.

Resources and threats overlays tint snow-covered playable roofs with the same
per-building colour as the facade; normal view restores neutral snow. Decorative
outskirts retain their normal presentation. Captures in `art/snow-city` show the
Intel hardware path, including the threat overlay. The imported capture uses a
synthetic OSM test fixture, not a claim about current snow in the labelled city.

## Regional street margins

The existing reclamation sample now separates sparse plant growth from dry
sediment: arid and seasonally dry regions accumulate more soil pigment along
paving margins even where little vegetation survives. Humid margins darken and
become slightly less rough. Both responses reuse the existing field and noise;
there are no extra texture samples or draws for this layer.

At map load, a feathered entrance mask suppresses cosmetic reclamation immediately
around each building entrance. Paving and vegetation use the same mask, while road,
water and navigation data remain unchanged. Winter coverage still composes above
these materials. This slice does not alter facades, architecture or balance.

## Regional building materials

Playable buildings and decorative outskirts now share regional dampness and
sediment controls. Humid profiles strengthen rain streaks, base damp and organic
wear; dry profiles reduce climbing growth and roof moss and add a restrained warm
dust tint. The window atlas mask excludes openings from regional damp and dust.
Existing structural decay, soot and settlement window emission remain in place.

This response reuses the existing building batches, noise and texture assets.
There are no extra geometry or drawing passes, but the shader adds arithmetic;
no new FPS benchmark was run. Roof dust multiplies the base colour to retain
resource/threat colours, and winter snow composes over the weathered roof.
This is static regional art, not simulated rain, seasonal erosion or gameplay.
Comparison captures of the same generated city are in `art/regional-buildings`.

Regional streaks now use the facade's horizontal UV coordinate and height above
its base. The previous world-X-plus-Z projection collapsed on diagonal walls.
Smooth, vertically elongated noise gives marks soft edges and varied lengths;
screen derivatives fade the fine pattern at distance. Trim accounts for its
3 m texture repeat. Existing masonry masks still protect glazing, and regional
moisture/dust retain their controls. The batch and texture payload are unchanged,
but noise/derivative arithmetic replaces the old column hash; GPU time has not
been benchmarked. `art/facade-weathering` compares the diagonal regression fixture
and a synthetic imported city, before and after.

## Winter precipitation

The snowy biome now replaces the seeded calendar's rainy days with snowfall.
The first day stays clear, and other biomes (including snow-free cold) keep their
existing weather sequence. This is a winter art preset, not live meteorology or a
season system. Snow depth, navigation, resources and simulation randomness do not
change. Loading a save or starting another map resets the visual front to that
city's current day, preventing the previous city's precipitation from leaking in.

`snowfall.ts` draws small, soft, depth-tested flakes that fall slowly and drift
sideways. The camera-relative volume grows with zoom and follows terrain height;
boundary fades soften wrapping. One immutable seed buffer drives at most 1,800
points (500 under software rendering) in one draw, hidden when the front clears.
Only uniforms change per frame; there is no new texture, audio asset, CPU particle
simulation or shadow draw. This adds rendering work during snow, not zero cost.

Rain and snow intensities are separate: snowfall does not activate rain streaks,
rain audio or the wet asphalt response. Existing cloud-driven wind supplies the
ambient bed. The HUD identifies snowfall in English and Portuguese. Day/night and
near/far captures are checked with the existing snow cover and tactical overlays.

## Regional waterfronts

Water uses per-biome shallow, deep and lapping-edge colours in the existing shore
shader. Humid profiles lean towards muted green, dry regions towards sediment,
and cold/winter profiles towards slate blue. These are art palettes, not inferred
water quality or live conditions. The temperate palette retains its previous
linear RGB values. Ripples, shore distances, water height and reflection behaviour
are unchanged; there are no new textures, meshes or rendering passes.

Quays and bridge parapets share regional masonry colours. Winter installs the
existing upward-facing snow layer on their stone material, leaving vertical bank
faces exposed. Bridge decks keep their sidewalk treatment. Open water remains
liquid and impassable, with no ice, changed crossings or navigation updates. Snow
adds fragment work to these winter surfaces; no FPS improvement is claimed.

Comparison captures are in `art/regional-waterfronts`: the same generated river
in humid, arid and winter profiles. Imported coverage uses a synthetic OSM fixture.

## Regional daylight and sky

The biome profile now supplies daylight colours for the sun, hemisphere sky and
terrain bounce, sky dome/horizon, and the existing split-tone grade. Winter uses
neutral highlights and cooler bounce so snow no longer inherits the same olive
fill and yellow highlights as dry streets. Humid regions use a restrained green
cast, dry regions a warmer horizon, and cold regions a cooler slate palette.
Temperate defaults retain the previous values.

The same horizon colour feeds the dome, clear background and fog. Cloud cover
still softens regional sky differences; the clock retains its warm sunset and
shared night palette. Light intensities, fog ranges, weather scheduling, bloom
thresholds and simulation rules are unchanged. Lighting and sky colours work
without post-processing too; split toning only runs when the existing grade is
active. The reflection environment is still the shared prefiltered sky.

This changes existing colours/uniforms, with no new textures, geometry or drawing
passes. It is art direction rather than local weather or a seasonal lighting
model. No new FPS benchmark has been recorded for this slice.

Captures in `art/regional-atmosphere` cover the low-angle horizon, winter threats
at night and the normal RTS view. Compare `snow-rts.png` with the previous
`art/regional-waterfronts/generated-snow.png` for the same city and camera.

## Rain film on urban surfaces

Sidewalks, curb tops, building roofs, quays and bridge parapets now follow the
existing rain front. A world-space patch mask adds a restrained sheen and at most
16% diffuse darkening on exposed upper faces. Roughness moves toward 0.38 where
it was higher, avoiding a mirror finish. Reclaimed growth retains its own matte
response. Building facades and windows do not receive this layer; the existing
asphalt response remains in place.

`wetSurfaces.ts` composes into the existing material shaders, sharing one rain
uniform per renderer. Clear weather fades the film with the weather front;
starting or loading another map resets it. Winter disables the rain-film value
and the existing snow layer remains matte. Resource and threat colours are
multiplied uniformly rather than replaced with a separate wet colour.

This is cosmetic surface response, not accumulated puddle depth, runoff or
persistent moisture. No geometry, textures, render passes, navigation or balance
rules are added. Rain adds shader arithmetic; no new FPS benchmark was run.

Reviewed day, resource-overlay and night-threat captures are in `art/rain-surfaces`.
The imported view uses a synthetic OSM fixture, not live regional weather.

## Weather-driven foliage movement

Trees and grass now read the same eased weather front as rain, snow and wet
surfaces. Clear days keep a light breeze (0.75 amplitude); rain reaches 1.7 and
snow 1.38. A slow spatial gust passes across neighbouring plants. Weather changes
amplitude only, so an arriving front cannot jump the animation phase.

`foliageWind.ts` shares the vertex deformation between leaf colour and depth
materials and every level of detail. Instance yaw is undone for the wind axis,
so randomly rotated plants respond along one world-space direction. Roots stay
fixed, trunks remain rigid, and local displacement stays small: tree flutter is
capped at 7 cm before weather/instance scale, with shorter movement near the
base. Grass retains its rooted quadratic bend and does not cast new shadows.
Snow colouring composes with the moving leaves.

Plant placement, instance budgets, LOD thresholds, navigation and weather timing
are unchanged. No new runtime assets or render passes are added. This adds vertex shader
arithmetic; it does not model physical wind, regional prevailing winds or branch
bending, and no new FPS benchmark has been recorded.

Reviewed rain captures from generated and synthetic imported cities are in
`art/weather-wind`. Browser checks compare frozen frames while changing only
foliage uniforms, including a zero-motion baseline and exact restoration within
a two-channel-value tolerance. These are scripted checks, not a human playtest.

## Regional wildlife soundscape

`apps/web/src/game/ambientProfile.ts` separates the existing night insect and
waterside amphibian beds from general bird activity. Humid cities keep a fuller
night layer; seasonal and dry regions are sparser; cold cities are restrained;
the snowy winter preset has neither cricket nor frog beds. Frogs still require
nearby water and both layers follow the existing dusk/dawn curve and quiet
intervals. The profiles are presentation presets, not a local species survey or
live seasonal data.

The audio planner preserves its bird activity, event sequence, infected cues,
wind and rain. Existing synthesized buffers, voice budgets, master volume and
mute controls are reused. Bed gains ease through the existing 0.8-second time
constant. Zero targets now reach that envelope even when the previous gain was
below the normal update tolerance, preventing a faint layer from lingering.
Starting or loading another city invalidates the nearby water/district cache so
the first audio update samples the new surroundings.

The regional browser test exports four-second humid/winter night WAV comparisons
from the actual audio director using `OfflineAudioContext`. These contain only
insects, frogs and wind with identical shoreline input, not a full gameplay mix.
They are test artifacts, not runtime assets. Numerical signal and browser tests
do not replace a headphone listening session.

## Weather on settlement construction

Finished walls, junctions, gates, towers, gardens and wells now use the same rain
film and upward-facing snow cover as the surrounding city. Foundations and the
fallback boxes receive the layers too. Construction blueprints and placement
ghosts keep their existing transparent materials.

Structure meshes live across city changes, so their snow amount is a shared
uniform reset when a simulation is attached. Rain follows the existing eased
front and stays disabled in winter. Late-loaded models bind to these same values;
changing regions does not clone materials or add draw calls.

Snow on the authored kit uses instance colour for selection and damage shading,
excluding the baked vertex palette so timber and plants cannot dye the snow.
Vertical wear and cracks remain exposed; the normal mask controls accumulation.
This is surface colouring, not snow depth, shelter occlusion, crop freezing or a
change to construction/combat rules. The extra shader arithmetic has not received
a new FPS benchmark.

Scripted inspection captures: [winter construction](art/settlement-weather/snow.png)
and [rainy construction](art/settlement-weather/rain.png). The specimen park hides
its tree canopies to expose walls, the tower, the well, the garden and a blueprint.
Generated/imported maps and missing models are covered by the browser regression.

## Rain on street and rooftop props

Solid parts of abandoned vehicles, open car doors, street furniture, litter and
rooftop equipment now share the city's eased rain film. `wetObject` visits standard
materials only, retaining the additive lamp halos and the original asset colours.
The upward-normal mask wets exposed tops; this is not a shelter or runoff model.

The film attaches when each prop kit becomes ready, using the current front even
when models finish loading during rain. The existing map token still rejects
obsolete kits. Snow retains its matte cover in winter, where the shared rain amount
is zero. A new map rebuilds its prop kit and a clear sky removes the film.

No positions, collisions, meshes, draw calls or runtime assets are added. Extra
fragment arithmetic has not received a new FPS benchmark. Scripted checks cover
generated and synthetic imported cities; reviewed captures show a
[street vehicle](art/prop-weather/street-rain.png) and
[rooftop equipment](art/prop-weather/roof-rain.png) in rain.

## Water responding to weather

Open water now follows the same eased front as foliage and rainfall. Clear skies
retain the existing wave amplitude; overcast, rain and winter wind strengthen it.
The shared clock runs independently, so changing weather never restarts the waves.
The calmer shore mask still reduces chop beside banks.

Rain adds small expanding rings in the existing water draw. Impact positions and
strengths vary between cycles, fade at birth/death, and become invisible as they
fall below the screen-space size threshold. A restrained crest highlight keeps
motion legible in diffuse light and software rendering without sky reflections.
These are surface details, not extra particles tied to individual falling drops.

Regional palettes, levels, geometry, bridge crossings, navigation and simulation are
unchanged. Winter adds wind without rain rings; a new city resets both values.
There are no new assets, meshes or render passes. The shader adds arithmetic;
this pass does not establish a new FPS result or simulate ice and runoff.

Reviewed captures show the [rain rings up close](art/water-weather/rain-close.png)
and [the imported waterfront at RTS distance](art/water-weather/rain-rts.png).
The imported scene is a synthetic OSM fixture, not a live location survey.

## Temporary tracks in snow

Survivors and infected leave restrained sole marks while walking on snowy ground.
The existing distance-driven character half-step places alternating feet, with
the terrain normal keeping the marks aligned to slopes. Bare road centres,
water and building footprints are excluded; mounted and interior survivors do
not emit marks. These are visual traces, not a tracking or navigation mechanic.

A single instanced batch holds at most 384 marks: 256 reserved for survivors and
128 for infected, so horde traffic cannot evict the community's entire trail.
Marks fade over 30 simulation seconds, freeze with the simulation, fade with
camera distance and stop drawing at 100 m zoom. Teleports do not draw connecting
trails, and changing maps clears the history. Non-snow biomes keep the batch hidden.

The footprint silhouette is procedural; no texture download or shadow pass is
added. The batch adds one draw call while visible and uploads matrices only when
new marks are placed. This fixed geometry budget is not a new FPS benchmark.

Scripted inspection captures show the [generated winter city](art/snow-tracks/generated.png)
and [synthetic imported city with reference characters](art/snow-tracks/imported.png).
Tree canopies are hidden in these specimens to expose the marks on the ground.

## Rain contact on streets

Small expanding, broken rings now appear on wet road surfaces near the camera
target. Their brightness follows the existing eased rain front and daylight;
their animation shares the falling rain's presentation clock. They disappear
as the front clears, fade between 35 and 80 m zoom, and remain off in winter.

`rainImpacts.ts` uses one instanced batch with at most 256 quads. World-cell hashes
scatter the samples and give them different phases and periods. Moving the camera
to another 3 m cell rebuilds the nearby samples; overlapping cells keep their
positions and phases. A radial fade hides the outer boundary. Ordinary animation
updates uniforms without uploading instance matrices.

The reclamation masks exclude buildings and open water. Bridge footprints are
omitted because their deck elevation differs from the terrain; earth trails are
also excluded even though the shared road mask includes them. The remaining
samples follow terrain height and normal. This is local surface presentation,
without per-drop collision, shelter simulation, runoff or gameplay changes.

The batch adds one draw call while visible, no shadow pass or runtime asset, and
at most 512 triangles. These bounds do not establish a new FPS result.
Reviewed scripted captures show a [generated street](art/rain-contact/generated.png)
and [synthetic imported street](art/rain-contact/imported.png).

## Headquarters light at night

The headquarters uses the existing warm point light at the entrance with a peak
of 32, or 16 over reflective snow, down from 260. This controls the local source
before bloom, preserving the global night grade, window emission, street lamps,
light colour, placement, range and flicker. Daylight still turns it off. It does
not change survivor visibility rules, combat, navigation or saves.

The intent is a readable warm refuge: the doorway and nearby people should retain
detail at close zoom and the headquarters should remain identifiable in the RTS
view. No light, texture, shadow or drawing pass is added. The browser regression
compares the runtime value against the former intensity and an unlit reference
in identical paused scenes, with post on/off, rain and snow. Captures in
`art/headquarters-light` show the synthetic imported and generated winter fixtures.
