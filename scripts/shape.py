"""Cut connected playing surfaces from the largest landmasses in each outline."""

import json
import math
import sys

import numpy as np
import shapely as geo
from shapely import Polygon, affinity
from shapely.geometry.polygon import orient

# Short straits are joined for selected archipelagos. Long sea crossings
# use the largest landmass instead. All dimensions below are in table units.
STRAITS = {
    "JP": 0.056,
    "NZ": 0.055,
    "DK": 0.16,
    "US-MI": 0.046,
    "GB": 0.012,
    "CA": 0.009,
    "PH": 0.19,
    "IT": 0.032,
    "ID": 0.24,
    "GR": 0.022,
    "US-HI": 0.36,
    "SE": 0.023,
    "US-AK": 0.02,
    "PG": 0.03,
    "MY": 0.026,
    "TR": 0.022,
    "AU": 0.066,
    "HR": 0.036,
    "BS": 0.21,
    "FJ": 0.09,
    "US-MA": 0.028,
    "IE": 0.02,
    "CU": 0.033,
    "RU": 0.015,
    "NO": 0.018,
    "IS": 0.016,
    "EE": 0.065,
    "NL": 0.025,
    "VN": 0.018,
}
# Keep polar and continental outlines close to their familiar atlas projections.
CONIC = {
    "US": (-96, 38),
    "CA": (-96, 61),
    "RU": (99, 57),
    "US-AK": (-152, 64),
    "CN": (105, 33),
}


def project(code, ring):
    coords = np.asarray(ring)
    lon, lat = coords[:, 0], coords[:, 1]
    if code == "AQ":
        return np.column_stack(
            (
                (90 + lat) * np.sin(np.radians(lon)),
                -(90 + lat) * np.cos(np.radians(lon)),
            )
        )
    if code in CONIC:
        mid, ref = CONIC[code]
        sin = math.sin(math.radians(ref))
        theta = sin * np.radians((lon - mid + 180) % 360 - 180)
        rho = (
            180
            / math.pi
            * np.sqrt(1 + sin**2 - 2 * sin * np.sin(np.radians(lat)))
            / sin
        )
        return np.column_stack((rho * np.sin(theta), rho * np.cos(theta)))
    if code in ("FJ", "NZ", "KI", "TV"):
        lon = lon % 360
    return np.column_stack((lon, -lat))


def parts(p):
    if p.geom_type == "Polygon":
        return [p] if not p.is_empty else []
    return [x for x in geo.get_parts(p) if x.geom_type == "Polygon" and x.area > 0]


def largest(p):
    return max(parts(p), key=lambda t: t.area)


def span(p):
    x, y, u, v = p.bounds
    return max(u - x, v - y)


def normalise(p):
    x, y, *_ = p.bounds
    k = 1000 / span(p)
    return affinity.affine_transform(p, [k, 0, 0, k, -x * k, -y * k])


def outline(code, rings):
    polygons = []
    for ring in rings:
        if len(ring) < 4:
            continue
        raw = Polygon(project(code, ring))
        polygons.extend(parts(raw if raw.is_valid else raw.buffer(0)))
    polygons.sort(key=lambda p: p.area, reverse=True)
    anchor = polygons[0]
    factor = (
        1.0
        if code in CONIC or code == "AQ"
        else math.cos(math.radians(anchor.centroid.y))
    )
    anchor = affinity.scale(anchor, xfact=factor, origin=(0, 0))
    extent = span(anchor)
    # Join a handful of nearby islands without letting tiny, remote points
    # determine the scale of an entire table.
    main = anchor.simplify(0.003 * extent)
    gap = STRAITS.get(code, 0)
    if gap:
        islands = []
        for p in polygons[1:]:
            if p.area * factor < anchor.area * 0.002:
                break
            islands.append(
                affinity.scale(p, xfact=factor, origin=(0, 0)).simplify(0.003 * extent)
            )
        for _ in range(18 if code in ("ID", "PH", "DK") else 7):
            nearest = min(islands, key=lambda p: p.distance(main), default=None)
            if nearest is None or nearest.distance(main) > gap * extent:
                break
            a, b = (
                tuple(geo.shortest_line(main, nearest).coords)
                if main.distance(nearest) > 0
                else (None, None)
            )
            bridge = (
                geo.LineString([a, b]).buffer(
                    min(0.036 * extent, math.sqrt(nearest.area) * 0.25)
                )
                if a
                else nearest
            )
            joined = largest(geo.union_all([main, nearest, bridge]))
            if Polygon(joined.exterior).area < (main.area + nearest.area) * 1.18:
                main = joined
            islands.remove(nearest)
    base = normalise(Polygon(main.exterior)).simplify(5.2)
    radius = float(np.clip(38.5 * math.sqrt(base.area) / 1000, 14.4, 25.5))
    if code == "CL":
        radius = 13.6
    return base, radius


def playable(base, radius, expansion):
    # Morphological closing removes coves smaller than a ball.
    # Reopening the centre region guarantees room for a ball to return.
    smooth = base.buffer(radius * (expansion + 0.62)).buffer(-1.91 * radius)
    if len(parts(smooth)) > 1:
        # Keep long peninsulas (notably Chile, Norway and Thailand).
        # Widen only the narrow necks required to reach detached lobes.
        first = largest(smooth)
        for lobe in sorted(parts(smooth), key=lambda p: -p.area)[1:]:
            if lobe.area < radius**2 * 0.55:
                continue
            link = geo.shortest_line(first, lobe)
            corridor = link.buffer(radius * 0.57)
            if base.buffer(radius * 1.1).covers(link):
                first = largest(geo.union_all([first, corridor, lobe]))
        smooth = first
    core = largest(smooth)
    if span(core) < 920 and expansion < 1.32:
        return playable(base, radius, min(1.32, expansion + 0.32))
    shell = orient(Polygon(core.buffer(1.29 * radius).exterior), sign=1.0)
    outside = normalise(shell)
    points = np.asarray(outside.simplify(1.65).exterior.coords[:-1]).round(1)
    polygon = orient(Polygon(points), sign=1.0)
    return polygon, round(radius * 1000 / span(shell), 1)


def holes(table, r):
    border = table.exterior
    # Resample the boundary for uniform pocket candidates, favouring open
    # approaches and prominent points on the outline.
    lengths = np.linspace(0, border.length, 210, endpoint=False)
    points = geo.get_coordinates(geo.line_interpolate_point(border, lengths))
    left = geo.get_coordinates(
        geo.line_interpolate_point(border, (lengths - r * 1.6) % border.length)
    )
    right = geo.get_coordinates(
        geo.line_interpolate_point(border, (lengths + r * 1.6) % border.length)
    )
    tangent = right - left
    inward = np.column_stack((-tangent[:, 1], tangent[:, 0]))
    inward /= np.maximum(0.01, np.linalg.norm(inward, axis=1))[:, None]
    score = np.zeros(len(lengths))
    for d in (1.55, 2.7, 4.5, 6.5, 9):
        landing = points + inward * d * r
        clearance = geo.distance(border, geo.points(landing))
        ok = geo.contains_xy(table, *landing.T) & (clearance > r * 1.04)
        score += np.where(
            ok, np.minimum(clearance / r / d, 1) * 0.37, -1.5 if d <= 2.7 else 0
        )
    corner = np.sum(inward * ((left + right) / 2 - points), axis=1) / r
    quality = np.maximum(score + 0.96 * np.clip(corner, -1, 0.8), 0)
    centre = np.array(table.centroid.coords[0])
    dist = np.linalg.norm(points - centre, axis=1)
    picks = []
    for _ in range(6):
        weight = quality**0.72 * (dist / (dist.max() + 0.01)) ** 0.88
        if picks:
            weight[dist < 6.2 * r] = 0
        if weight.max() == 0:
            break
        index = np.argmax(weight)
        pt = points[index]
        picks.append(pt)
        distances = np.linalg.norm(points - pt, axis=1)
        dist = np.minimum(dist, distances) if len(picks) > 1 else distances
    return np.array(picks).round(1)


def rack(table, r, targets):
    # Position the triangular rack and cue on a common clear line. Search
    # long, open breaks first; use a narrow diamond for slender landmasses.
    x, y, u, v = table.bounds
    xs = np.arange(x + r, u - r, r * 0.72)
    ys = np.arange(y + r, v - r, r * 0.72)
    candidates = np.stack(np.meshgrid(xs, ys), axis=-1).reshape(-1, 2)
    open_area = table.buffer(-1.19 * r)
    candidates = candidates[geo.contains_xy(open_area, *candidates.T)]
    distances = geo.distance(table.exterior, geo.points(candidates))
    centre = np.array(table.centroid.coords[0])
    choices = []
    for size, arrangement in [(3.4, 0), (2.55, 1), (1.68, 2)]:
        inside = candidates[distances > size * r]
        if not len(inside):
            continue
        # Bound preparation cost independently of a country's shape.
        inside = inside[:: max(1, len(inside) // 110)]
        deep_area = table.buffer(-r * 2.4)
        roomy_area = table.buffer(-r * 4.35)
        for degrees in range(0, 360, 12):
            angle = math.radians(degrees)
            axis = np.array([math.cos(angle), math.sin(angle)])
            normal = np.array([-axis[1], axis[0]])
            if arrangement == 0:
                layout = [
                    (-1.76, 0),
                    (0, -1.02),
                    (0, 1.02),
                    (1.76, -2.04),
                    (1.76, 2.04),
                    (1.76, 0),
                ]
            elif arrangement == 1:
                layout = [
                    (-3.5, 0),
                    (-1.75, -1.02),
                    (-1.75, 1.02),
                    (0, 0),
                    (1.75, -1.02),
                    (1.75, 1.02),
                ]
            else:
                layout = [
                    (-4.9, 0),
                    (-2.86, -0.26),
                    (4.98, 0),
                    (1.04, -0.32),
                    (2.99, 0.32),
                    (-0.91, 0.38),
                ]
            offsets = np.asarray(layout) * r
            delta = offsets[:, 0, None] * axis + offsets[:, 1, None] * normal
            centres = inside + delta[0]
            positions = inside[:, None, :] + delta[None, :, :]
            legal = geo.contains_xy(
                open_area, positions[:, :, 0], positions[:, :, 1]
            ).all(axis=1)
            for target in targets:
                legal &= (
                    np.sum((positions - target) ** 2, axis=2) > (r * 3.35) ** 2
                ).all(axis=1)
            if not legal.any():
                continue
            span_steps = np.arange(0, 522.0, 0.53 * r)
            cue_line = centres[legal, None, :] - axis * span_steps[:, None]
            valid = geo.contains_xy(open_area, cue_line[:, :, 0], cue_line[:, :, 1])
            for target in targets:
                valid &= np.sum((cue_line - target) ** 2, axis=2) > (r * 2.24) ** 2
            valid = np.logical_and.accumulate(valid, axis=1)
            for target in targets:
                valid &= np.sum((cue_line - target) ** 2, axis=2) > (r * 3.9) ** 2
            d = span_steps[None, :]
            nice_break = 1.0 - abs(d - 370) / 520
            middle = np.linalg.norm(
                (cue_line + inside[legal, None, :]) * 0.5 - centre, axis=2
            )
            deep = geo.contains_xy(deep_area, cue_line[:, :, 0], cue_line[:, :, 1])
            roomy = geo.contains_xy(roomy_area, *inside[legal].T)
            score = (
                nice_break
                - 0.00053 * middle
                + 0.18 * deep
                + 0.105 * roomy[:, None]
                + axis[0] * 0.088
                + 0.022 * axis[1]
            )
            score[~valid | (d < 6.05 * r)] = -100
            i, j = np.unravel_index(score.argmax(), score.shape)
            if score[i, j] > -50:
                choices.append(
                    (score[i, j], np.vstack((cue_line[i, j], positions[legal][i])))
                )
        if choices:
            return max(choices, key=lambda item: item[0])[1].round(1)
    return None


def cut(record):
    code = record["id"]
    base, radius = outline(code, record["rings"])
    for expansion, scale in (
        (0.59, 1),
        (0.91, 0.95),
        (1.15, 0.88),
        (1.45, 0.78),
        (1.82, 0.68),
    ):
        table, r = playable(base, radius * scale, expansion)
        targets = holes(table, r)
        positions = rack(table, r, targets)
        if len(targets) >= 4 and positions is not None:
            return dict(
                id=code,
                name=record["name"],
                r=r,
                edge=np.asarray(table.exterior.coords[:-1]).flatten().tolist(),
                holes=targets.flatten().tolist(),
                rack=positions.flatten().tolist(),
            )
    raise ValueError(f"Cannot fit rack in {code}")


if __name__ == "__main__":
    records = json.load(sys.stdin)
    result = []
    for i, rec in enumerate(records):
        if i % 10 == 0:
            print(
                f"Cutting tables {i+1}-{i+10} of {len(records)}",
                file=sys.stderr,
                flush=True,
            )
        result.append(cut(rec))
    json.dump(result, sys.stdout, ensure_ascii=False, separators=(",", ":"))
