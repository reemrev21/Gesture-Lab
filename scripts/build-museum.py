#!/usr/bin/env python3
"""허공 박물관(air-museum) 유물 모델 받기·변환. 다시 돌릴 수 있는 스크립트.

- scripts/museum-sources.json 의 유물마다 원본을 ~/.cache/air-museum/ 에 받아 둔다 (SMK·Smithsonian).
  국립중앙박물관 zip 도 공개 링크로 받는다. Sketchfab(국가유산청) 원본만 로그인이 필요해 사람이 받아 넣는다 (없으면 안내만 하고 건너뜀).
- Blender 헤드리스(scripts/museum-blender.py)로 감상용 public/museum/<id>.glb 와
  전시실용 public/museum/<id>-lo.glb 를 만든다 (가장 긴 변 1.0, 경계 상자 중심이 원점, Draco, WebP).
- three 의 Draco 디코더를 public/museum/draco/ 로 복사한다 (실행 중 CDN 호출 없음).
- 감상용 한 점이 5MB 를 넘거나 합이 40MB 를 넘으면 종료 코드 1.

필요: Python 3, Blender 4.x 이상 (BLENDER 환경변수 또는 /Applications/Blender.app).
사용: python3 -I scripts/build-museum.py [--only ID ...] [--skip-fetch] [--fetch-only]
"""
import argparse
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, "scripts", "museum-sources.json")
BLENDER_SCRIPT = os.path.join(ROOT, "scripts", "museum-blender.py")
OUT_DIR = os.path.join(ROOT, "public", "museum")
DRACO_SRC = os.path.join(ROOT, "node_modules", "three", "examples", "jsm", "libs", "draco")
DRACO_FILES = ["draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"]
CACHE = os.path.expanduser("~/.cache/air-museum")
UA = "gesture-lab-air-museum/1.0 (one-off model fetch)"
DEFAULT_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
MAX_ONE_MB = 5.0
MAX_TOTAL_MB = 40.0
LO_FACES = 8000
TEX = 2048
LO_TEX = 512
MODEL_EXTS = (".glb", ".gltf", ".obj", ".stl", ".fbx", ".ply")

MANUAL = {
    "sketchfab": (
        "Sketchfab 모델 페이지({page})에 로그인한 뒤 Download 3D Model → glTF 의 'GLB' 를 받아\n"
        "    {cache} 에 두세요."
    ),
    "nmk": (
        "국립중앙박물관 소장품 페이지({page})의 3D 데이터 다운로드 버튼으로 zip 을 받아\n"
        "    {cache} 에 두세요 (zip 은 스크립트가 풉니다)."
    ),
}


def download(url, dest, tries=4):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    for i in range(tries):
        try:
            print(f"  받는 중: {url}")
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=600) as r, open(dest + ".part", "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            os.replace(dest + ".part", dest)
            return
        except Exception as e:  # noqa: BLE001 — 네트워크 오류는 다시 시도
            print(f"  실패 ({e}), {2 ** i}초 뒤 다시")
            time.sleep(2 ** i)
    raise SystemExit(f"받지 못함: {url}")


def find_model(folder):
    """zip 을 푼 폴더에서 가장 큰 모델 파일 하나."""
    best = None
    for dirpath, _, files in os.walk(folder):
        for name in files:
            if name.lower().endswith(MODEL_EXTS):
                p = os.path.join(dirpath, name)
                if best is None or os.path.getsize(p) > os.path.getsize(best):
                    best = p
    return best


def _extract_nested(folder, rel):
    """rel 이 아직 없으면 그 위 경로 중 '<폴더>.zip' 이 있는 곳을 풀어 만든다 (zip 안의 zip)."""
    path = os.path.join(folder, rel)
    parts = rel.split("/")
    for k in range(len(parts) - 1, 0, -1):
        if os.path.exists(path):
            break
        sub = os.path.join(folder, *parts[:k])
        if not os.path.isdir(sub) and os.path.exists(sub + ".zip"):
            with zipfile.ZipFile(sub + ".zip") as z:
                z.extractall(sub)
    return path


def resolve_parts(item, folder):
    """item["parts"] 를 절대 경로로. 빠진 파일이 있으면 None (안내 출력)."""
    out = []
    for part in item["parts"]:
        abs_part = {k: _extract_nested(folder, v) for k, v in part.items()}
        missing = [v for v in abs_part.values() if not os.path.exists(v)]
        if missing:
            print(f"  [{item['id']}] zip 안에 없음: {', '.join(missing)}")
            return None
        out.append(abs_part)
    return out


def resolve_source(item, fetch):
    """원본 부분 목록 [{model, color?, normal?}]. 없으면 None (안내 출력)."""
    cache = os.path.join(CACHE, item["cache"])
    if not os.path.exists(cache):
        if item.get("url") and fetch:
            download(item["url"], cache)
        else:
            how = MANUAL.get(item["kind"], "원본을 {cache} 에 두세요.")
            print(f"  [{item['id']}] 원본 없음 — " + how.format(page=item.get("page", ""), cache=cache))
            return None
    if cache.lower().endswith(".zip"):
        folder = cache[:-4]
        if not os.path.isdir(folder):
            with zipfile.ZipFile(cache) as z:
                z.extractall(folder)
        if item.get("parts"):
            return resolve_parts(item, folder)
        model = find_model(folder)
        if not model:
            print(f"  [{item['id']}] zip 안에 모델 파일({', '.join(MODEL_EXTS)})이 없음: {folder}")
            return None
        return [{"model": model}]
    return [{"model": cache}]


def run_blender(blender, item, parts):
    cmd = [
        blender, "--background", "--factory-startup", "--python", BLENDER_SCRIPT, "--",
        "--out", OUT_DIR, "--id", item["id"],
        "--faces", str(item["faces"]), "--lo-faces", str(LO_FACES),
        "--tex", str(item.get("tex", TEX)), "--lo-tex", str(LO_TEX), "--credit", item["credit"],
    ]
    for part in parts:
        cmd += ["--part", "|".join([part["model"], part.get("color", ""), part.get("normal", "")])]
    if item["cast"]:
        cmd.append("--cast")
    mat = item.get("material")
    if mat:
        cmd += ["--material", f"{mat.get('color', '')}:{mat.get('roughness', '')}"]
    print(f"  [{item['id']}] Blender 변환")
    r = subprocess.run(cmd, capture_output=True, text=True)
    log = os.path.join(CACHE, "logs", item["id"] + ".log")
    os.makedirs(os.path.dirname(log), exist_ok=True)
    with open(log, "w") as f:
        f.write(r.stdout + "\n" + r.stderr)
    for line in r.stdout.splitlines():
        if line.startswith("[museum]"):
            print("    " + line)
    if r.returncode != 0 or not os.path.exists(os.path.join(OUT_DIR, item["id"] + ".glb")):
        raise SystemExit(f"Blender 실패: {item['id']} (로그: {log})")
    for name in (item["id"] + ".glb", item["id"] + "-lo.glb"):
        n = drop_sourceless_textures(os.path.join(OUT_DIR, name))
        if n:
            print(f"    {name}: 이미지 없는 텍스처 {n}개 지움")


def _texture_source(t):
    if "source" in t:
        return t["source"]
    return (t.get("extensions") or {}).get("EXT_texture_webp", {}).get("source")


def _remap_texture_refs(node, remap):
    """재질 안의 "...Texture": {"index": i} 를 remap 으로 바꾸고, 지운 텍스처를 가리키던 것은 뺀다"""
    if isinstance(node, dict):
        for k in list(node):
            v = node[k]
            if k.endswith("Texture") and isinstance(v, dict) and "index" in v:
                if remap.get(v["index"]) is None:
                    del node[k]
                else:
                    v["index"] = remap[v["index"]]
            else:
                _remap_texture_refs(v, remap)
    elif isinstance(node, list):
        for v in node:
            _remap_texture_refs(v, remap)


def drop_sourceless_textures(path):
    """Blender 가 이미지를 못 옮긴 텍스처(source 없음)를 지운다 — 하나라도 있으면 three GLTFLoader 가 모델 전체를 못 읽는다.
    Apollo 11·링컨 마스크의 오클루전 맵이 이렇게 나온다. 바이너리 덩어리는 그대로 두고 JSON 만 고친다."""
    with open(path, "rb") as f:
        data = f.read()
    json_len, json_type = struct.unpack("<II", data[12:20])
    assert json_type == 0x4E4F534A, path
    doc = json.loads(data[20 : 20 + json_len])
    images = len(doc.get("images", []))
    textures = doc.get("textures", [])
    remap, kept = {}, []
    for i, t in enumerate(textures):
        src = _texture_source(t)
        if src is None or src >= images:
            remap[i] = None
        else:
            remap[i] = len(kept)
            kept.append(t)
    if len(kept) == len(textures):
        return 0
    if kept:
        doc["textures"] = kept
    else:
        doc.pop("textures", None)
    _remap_texture_refs(doc.get("materials", []), remap)
    body = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    body += b" " * (-len(body) % 4)
    rest = data[20 + json_len :]
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(body) + len(rest)) + struct.pack("<II", len(body), 0x4E4F534A) + body + rest
    with open(path, "wb") as f:
        f.write(out)
    return len(textures) - len(kept)


def copy_draco():
    dest = os.path.join(OUT_DIR, "draco")
    os.makedirs(dest, exist_ok=True)
    for name in DRACO_FILES:
        shutil.copy2(os.path.join(DRACO_SRC, name), os.path.join(dest, name))


def report(items):
    mb = lambda p: os.path.getsize(p) / 1e6 if os.path.exists(p) else None  # noqa: E731
    total = 0.0
    bad = False
    print(f"\n{'id':26} {'감상용MB':>8} {'전시실MB':>8}")
    for item in items:
        hi = mb(os.path.join(OUT_DIR, item["id"] + ".glb"))
        lo = mb(os.path.join(OUT_DIR, item["id"] + "-lo.glb"))
        if hi is None:
            print(f"{item['id']:26} {'없음':>8}")
            continue
        total += hi
        flag = "  ← 5MB 넘음" if hi > MAX_ONE_MB else ""
        bad |= hi > MAX_ONE_MB
        print(f"{item['id']:26} {hi:8.2f} {lo or 0:8.2f}{flag}")
    print(f"{'합계(감상용)':26} {total:8.2f}" + ("  ← 40MB 넘음" if total > MAX_TOTAL_MB else ""))
    return not bad and total <= MAX_TOTAL_MB


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*", help="이 id 들만")
    ap.add_argument("--skip-fetch", action="store_true", help="받지 않고 캐시에 있는 것만 변환")
    ap.add_argument("--fetch-only", action="store_true", help="받기만 하고 변환하지 않음")
    args = ap.parse_args()

    with open(SOURCES) as f:
        items = json.load(f)["items"]
    todo = [i for i in items if not args.only or i["id"] in args.only]
    blender = os.environ.get("BLENDER", DEFAULT_BLENDER)
    if not args.fetch_only and not os.path.exists(blender):
        raise SystemExit(f"Blender 가 없습니다: {blender} (brew install --cask blender, 또는 BLENDER=경로)")

    os.makedirs(OUT_DIR, exist_ok=True)
    skipped = []
    for item in todo:
        src = resolve_source(item, fetch=not args.skip_fetch)
        if not src:
            skipped.append(item["id"])
            continue
        if not args.fetch_only:
            run_blender(blender, item, src)

    if args.fetch_only:
        return
    copy_draco()
    ok = report(items)
    if skipped:
        print("\n원본이 없어 건너뜀: " + ", ".join(skipped))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
