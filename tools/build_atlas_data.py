"""Build the static atlas from DataSF public aggregates. Python 3, standard library only."""

import csv
import io
import json
import math
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

ASSETS = Path(__file__).resolve().parents[1] / "docs" / "assets"
API = "https://data.sfgov.org/resource/"
FIRST, LAST = 2018, 2024


def get(resource, **params):
    url = API + resource + "?" + urlencode({"$" + k: v for k, v in params.items()})
    return subprocess.check_output(
        ["curl", "-fsSL", "--retry", "3", "--max-time", "90", url]
    )


def groups(year):
    dimensions = (
        "analysis_neighborhood,incident_category,date_extract_m(incident_datetime)"
    )
    data = get(
        "wg3w-h783.csv",
        select=dimensions + " as month,count(*) as n",
        where=f"incident_year='{year}'",
        group=dimensions,
        limit=50000,
        order=dimensions,
    )
    rows = list(csv.DictReader(io.StringIO(data.decode())))
    assert 0 < len(rows) < 50000, "Unexpected or truncated result"
    return [
        (
            year,
            int(r["month"]),
            r["analysis_neighborhood"],
            r["incident_category"] or "Unclassified",
            int(r["n"]),
        )
        for r in rows
    ]


def simplify(line, tolerance=0.000065):
    """Douglas-Peucker simplification in local approximately isotropic coordinates."""
    if len(line) < 3:
        return line
    x, y = line[0]
    dx, dy = (line[-1][0] - x) * 0.79, line[-1][1] - y
    distances = []
    for px, py in line[1:-1]:
        ax, ay = (px - x) * 0.79, py - y
        t = min(1, max(0, (ax * dx + ay * dy) / (dx * dx + dy * dy or 1)))
        distances.append(math.hypot(ax - t * dx, ay - t * dy))
    if max(distances) <= tolerance:
        return [line[0], line[-1]]
    mid = 1 + distances.index(max(distances))
    return simplify(line[: mid + 1], tolerance)[:-1] + simplify(line[mid:], tolerance)


def save(name, data):
    (ASSETS / name).write_text(
        json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    )


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    features = json.loads(get("j2bu-swwd.geojson", limit=100))["features"]
    features.sort(key=lambda f: f["properties"]["nhood"])
    names = [f["properties"]["nhood"] for f in features]
    assert len(set(names)) == 41
    boundaries = []
    for f in features:
        polygons = []
        for polygon in f["geometry"]["coordinates"]:
            rings = []
            for ring in polygon:
                simple = simplify(ring)
                reduced = simple if len(simple) > 3 else ring
                rings.append([[round(x, 5), round(y, 5)] for x, y in reduced])
            polygons.append(rings)
        boundaries.append(polygons)
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = [
            row for block in pool.map(groups, range(FIRST, LAST + 1)) for row in block
        ]
    cats = sorted({r[3] for r in rows})
    assert not ({r[2] for r in rows} - set(names) - {""}), "Unmatched neighborhood"
    mapped = [
        [(y - FIRST) * 12 + m - 1, names.index(n), cats.index(c), v]
        for y, m, n, c, v in rows
        if n
    ]
    unmapped = sum(v for _, _, n, _, v in rows if not n)
    totals = json.loads(
        get(
            "wg3w-h783.json",
            select="incident_year,count(*) as n",
            where=f"incident_year between '{FIRST}' and '{LAST}'",
            group="incident_year",
        )
    )
    expected = {int(row["incident_year"]): int(row["n"]) for row in totals}
    for y in range(FIRST, LAST + 1):
        assert sum(v for year, _, _, _, v in rows if year == y) == expected[y], (
            f"Reconcile {y} before publishing"
        )
    save("districts.json", {"names": names, "polygons": boundaries})
    save(
        "counts.json",
        {
            "firstYear": FIRST,
            "lastYear": LAST,
            "categories": cats,
            "rows": mapped,
            "unmapped": unmapped,
            "retrieved": datetime.now(timezone.utc).date().isoformat(),
        },
    )
    hero_data = json.loads(
        get(
            "wg3w-h783.json",
            select="floor(latitude*500) as y,floor(longitude*400) as x,count(*) as n",
            where="incident_year='2024' and analysis_neighborhood is not null and latitude is not null",
            group="floor(latitude*500),floor(longitude*400)",
            limit=50000,
        )
    )
    assert 0 < len(hero_data) < 50000
    from render_cover import render

    render(ASSETS / "relief.svg", features, hero_data)
    print(
        f"{len(names)} neighborhoods, {len(cats)} categories, {sum(r[-1] for r in mapped):,} mapped rows; {unmapped:,} unmapped"
    )


if __name__ == "__main__":
    main()
