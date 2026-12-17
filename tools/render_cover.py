"""Draw a relief print of 2024 geocoded report density using parallel latitude profiles."""

import math


def render(path, features, bins):
    counts = {(int(b["x"]), int(b["y"])): int(b["n"]) for b in bins}
    rings = [
        ring for f in features for poly in f["geometry"]["coordinates"] for ring in poly
    ]
    edges = [(a, b) for ring in rings for a, b in zip(ring, ring[1:]) if a[1] != b[1]]

    def surface(lon, lat):
        # Sample the count grid at cell centers with a Gaussian kernel of one grid cell.
        u, v = lon * 400 - 0.5, lat * 500 - 0.5
        weighted = weights = 0
        for x in range(round(u) - 3, round(u) + 4):
            for y in range(round(v) - 3, round(v) + 4):
                w = math.exp(-((x - u) ** 2 + (y - v) ** 2) / 2)
                weights += w
                weighted += w * counts.get((x, y), 0)
        return math.sqrt(weighted / weights) * 3.35

    def project(lon, lat, h=0):
        dx, dy = (lon + 122.44) * 3320, (37.768 - lat) * 3900
        return 313 + dx - 0.44 * dy, 193 + 0.09 * dx + 0.39 * dy - h

    def points(seq):
        return " ".join(f"{x:.1f},{y:.1f}" for x, y in seq)

    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 362" role="img" aria-label="San Francisco incident density rendered as copper ridgelines">',
        '<defs><radialGradient id="sea"><stop stop-color="#23404a"/><stop offset="1" stop-color="#101e2a"/></radialGradient><linearGradient id="land" x2=".3" y2="1"><stop stop-color="#648982"/><stop offset="1" stop-color="#273b40"/></linearGradient><pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".65" fill="#95b6b9" opacity=".38"/></pattern></defs>',
        '<rect width="660" height="362" fill="url(#sea)"/><rect width="660" height="362" fill="url(#dots)"/>',
    ]
    outlines = ["M" + points([project(x, y) for x, y in ring]) + "Z" for ring in rings]
    land = " ".join(outlines)
    for thickness, color in [(10, "#29444e"), (6, "#3c5860"), (3, "#1a3039")]:
        parts.append(
            f'<path d="{land}" fill="none" stroke="{color}" stroke-width="{thickness}" stroke-linejoin="round"/>'
        )
    parts.append(
        f'<path d="{land}" fill="url(#land)" stroke="#96b6a4" stroke-width=".5"/>'
    )

    # Intersect each latitude with the union of neighborhood polygons before drawing the profile.
    for row in range(123):
        lat = 37.835 - row * 0.00105
        crossings = sorted(
            a[0] + (lat - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
            for a, b in edges
            if min(a[1], b[1]) <= lat < max(a[1], b[1])
        )
        spans = []
        for lo, hi in zip(crossings[::2], crossings[1::2]):
            if spans and lo - spans[-1][1] < 0.00003:
                spans[-1] = (spans[-1][0], hi)
            else:
                spans.append((lo, hi))
        for lo, hi in spans:
            if hi - lo < 0.0001:
                continue
            n = max(2, math.ceil((hi - lo) / 0.00078))
            sample = [lo + (hi - lo) * i / n for i in range(n + 1)]
            heights = [surface(x, lat) for x in sample]
            crest = [project(x, lat, h) for x, h in zip(sample, heights)]
            parts.append(
                f'<polygon points="{points([project(lo, lat), *crest, project(hi, lat)])}" fill="#263a40"/>'
            )
            # Continuous color depends on local height along the ridge.
            for i in range(0, n, 3):
                end = min(i + 3, n)
                t = min(1, sum(heights[i : end + 1]) / (end - i + 1) / 55)
                rgb = [
                    round(a + (b - a) * t)
                    for a, b in zip((108, 170, 163), (255, 145, 69))
                ]
                color = "#%02x%02x%02x" % tuple(rgb)
                parts.append(
                    f'<polyline points="{points(crest[i : end + 1])}" fill="none" stroke="{color}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>'
                )
    for name, lon, lat, tx, ty in [
        ("GOLDEN GATE PARK", -122.4827, 37.7693, 42, 82),
        ("TENDERLOIN", -122.414, 37.7846, 449, 71),
        ("MISSION", -122.4155, 37.756, 498, 276),
    ]:
        x, y = project(lon, lat, surface(lon, lat))
        end = tx if tx > x else tx + 81
        parts.append(
            f'<path d="M{x:.1f},{y:.1f} L{end},{ty + 5} H{tx}" fill="none" stroke="#dfcbab" stroke-width=".8"/><circle cx="{x:.1f}" cy="{y:.1f}" r="2.4" fill="#ffce91"/><text x="{tx}" y="{ty}" fill="#f9e6c5" stroke="#162a32" stroke-width="3" paint-order="stroke" font-family="monospace" font-size="10">{name}</text>'
        )
    parts.append("</svg>")
    path.write_text("".join(parts))
