"""Draw a georeferenced isometric print from the 2024 DataSF spatial bins."""

import math


def render(path, features, bins):
    # Local east/north coordinates, rotated over the horizontal plane and tilted toward the viewer.
    def project(lon, lat, height=0):
        east = (lon + 122.441) * 7800
        south = (37.762 - lat) * 9900
        return (
            300 + 0.68 * (0.50 * east - 0.31 * south),
            174 + 0.68 * (0.15 * east + 0.25 * south) - 0.78 * height,
        )

    def coords(points):
        return " ".join(f"{x:.1f},{y:.1f}" for x, y in points)

    def polygon(points, color, stroke="none", width=0.4):
        return f'<polygon points="{coords(points)}" fill="{color}" stroke="{stroke}" stroke-width="{width}"/>'

    def blend(low, high, t):
        return "#" + "".join(f"{round(a + (b - a) * t):02x}" for a, b in zip(low, high))

    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 362" role="img" aria-label="Isometric map of reported incident rows in San Francisco in 2024">',
        '<defs><pattern id="points" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#a4babe" opacity=".38"/></pattern></defs>',
        '<rect width="660" height="362" fill="#152a30"/><rect width="660" height="362" fill="url(#points)"/>',
    ]
    for i in range(-18, 21):
        lon, lat = -122.44 + i * 0.01, 37.76 + i * 0.01
        for line in [
            (project(lon, 37.45), project(lon, 38.1)),
            (project(-122.72, lat), project(-122.13, lat)),
        ]:
            parts.append(
                f'<polyline points="{coords(line)}" fill="none" stroke="#617b7d" stroke-width=".55" opacity=".42"/>'
            )
    for f in features:
        for poly in f["geometry"]["coordinates"]:
            parts.append(
                polygon(
                    [project(x, y) for x, y in poly[0][::2]], "#32494a", "#91a5a1", 0.7
                )
            )

    cells = []
    for b in bins:
        x, y, n = int(b["x"]), int(b["y"]), int(b["n"])
        lon, lat = (x + 0.5) / 400, (y + 0.5) / 500
        if not (-122.525 < lon < -122.345 and 37.704 < lat < 37.836):
            continue
        cells.append((project(lon, lat)[1], lon, lat, n))
    for _, lon, lat, n in sorted(cells):
        h = min(111, 0.95 + math.sqrt(n) * 2.3)
        color = min(1, math.sqrt(n) / 21)
        footprint = [
            (lon - 0.00099, lat + 0.00078),
            (lon + 0.00099, lat + 0.00078),
            (lon + 0.00099, lat - 0.00078),
            (lon - 0.00099, lat - 0.00078),
        ]
        base = [project(x, y) for x, y in footprint]
        top = [project(x, y, h) for x, y in footprint]
        parts.append(
            polygon(
                [base[1], base[2], top[2], top[1]],
                blend((71, 97, 93), (160, 65, 35), color),
            )
        )
        parts.append(
            polygon(
                [base[2], base[3], top[3], top[2]],
                blend((104, 125, 113), (214, 95, 47), color),
            )
        )
        parts.append(polygon(top, blend((147, 168, 149), (255, 165, 83), color)))
    # Geographic callouts tie the spatial grid to recognizable parts of the city.
    for label, lon, lat, tx, ty in [
        ("Golden Gate Park", -122.483, 37.769, 64, 81),
        ("Mission", -122.417, 37.758, 520, 270),
    ]:
        px, py = project(lon, lat, 6)
        edge = tx if tx > px else tx + 98
        parts.append(
            f'<path d="M{px:.1f},{py:.1f} L{edge:.1f},{ty + 4} H{tx}" fill="none" stroke="#f4d9ad" stroke-width=".8"/>'
        )
        parts.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="2" fill="#fff0ce"/>')
        parts.append(
            f'<text x="{tx}" y="{ty}" font-family="monospace" font-size="10" fill="#fcecd1" paint-order="stroke" stroke="#172d32" stroke-width="2.5">{label.upper()}</text>'
        )
    parts.append("</svg>")
    path.write_text("".join(parts))
