"""Anatomical survivor study, adapted to Afterfall's rig and asset budget.

The head uses the CC0 MakeHuman base mesh; see vendor/makehuman/README.md.
Clothing, gear, wear, retargeting and export are authored here for this game.
"""

import math
import json
import hashlib
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
import characters as base
from reference_body import add_anatomy, vest, shoulder_strap

ROOT = Path(__file__).resolve().parents[2]
VENDOR = Path(__file__).parent / "vendor/makehuman"
STUDY = ROOT / "docs/art/character-reference"
OUT = ROOT / "apps/web/public/art/reference"


def compact(body):
    used = sorted({i for face in body.faces for i in face})
    remap = {old: new for new, old in enumerate(used)}
    body.verts = [body.verts[i] for i in used]
    body.binds = [body.binds[i] for i in used]
    body.faces = [tuple(remap[i] for i in face) for face in body.faces]
    body.rigid_details = {remap[i] for i in body.rigid_details if i in remap}


def head_point(v):
    # MakeHuman is Y-up, facing +Z. Preserve its proportions at human scale.
    return Vector((v[0] * 0.105, -(v[2] - 0.15) * 0.105, 1.515 + (v[1] - 5.89) * 0.12))


def add_head(body, infected):
    points, uvs, faces, face_uvs = [], [], [], []
    group = ""
    for line in (VENDOR / "base.obj").read_text().splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == "v":
            points.append(tuple(map(float, fields[1:4])))
        elif fields[0] == "vt":
            uvs.append(tuple(map(float, fields[1:3])))
        elif fields[0] == "g":
            group = fields[1]
        elif fields[0] == "f" and group == "body":
            corners = [tuple(int(k) - 1 for k in f.split("/")[:2]) for f in fields[1:]]
            if all(points[v][1] > 5.8 for v, uv in corners):
                # Closed lips and fitted eyeballs hide these internal UV islands.
                # Spending vertices on them reduced the budget available to hands.
                if all(
                    uvs[uv][0] < 0.2 or (uvs[uv][0] > 0.74 and uvs[uv][1] < 0.13)
                    for v, uv in corners
                ):
                    continue
                faces.append(tuple(v for v, uv in corners))
                face_uvs.append([uvs[uv] for v, uv in corners])
    used = sorted({v for f in faces for v in f})
    remap = {v: i for i, v in enumerate(used)}
    mesh = bpy.data.meshes.new("Anatomical head authoring")
    mesh.from_pydata(
        [head_point(points[v]) for v in used],
        [],
        [tuple(remap[v] for v in f) for f in faces],
    )
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly, coords in zip(mesh.polygons, face_uvs):
        for loop, uv in zip(poly.loop_indices, coords):
            uv_layer.data[loop].uv = uv
    ob = bpy.data.objects.new("Head reduction", mesh)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    decimate = ob.modifiers.new(
        "Keep facial anatomy within the character budget", "DECIMATE"
    )
    decimate.ratio = 0.26
    decimate.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    mesh = ob.data
    head_start = len(body.verts)
    face_start = len(body.faces)
    verts = [v.co.copy() for v in mesh.vertices]
    if infected:
        for v in verts:
            # A gaunt cheek and slight asymmetric jaw retain recognisable anatomy.
            gaunt = math.exp(-(((v.z - 1.66) / 0.05) ** 2))
            v.x *= 1 - 0.08 * gaunt
            if v.z < 1.64:
                v.x += 0.004 * gaunt
    binds = [
        base.one("head")
        if v.z > 1.57
        else base.two("neck", "head", max(0, min(1, (1.57 - v.z) / 0.06)))
        for v in verts
    ]
    body.add(
        verts, binds, [tuple(p.vertices) for p in mesh.polygons], "skin", (1, 1, 1)
    )
    for i, poly in enumerate(mesh.polygons):
        body.uvs[face_start + i] = {
            head_start + mesh.loops[k].vertex_index: tuple(
                mesh.uv_layers.active.data[k].uv
            )
            for k in poly.loop_indices
        }

    # One connected scalp prevents isolated triangles from flipping their normals.
    # The cut follows the temples and clears the ear, with a short swept crown.
    def hairline(v):
        front = base.smooth((-v.y - 0.015) / 0.08)
        return 1.66 + 0.092 * front + 0.004 * math.sin(v.x * 45)

    hair_faces = [
        tuple(poly.vertices)
        for poly in mesh.polygons
        if all(verts[i].z > hairline(verts[i]) for i in poly.vertices)
    ]
    hair_used = sorted({i for face in hair_faces for i in face})
    hair_index = {v: i for i, v in enumerate(hair_used)}
    hair = []
    for i in hair_used:
        v = verts[i].copy()
        v += mesh.vertices[i].normal * 0.006
        crown = base.smooth((v.z - 1.75) / 0.065)
        v.z += 0.013 * crown
        v.x += 0.009 * crown
        hair.append(v)
    body.add(
        hair,
        [base.one("head")] * len(hair),
        [tuple(hair_index[i] for i in f) for f in hair_faces],
        "hair",
        (0.68, 0.65, 0.6),
    )
    for side in (-1, 1):
        body.loft(
            [
                (
                    Vector((side * 0.014, -0.108, 1.705)),
                    0.0028,
                    0.002,
                    base.one("head"),
                ),
                (Vector((side * 0.033, -0.107, 1.709)), 0.003, 0.002, base.one("head")),
                (
                    Vector((side * 0.054, -0.096, 1.703)),
                    0.0017,
                    0.0015,
                    base.one("head"),
                ),
            ],
            "hair",
            (0.35, 0.33, 0.30),
            sides=6,
            axis="x",
        )
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    # Small eyeballs inside the anatomical sockets; iris and pupil remain geometry.
    for side in (-1, 1):
        centre = head_point((side * 0.3077, 7.2842, 1.2453))
        x, y, z = centre
        bind = base.one("head")
        body.loft(
            [
                (Vector((x, y - 0.012, z)), 0.003, 0.003, bind),
                (Vector((x, y - 0.009, z)), 0.008, 0.008, bind),
                (Vector((x, y, z)), 0.012, 0.012, bind),
                (Vector((x, y + 0.009, z)), 0.008, 0.008, bind),
            ],
            "eye_surface",
            (0.57, 0.59, 0.55),
            sides=16,
            axis="y",
        )
        body.loft(
            [
                (Vector((x, y - 0.0123, z)), 0.0044, 0.0044, bind),
                (Vector((x, y - 0.013, z)), 0.0036, 0.0036, bind),
            ],
            "eyes" if infected else "eye_surface",
            (0.38, 0.43, 0.23) if infected else (0.12, 0.17, 0.13),
            sides=16,
            axis="y",
        )
        body.loft(
            [
                (Vector((x, y - 0.0132, z)), 0.0018, 0.0018, bind),
                (Vector((x, y - 0.0135, z)), 0.0016, 0.0016, bind),
            ],
            "eye_surface",
            (0.018, 0.017, 0.016),
            sides=12,
            axis="y",
        )


def pouch(
    body,
    x,
    y,
    z,
    width,
    depth,
    height,
    bind,
    material="detail",
    color=(0.32, 0.27, 0.19),
):
    body.loft(
        [
            (Vector((x, y, z - height / 2)), width * 0.38, depth * 0.38, bind),
            (Vector((x, y, z - height * 0.36)), width / 2, depth / 2, bind),
            (Vector((x, y, z + height * 0.36)), width / 2, depth / 2, bind),
            (Vector((x, y, z + height / 2)), width * 0.39, depth * 0.39, bind),
        ],
        material,
        color,
        sides=12,
        square=2.7,
    )


def add_outfit(body, infected):
    V = Vector
    chest, pelvis = base.one("chest"), base.one("pelvis")
    if not infected:
        vest(body)
        for side in (-1, 1):
            pouch(
                body,
                side * 0.12,
                -0.15,
                1.18,
                0.12,
                0.055,
                0.14,
                base.two("spine", "chest"),
                "cloth",
                (0.51, 0.57, 0.40),
            )
            body.strip(
                (side * 0.067, -0.17, 1.25),
                (side * 0.172, -0.13, 1.25),
                0.012,
                0.009,
                chest,
                chest,
                "detail",
                (0.22, 0.23, 0.17),
            )
            pouch(
                body,
                side * 0.13,
                -0.135,
                1.36,
                0.09,
                0.035,
                0.075,
                chest,
                "cloth",
                (0.62, 0.68, 0.51),
            )
        # Compact canvas pack, with a pocket, stitched straps and a rolled blanket.
        pack_start = len(body.verts)
        pouch(body, 0, 0.23, 1.21, 0.29, 0.19, 0.39, chest, "cloth", (0.47, 0.52, 0.36))
        pouch(
            body, 0, 0.335, 1.14, 0.19, 0.065, 0.15, chest, "cloth", (0.40, 0.46, 0.32)
        )
        body.loft(
            [
                (V((-0.155, 0.23, 1.44)), 0.049, 0.049, chest),
                (V((0.155, 0.23, 1.44)), 0.049, 0.049, chest),
            ],
            "lining",
            (0.34, 0.36, 0.29),
            sides=12,
            axis="x",
        )
        body.rigid_details.update(range(pack_start, len(body.verts)))
        for side in (-1, 1):
            shoulder_strap(body, side)
            pouch(
                body,
                side * 0.12,
                -0.15,
                1.28,
                0.030,
                0.010,
                0.031,
                chest,
                "detail",
                (0.17, 0.18, 0.16),
            )
        # A loose neck wrap masks the collar seam and adds a distinct upper silhouette.
        body.loft(
            [
                (V((0, 0.005, 1.48)), 0.087, 0.083, chest),
                (V((0, 0.004, 1.515)), 0.080, 0.077, base.two("chest", "neck")),
                (V((0, 0.003, 1.545)), 0.063, 0.064, base.one("neck")),
            ],
            "lining",
            (0.16, 0.18, 0.13),
            sides=20,
            caps=(False, False),
        )
        body.strip(
            (-0.035, -0.09, 1.50),
            (-0.07, -0.17, 1.30),
            0.057,
            0.012,
            chest,
            chest,
            "lining",
            (0.13, 0.15, 0.10),
        )
    # Cargo pockets, reinforced knees, rolled sleeves, boot lacing and a belt.
    for side, n in ((-1, "L"), (1, "R")):
        th, sh, fo = base.one("thigh" + n), base.one("shin" + n), base.one("fore" + n)
        pouch(
            body,
            side * 0.183,
            0.004,
            0.76,
            0.072,
            0.12,
            0.15,
            th,
            "pants",
            (0.70, 0.73, 0.72),
        )
        pouch(
            body,
            side * base.HIP_W,
            -0.078,
            0.53,
            0.115,
            0.018,
            0.135,
            base.two("thigh" + n, "shin" + n),
            "pants",
            (0.56, 0.60, 0.59),
        )
        if not infected or side == 1:
            x = side * base.SHOULDER_W
            body.loft(
                [
                    (V((x, 0, 0.935)), 0.033, 0.035, fo),
                    (V((x, 0, 0.957)), 0.035, 0.037, fo),
                ],
                "lining",
                (0.14, 0.16, 0.14),
                sides=12,
                caps=(False, False),
            )
        x = side * base.HIP_W
        if not infected or side == -1:
            for z in (0.12, 0.15, 0.18, 0.21):
                body.strip(
                    (x - 0.024, -0.062, z),
                    (x + 0.024, -0.062, z + 0.012),
                    0.008,
                    0.006,
                    sh,
                    sh,
                    "detail",
                    (0.19, 0.17, 0.13),
                )
    body.loft(
        [
            (V((0, 0, 0.965)), 0.187, 0.145, pelvis),
            (V((0, 0, 0.991)), 0.185, 0.143, pelvis),
        ],
        "detail",
        (0.18, 0.14, 0.09),
        sides=20,
        caps=(False, False),
    )
    pouch(
        body, 0, -0.15, 0.98, 0.045, 0.012, 0.035, pelvis, "detail", (0.28, 0.29, 0.25)
    )


def build_reference(infected):
    b = base.build_body(infected)
    # Keep the proven soles and weapon grips; rebuild all clothed anatomy above.
    keep = [
        i
        for i, face in enumerate(b.faces)
        if b.materials[i] in ("crowbar", "pistol", "rifle")
        or max(b.verts[v].z for v in face) <= 0.226
    ]
    b.faces = [b.faces[i] for i in keep]
    b.materials = [
        "leather" if b.materials[i] == "detail" else b.materials[i] for i in keep
    ]
    b.colors = [b.colors[i] for i in keep]
    compact(b)
    add_anatomy(b, infected)
    add_outfit(b, infected)
    b.uvs = {}
    add_head(b, infected)
    return b


def image_from_pixels(name, pixels, color=True):
    h, w, _ = pixels.shape
    image = bpy.data.images.new(name, width=w, height=h, alpha=True)
    image.colorspace_settings.name = "sRGB" if color else "Non-Color"
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    image.pack()
    return image


def textures():
    cached = bpy.data.images.get("Neutral skin detail")
    if cached:
        return (
            cached,
            bpy.data.images["Worn fabric"],
            bpy.data.images["Fabric weave normal"],
        )
    skin = bpy.data.images.load(str(VENDOR / "skin.png"), check_existing=False)
    skin.name = "Neutral skin detail"
    skin.scale(512, 512)
    # A neutral detail map preserves the game's identity tint without multiplying
    # an already coloured photographic albedo by a second full skin colour.
    px = np.array(skin.pixels[:], dtype=np.float32).reshape(512, 512, 4)
    rgb = px[:, :, :3]
    luminance = rgb @ np.array([0.2126, 0.7152, 0.0722])
    rgb[:] = np.clip((luminance[:, :, None] ** 0.55) * 1.25, 0.08, 1)
    skin.pixels.foreach_set(px.ravel())
    skin.pack()
    n = 128
    y, x = np.mgrid[:n, :n]
    rng = np.random.default_rng(4242)
    weave = (np.sin(x * math.pi / 2) * np.sin(y * math.pi / 2)) * 0.035
    grain = rng.normal(0, 0.018, (n, n))
    fading = 0.025 * np.sin(x * 0.105 + np.sin(y * 0.065)) * np.cos(y * 0.09)
    value = np.clip(0.84 + weave + grain + fading, 0.65, 1)
    fabric = np.ones((n, n, 4))
    fabric[:, :, :3] = value[:, :, None]
    # A subtle tangent normal weave; keep it quiet at tactical distances.
    normal = np.ones((n, n, 4))
    normal[:, :, 0] = 0.5 + np.sin(x * math.pi / 2) * 0.045
    normal[:, :, 1] = 0.5 + np.sin(y * math.pi / 2) * 0.045
    normal[:, :, 2] = 0.995
    return (
        skin,
        image_from_pixels("Worn fabric", fabric),
        image_from_pixels("Fabric weave normal", normal, False),
    )


def finish_reference(ob, infected, body):
    mesh = ob.data
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        material = mesh.materials[poly.material_index].name.split(".")[0]
        authored = body.uvs.get(poly.index)
        for loop in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop].vertex_index].co
            if authored:
                # Recalculating outward normals may rotate/reverse polygon loops.
                # Match by vertex, never by the original corner's list position.
                coord = authored[mesh.loops[loop].vertex_index]
            elif material == "skin":
                coord = (0.45, 0.65)
            elif material == "hair":
                coord = (v.x * 5, v.z * 4)
            else:
                coord = ((v.x + v.y) * 5, v.z * 5)
            uv.data[loop].uv = coord
    skin, fabric, normal = textures()
    for mat in mesh.materials:
        name = mat.name.split(".")[0]
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = (
            0.67
            if name == "skin"
            else 0.9
            if name in ("cloth", "pants", "lining")
            else 0.78
        )
        if name in ("eye_surface", "eyes", "pistol", "rifle", "crowbar"):
            continue
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = skin if name == "skin" else fabric
        attr = next(n for n in nodes if n.bl_idname == "ShaderNodeVertexColor")
        # The glTF exporter recognises the modern colour Mix node and preserves
        # COLOR_0. Legacy MixRGB silently exports white vertex colours here.
        multiply = nodes.new("ShaderNodeMix")
        multiply.data_type = "RGBA"
        multiply.blend_type = "MULTIPLY"
        multiply.inputs[0].default_value = 1
        links.new(attr.outputs["Color"], multiply.inputs[6])
        links.new(tex.outputs["Color"], multiply.inputs[7])
        links.new(multiply.outputs[2], bsdf.inputs["Base Color"])
        if name in ("cloth", "pants", "lining", "hair"):
            texn = nodes.new("ShaderNodeTexImage")
            texn.image = normal
            bump = nodes.new("ShaderNodeNormalMap")
            bump.inputs["Strength"].default_value = 0.3
            links.new(texn.outputs["Color"], bump.inputs["Color"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # Local material wear is smooth vertex paint, never random triangle colours.
    colors = mesh.color_attributes["Color"]
    for poly in mesh.polygons:
        m = mesh.materials[poly.material_index].name.split(".")[0]
        for loop in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop].vertex_index].co
            c = colors.data[loop].color
            if m in ("cloth", "pants", "lining"):
                dust = 0.10 * math.exp(
                    -(((v.z - 0.51) / 0.075) ** 2)
                ) + 0.08 * math.exp(-(((v.z - 1.13) / 0.06) ** 2))
                dirt = 0.16 * max(0, 1 - abs(v.z - 0.25) / 0.14)
                c[:3] = [min(1, k * (1 - dirt) + dust) for k in c[:3]]
            if infected and m == "skin":
                c[:3] = [c[0] * 0.90, c[1] * 0.83, c[2] * 0.86]
            colors.data[loop].color = c


def reference_pose(infected, name):
    pose = base.pose_for(infected, name)
    walking = name.startswith("walk")
    running = name.startswith("run")
    if not infected and (walking or running or name in ("stand", "breath", "shift")):
        # Carry the tool closer to the body; the free arm still counter-swings.
        arm = pose["armR"]
        arm["flex"] = arm.get("flex", 0) * 0.65 + base.rad(12 if running else 4)
        arm["elbow"] = max(base.rad(24), arm.get("elbow", 0))
        arm["wrist"] = base.rad(-4)
        arm["abduct"] = base.rad(8)
    if infected and (walking or name in ("stand", "breath", "shift")):
        # Uneven hands complement the dragging leg without changing its path.
        pose["armL"]["wrist"] = base.rad(23)
        pose["armR"]["wrist"] = base.rad(11)
    return pose


def generate_reference():
    OUT.mkdir(parents=True, exist_ok=True)
    for infected in (False, True):
        base.generate(
            infected,
            str(OUT),
            body_builder=build_reference,
            smooth_normals=True,
            finish_object=finish_reference,
            textured=True,
            pose_builder=reference_pose,
            generator="tools/blender/character_reference.py",
        )
    manifest_path = ROOT / "apps/web/public/art/manifest.json"
    manifest = json.loads(manifest_path.read_text())
    for name in ("walker", "infected"):
        path = OUT / (name + ".glb")
        relative = "reference/" + path.name
        entry = next((a for a in manifest["assets"] if a["file"] == relative), None)
        if entry is None:
            entry = {"name": "reference_" + name, "file": relative, "kind": "glb"}
            manifest["assets"].append(entry)
        entry.update(
            bytes=path.stat().st_size,
            sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
            generator="tools/blender/character_reference.py",
        )
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for infected, x in ((False, -0.65), (True, 0.65)):
        body = build_reference(infected)
        ob = base.make_object(
            "Infected study" if infected else "Survivor study",
            body.verts,
            body.faces,
            body.materials,
            body.colors,
        )
        finish_reference(ob, infected, body)
        ob.location.x = x
        ob["authoring_source"] = "tools/blender/character_reference.py"
    bpy.ops.wm.save_as_mainfile(filepath=str(STUDY / "pair.blend"))
