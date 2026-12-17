# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2,<3"]
# ///
"""Run with uv run tools/build_atlas_streets.py to refresh the atlas street overlay."""

import json
from shapely.geometry import MultiPolygon, shape
from shapely.strtree import STRtree
from build_atlas_data import ASSETS, get

roads = json.loads(
    get(
        "3psu-pn9h.json",
        select="line,streetname",
        where="active=true AND line IS NOT NULL",
        order="cnn",
        limit=50000,
    )
)
assert 10000 < len(roads) < 50000
geography = json.loads((ASSETS / "districts.json").read_text())
districts = [
    MultiPolygon([shape({"type": "Polygon", "coordinates": p}) for p in polys]).buffer(
        0
    )
    for polys in geography["polygons"]
]
tree = STRtree(districts)
layers = [[[], []] for name in geography["names"]]
corridors = {
    "MARKET ST",
    "GEARY BLVD",
    "VAN NESS AVE",
    "MISSION ST",
    "19TH AVE",
    "3RD ST",
    "FULTON ST",
}
for road in roads:
    line = shape(road["line"]).simplify(0.00005)
    for i in tree.query(line, predicate="intersects"):
        clipped = line.intersection(districts[i])
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type != "LineString" or part.length < 0.00003:
                continue
            points = [
                (round((x + 122.5) * 100000), round((y - 37.7) * 100000))
                for x, y in part.coords
            ]
            layers[i][int(road.get("streetname") in corridors)].append(
                [n for xy in points for n in xy]
            )
(ASSETS / "streets.json").write_text(json.dumps(layers, separators=(",", ":")))
print(f"Prepared street geometry for {len(layers)} neighborhoods")
