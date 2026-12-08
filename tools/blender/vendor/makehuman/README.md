# MakeHuman anatomical source assets

These files are authoring inputs, not runtime dependencies. They are used to build
Afterfall's character direction study in `tools/blender/character_reference.py`.
No MakeHuman application code is included.

- `base.obj`: MakeHuman base mesh, Git blob
  `d26635e9326e3cca30778fd7b9c00062b03cce09`.
  Source: https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj
  SHA-256: `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`.
- `skin.png`: original `skins/young_caucasian_male/young_lightskinned_male_diffuse.png`
  from the official MakeHuman system assets CC0 pack.
  Source index: https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html
  Download: https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
  SHA-256: `862a26e335e958b70534cb5f0d7c47ef30ab148a56c42b3e9da969cf76f12963`.

License: **CC0 1.0 Universal**, reproduced in `LICENSE.ASSETS.md`. The OBJ header
explicitly records the CC0 release and its authors. MakeHuman's licensing statement
includes the base mesh and bundled textures:
https://github.com/makehumancommunity/makehuman/blob/master/makehuman/license.txt
The system pack index identifies this skin as authored by `makehuman_system`, CC0.

Afterfall crops the anatomical region, reduces the mesh, maps it to its existing
rig, and creates its own outfit and equipment. The runtime skin detail map is
resized and neutralized in Blender to retain the game's per-person palette.
The user's reference board guides silhouette and wardrobe; its images are not
used as textures or redistributed with these assets.
