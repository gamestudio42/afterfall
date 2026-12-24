# Imported city endurance fixture

`london-soho.json.gz` is an 800 m CityMap snapshot centered on Soho, London,
imported with the repository's normal Overpass building and terrain queries.
It contains 1,129 buildings and 539 road segments. Terrain means mapped land
cover, water and rail data here; no elevation service was used.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
[Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
This fixture is derived from OpenStreetMap and remains available under ODbL;
the repository's source-code license does not replace that data license.
Attribution is also embedded in the CityMap and remains visible in game.
Capture time, bounds, endpoint and uncompressed SHA-256 are in `source.json`.

The snapshot makes the optional hardware endurance probe repeatable without
network access or changes to the live map. It is test data, not part of the
web bundle. The probe creates an artificial resilient crowd, so its results
are not evidence about campaign difficulty or a player's build order.

```sh
ENDURANCE_MAP=tests/fixtures/imported-city/london-soho.json.gz PW_GPU=hardware pnpm test:e2e tests/e2e/imported-endurance.spec.ts --workers=1
```

Use a visible hardware browser for frame pacing. Frozen GPU timer probes can
run headless; headless RAF timing does not establish display frame rate.
