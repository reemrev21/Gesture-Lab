"""허공 박물관 모델 한 점 변환 (Blender 헤드리스 안에서 돈다). scripts/build-museum.py 가 부른다.

한 원본(여러 부분이면 함께)에서 감상용 <id>.glb 와 전시실용 <id>-lo.glb 두 벌을 낸다:
부분마다 가져오기(색·노멀 텍스처가 주어지면 그 재질로) → 변형 적용 → 경계 상자 중심을 원점, 가장 긴 변 1.0 → (석고상) 법선 재계산·30° 매끈
→ Decimate(collapse) → 텍스처 줄이기 → Draco·WebP GLB, asset.copyright 에 출처 문구.

사용: Blender --background --factory-startup --python scripts/museum-blender.py -- \
        --part "<모델>|<색 텍스처>|<노멀 텍스처>" [--part ...] --out public/museum --id <id> --faces 100000 --lo-faces 8000 \
        --tex 2048 --lo-tex 512 [--cast] [--material "#rrggbb:거칠기"] --credit "<문구>"
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector


def log(msg):
    print("[museum] " + msg, flush=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    # 모델|색 텍스처|노멀 텍스처 (텍스처는 비워도 됨)
    ap.add_argument("--part", action="append", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--id", required=True)
    ap.add_argument("--faces", type=int, required=True)
    ap.add_argument("--lo-faces", type=int, required=True)
    ap.add_argument("--tex", type=int, required=True)
    ap.add_argument("--lo-tex", type=int, required=True)
    ap.add_argument("--cast", action="store_true")
    # 텍스처 없는 메시에 줄 재질 "#rrggbb:거칠기" (둘 다 비워도 됨). 텍스처 부분에는 거칠기만 쓴다
    ap.add_argument("--material", default="")
    ap.add_argument("--credit", required=True)
    return ap.parse_args(argv)


def import_model(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".stl":
        if hasattr(bpy.ops.wm, "stl_import"):
            bpy.ops.wm.stl_import(filepath=path)
        else:
            bpy.ops.import_mesh.stl(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".ply":
        bpy.ops.wm.ply_import(filepath=path)
    else:
        raise SystemExit(f"모르는 형식: {path}")


def textured_material(name, color_path, normal_path, roughness):
    """색(·노멀) 이미지 텍스처를 쓰는 금속성 0 재질. 원본 MTL 은 파일 이름이 틀려 쓰지 않는다"""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(color_path)
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if normal_path:
        ntex = nodes.new("ShaderNodeTexImage")
        ntex.image = bpy.data.images.load(normal_path)
        ntex.image.colorspace_settings.name = "Non-Color"
        nmap = nodes.new("ShaderNodeNormalMap")
        links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def plain_material(color_hex, roughness):
    mat = bpy.data.materials.new("museum-plain")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    if color_hex:
        h = color_hex.lstrip("#")
        srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
        bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def set_material(objs, mat):
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)


def import_parts(parts, material):
    """부분마다 가져와 텍스처가 있으면 그 부분만의 재질을 붙인다. 텍스처 없는 메시는 material 이 있을 때 그 재질로"""
    color_hex, _, rough = material.partition(":")
    roughness = float(rough) if rough else None
    untextured = []
    for i, spec in enumerate(parts):
        model, color, normal = (spec.split("|") + ["", ""])[:3]
        before = set(bpy.context.scene.objects)
        import_model(model)
        new = [o for o in bpy.context.scene.objects if o not in before and o.type == "MESH"]
        if color:
            set_material(new, textured_material(f"museum-part{i}", color, normal, roughness))
        else:
            untextured += new
    if material and untextured:
        set_material(untextured, plain_material(color_hex, roughness))


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def tri_count(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def bake_transforms():
    """부모·변형을 메시 데이터에 굽고, 메시가 아닌 물체(빈 물체·카메라·조명)는 지운다."""
    objs = meshes()
    # 여러 물체가 한 메시 데이터를 나눠 쓰면 따로 떼어야 각자 변형을 구울 수 있다
    for o in objs:
        if o.data.users > 1:
            o.data = o.data.copy()
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)


def normalize():
    """전체 경계 상자 중심을 원점으로, 가장 긴 변을 1.0 으로."""
    objs = meshes()
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        for v in o.data.vertices:
            for i in range(3):
                lo[i] = min(lo[i], v.co[i])
                hi[i] = max(hi[i], v.co[i])
    size = hi - lo
    s = 1.0 / max(size)
    m = Matrix.Scale(s, 4) @ Matrix.Translation(-(lo + hi) / 2)
    for o in objs:
        o.data.transform(m)
        o.data.update()
    log(f"원본 크기 {size.x:.3f} × {size.y:.3f} × {size.z:.3f} (Blender Z 위) → 가장 긴 변 1.0")


def smooth_cast():
    for o in meshes():
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30))


def decimate(target):
    objs = meshes()
    total = tri_count(objs)
    ratio = target / total if total else 1.0
    if ratio < 1.0:
        for o in objs:
            mod = o.modifiers.new("decimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)
    log(f"삼각형 {total} → {tri_count(meshes())} (목표 {target})")


def shrink_images(limit):
    for img in bpy.data.images:
        w, h = img.size
        if max(w, h) > limit:
            k = limit / max(w, h)
            img.scale(max(1, round(w * k)), max(1, round(h * k)))
            log(f"텍스처 {img.name} {w}×{h} → {img.size[0]}×{img.size[1]}")


def export(path, credit):
    opts = dict(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_image_format="WEBP",
        export_copyright=credit,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    # 판마다 없는 옵션은 빼고 넘긴다
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in opts.items() if k in known})
    log(f"{os.path.basename(path)} {os.path.getsize(path) / 1e6:.2f} MB")


def main():
    a = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import_parts(a.part, a.material)
    bake_transforms()
    if not meshes():
        raise SystemExit("메시가 없음")
    normalize()
    if a.cast:
        smooth_cast()
    os.makedirs(a.out, exist_ok=True)

    decimate(a.faces)
    shrink_images(a.tex)
    export(os.path.join(a.out, a.id + ".glb"), a.credit)

    decimate(a.lo_faces)
    shrink_images(a.lo_tex)
    export(os.path.join(a.out, a.id + "-lo.glb"), a.credit)


main()
