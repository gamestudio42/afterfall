"""Clothed anatomy for the reference pair, on Afterfall's existing joint locations."""

import math
from mathutils import Vector
import characters as base


def tube(body, points, radii, bind, material="skin", color=(1, 1, 1), sides=6):
    """Continuous small curved volume, used for fingers and thumb pads."""
    points = [Vector(p) for p in points]
    verts = []
    for j, point in enumerate(points):
        tangent = (
            points[min(j + 1, len(points) - 1)] - points[max(0, j - 1)]
        ).normalized()
        guide = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((0, 1, 0))
        u = tangent.cross(guide).normalized()
        v = tangent.cross(u).normalized()
        for k in range(sides):
            angle = math.tau * k / sides
            verts.append(point + radii[j] * (u * math.cos(angle) + v * math.sin(angle)))
    faces = []
    for j in range(len(points) - 1):
        for k in range(sides):
            n = (k + 1) % sides
            faces.append(
                (j * sides + k, j * sides + n, (j + 1) * sides + n, (j + 1) * sides + k)
            )
    faces.extend(
        [
            tuple(range(sides - 1, -1, -1)),
            tuple((len(points) - 1) * sides + k for k in range(sides)),
        ]
    )
    body.add(verts, [bind] * len(verts), faces, material, color)


def hand(body, side, infected):
    n = "L" if side < 0 else "R"
    x = side * base.SHOULDER_W
    ha = base.one("hand" + n)
    closed = not infected and side == 1
    # Wrist, heel of the palm, metacarpals and knuckle arc. Fingers are distinct
    # geometry but rigid to the hand bone: no extra bones or simulated finger IK.
    body.loft(
        [
            (
                Vector((x, 0, 0.928)),
                0.025,
                0.027,
                base.two("fore" + n, "hand" + n, 0.3),
            ),
            (Vector((x, -0.002, 0.895)), 0.022, 0.030, ha),
            (Vector((x + side * 0.005, -0.007, 0.864)), 0.020, 0.038, ha),
            (Vector((x + side * 0.006, -0.010, 0.829)), 0.017, 0.032, ha),
        ],
        "skin",
        (0.92, 0.91, 0.89),
        sides=12,
    )
    if closed:
        # Four separate fingers curl around the existing crowbar/pistol grip.
        # Their arc leaves a channel at (x, -.034), instead of a solid mitten.
        for j, z in enumerate((0.875, 0.858, 0.841, 0.825)):
            radius = 0.0076 - j * 0.00045
            tube(
                body,
                [
                    (x + 0.018, -0.013, z),
                    (x + 0.021, -0.039, z - 0.002),
                    (x + 0.006, -0.057, z - 0.004),
                    (x - 0.013, -0.049, z - 0.005),
                    (x - 0.017, -0.028, z - 0.003),
                ],
                [radius, radius, radius * 0.9, radius * 0.8, 0.0045],
                ha,
            )
        tube(
            body,
            [
                (x - 0.015, 0.010, 0.882),
                (x - 0.027, -0.012, 0.878),
                (x - 0.022, -0.040, 0.867),
                (x - 0.008, -0.052, 0.859),
            ],
            [0.011, 0.010, 0.009, 0.006],
            ha,
        )
    else:
        # A relaxed free hand; the infected has a more uneven, hooked grasp.
        for j, (y, length) in enumerate(
            ((-0.030, 0.067), (-0.010, 0.076), (0.011, 0.069), (0.029, 0.053))
        ):
            curl = (0.026 if infected else 0.013) + j * 0.002
            root = Vector((x + side * 0.004, y, 0.835))
            tube(
                body,
                [
                    root,
                    root + Vector((-side * 0.004, -0.002, -length * 0.4)),
                    root + Vector((-side * curl, -0.007, -length * 0.83)),
                    root + Vector((-side * (curl + 0.007), -0.012, -length)),
                ],
                [0.008, 0.0074, 0.006, 0.0045],
                ha,
            )
        tube(
            body,
            [
                (x - side * 0.011, -0.026, 0.884),
                (x - side * 0.026, -0.047, 0.864),
                (x - side * 0.030, -0.052, 0.841),
                (x - side * 0.023, -0.048, 0.829),
            ],
            [0.012, 0.011, 0.008, 0.0055],
            ha,
        )


def add_anatomy(body, infected):
    """Tapered limbs and sewn clothing volumes, without the old global limb inflation."""
    V = Vector
    material = "cloth" if infected else "lining"
    color = (0.73, 0.76, 0.65) if infected else (0.10, 0.125, 0.115)
    pelvis, chest = base.one("pelvis"), base.one("chest")
    start = len(body.verts)
    body.loft(
        [
            (V((0, 0.002, 0.865)), 0.174, 0.130, pelvis),
            (V((0, 0.002, 0.91)), 0.178, 0.132, pelvis),
            (V((0, 0.002, 0.97)), 0.166, 0.126, pelvis),
            (V((0, 0, 1.06)), 0.161, 0.122, base.two("pelvis", "spine")),
            (V((0, 0, 1.16)), 0.178, 0.136, base.two("spine", "chest")),
            (V((0, -0.003, 1.28)), 0.204, 0.142, chest),
            (V((0, -0.002, 1.37)), 0.204, 0.132, chest),
            (V((0, 0, 1.42)), 0.200, 0.101, chest),
            (V((0, 0, 1.473)), 0.070, 0.064, chest),
        ],
        material,
        color,
        sides=16,
    )
    # Small diagonal tension folds at the waist; avoid the shoulder joint itself.
    for v in body.verts[start:]:
        waist = math.exp(-(((v.z - 1.015) / 0.12) ** 2))
        v.y += 0.004 * waist * math.sin(v.z * 64 + v.x * 23)
        if infected and v.z < 0.90:
            v.z += 0.018 * math.sin(v.x * 63 + v.y * 22)
    body.loft(
        [
            (V((0, 0, 1.46)), 0.053, 0.054, chest),
            (V((0, -0.002, 1.52)), 0.047, 0.051, base.one("neck")),
            (V((0, -0.005, 1.57)), 0.046, 0.052, base.one("head")),
        ],
        "skin",
        (0.84, 0.85, 0.82),
        sides=12,
        caps=(False, False),
    )
    for side, n in ((-1, "L"), (1, "R")):
        x = side * base.SHOULDER_W
        up, fo = "upper" + n, "fore" + n
        rings = [
            (
                V((x - side * 0.040, 0, 1.447)),
                0.045,
                0.052,
                base.two("chest", up, 0.85),
            ),
            (V((x - side * 0.003, 0, 1.416)), 0.058, 0.060, base.one(up)),
            (V((x, 0, 1.36)), 0.060, 0.059, base.one(up)),
            (V((x, 0, 1.29)), 0.052, 0.054, base.one(up)),
            (V((x, -0.002, 1.22)), 0.045, 0.048, base.one(up)),
            (V((x, 0, 1.19)), 0.044, 0.047, base.two(up, fo, 0.8)),
            (V((x, 0.001, 1.155)), 0.043, 0.045, base.two(up, fo, 0.5)),
            (V((x, -0.003, 1.12)), 0.044, 0.046, base.two(up, fo, 0.2)),
            (V((x, -0.005, 1.085)), 0.047, 0.049, base.one(fo)),
            (V((x, -0.003, 1.045)), 0.043, 0.045, base.one(fo)),
            (V((x, -0.001, 0.99)), 0.035, 0.038, base.one(fo)),
            (V((x, 0, 0.945)), 0.030, 0.032, base.one(fo)),
            (V((x, 0, 0.928)), 0.032, 0.034, base.one(fo)),
        ]
        segments = [(material, color)] * 12
        if infected and side < 0:
            segments[6:] = [("skin", (0.80, 0.82, 0.77))] * 6
        body.loft(rings, material, color, sides=12, segments=segments)
        hand(body, side, infected)
        th, sh = "thigh" + n, "shin" + n
        x = side * base.HIP_W
        body.loft(
            [
                (V((x, 0, 0.945)), 0.090, 0.103, base.two("pelvis", th, 0.15)),
                (V((x, 0, 0.895)), 0.090, 0.103, base.one(th)),
                (V((x, 0, 0.80)), 0.086, 0.102, base.one(th)),
                (V((x, 0.003, 0.72)), 0.080, 0.091, base.one(th)),
                (V((x, 0, 0.63)), 0.070, 0.082, base.one(th)),
                (V((x, -0.004, 0.585)), 0.065, 0.075, base.one(th)),
                (V((x, -0.004, 0.545)), 0.062, 0.070, base.two(th, sh, 0.8)),
                (V((x, -0.005, 0.50)), 0.061, 0.069, base.two(th, sh, 0.5)),
                (V((x, -0.002, 0.455)), 0.060, 0.069, base.two(th, sh, 0.2)),
                (V((x, 0.010, 0.40)), 0.063, 0.076, base.one(sh)),
                (V((x, 0.008, 0.33)), 0.058, 0.069, base.one(sh)),
                (V((x, 0.002, 0.26)), 0.052, 0.058, base.one(sh)),
                (V((x, 0.002, 0.235)), 0.056, 0.060, base.one(sh)),
                (
                    V((x, 0.002, 0.225)),
                    0.043 * base.LIMB[0],
                    0.047 * base.LIMB[1],
                    base.one(sh),
                ),
            ],
            "pants",
            (0.88, 0.91, 0.89),
            sides=12,
        )


def vest(body, utility=False):
    """Open cloth shell with continuous lapels, a sewn hem and actual edge thickness."""
    rings = [
        (0.94, 0.188, 0.145, base.one("pelvis"), 0.19),
        (1.03, 0.181, 0.143, base.two("pelvis", "spine"), 0.18),
        (1.15, 0.197, 0.153, base.two("spine", "chest"), 0.18),
        (1.27, 0.220, 0.161, base.one("chest"), 0.20),
        (1.37, 0.222, 0.151, base.one("chest"), 0.29),
        (1.43, 0.178, 0.117, base.one("chest"), 0.54),
        (1.477, 0.083, 0.080, base.one("chest"), 0.64),
    ]
    if utility:
        # A short, squared work vest, without the field pack's collar and lapels.
        rings = [
            (z, rx * 1.025, ry * 1.035, bind, gap * 0.55)
            for z, rx, ry, bind, gap in rings
            if z > 1.0
        ]
    sides = 20
    verts = []
    binds = []
    faces = []
    for z, rx, ry, bind, gap in rings:
        for j in range(sides + 1):
            a = -math.pi / 2 + gap + (math.tau - 2 * gap) * j / sides
            x = rx * math.cos(a)
            y = ry * math.sin(a)
            fold = (
                0.003 * math.sin(z * 58 + a * 3) * math.exp(-(((z - 1.1) / 0.22) ** 2))
            )
            verts.append(Vector((x * (1 + fold / rx), y + fold, z)))
            binds.append(bind)
    stride = sides + 1
    for i in range(len(rings) - 1):
        for j in range(sides):
            a = i * stride + j
            faces.append((a, a + 1, a + stride + 1, a + stride))
    # Rim only: the under-shirt hides the inside, so no duplicate inner shell.
    border = list(range(stride)) + [i * stride + sides for i in range(1, len(rings))]
    border += list(
        range((len(rings) - 1) * stride + sides - 1, (len(rings) - 1) * stride - 1, -1)
    )
    border += [i * stride for i in range(len(rings) - 2, 0, -1)]
    edge_start = len(verts)
    for i in border:
        v = verts[i].copy()
        v.x *= 0.978
        v.y *= 0.975
        verts.append(v)
        binds.append(binds[i])
    for j, i in enumerate(border):
        k = (j + 1) % len(border)
        faces.append((i, border[k], edge_start + k, edge_start + j))
    body.add(verts, binds, faces, "cloth", (0.61, 0.65, 0.52))


def shoulder_strap(body, side):
    points = [
        Vector((side * x, y, z))
        for x, y, z in (
            (0.12, -0.139, 1.20),
            (0.12, -0.143, 1.28),
            (0.12, -0.132, 1.36),
            (0.11, -0.093, 1.432),
            (0.10, -0.035, 1.468),
            (0.10, 0.025, 1.468),
            (0.11, 0.10, 1.429),
            (0.12, 0.17, 1.39),
        )
    ]
    verts = []
    binds = []
    faces = []
    for j, p in enumerate(points):
        tangent = (
            points[min(j + 1, len(points) - 1)] - points[max(0, j - 1)]
        ).normalized()
        normal = Vector((1, 0, 0)).cross(tangent).normalized()
        for x, n in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            verts.append(p + Vector((x * 0.013, 0, 0)) + normal * n * 0.003)
            binds.append(base.two("spine", "chest") if j == 0 else base.one("chest"))
    for j in range(len(points) - 1):
        for k in range(4):
            n = (k + 1) % 4
            faces.append((j * 4 + k, j * 4 + n, (j + 1) * 4 + n, (j + 1) * 4 + k))
    faces.extend([(3, 2, 1, 0), tuple((len(points) - 1) * 4 + k for k in range(4))])
    body.add(verts, binds, faces, "leather", (0.17, 0.14, 0.09))
