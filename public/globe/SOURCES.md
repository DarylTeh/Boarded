# Globe data sources

Loaded locally by the renderer. Nothing is fetched from the network at runtime. Textures are drawn
from these two files in the browser with a fixed-seed generator (src/renderer/textures.ts).

| File | Source | Licence |
|---|---|---|
| land.json | Natural Earth 1:50m land, `geojson/ne_50m_land.geojson` at tag v5.1.2 of github.com/nvkelso/natural-earth-vector | Public domain |
| lights.json | Airport coordinates from data/airports/airports.json (OurAirports); used as a stand-in for city lights, not measured night imagery | Public domain |

Format: land.json is an array of polygon rings, each a flat `[lon, lat, lon, lat, ...]` list.
lights.json is one flat `[lon, lat, ...]` list. Coordinates are rounded to 2 decimals and repeated
points are dropped. SHA-256 of the downloaded GeoJSON:
`e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b`.
