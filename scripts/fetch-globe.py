#!/usr/bin/env python3
"""손짓 지구본(gesture-globe) 데이터 받아 오기. 한 번 돌리는 스크립트.

- Natural Earth 1:50m 나라 경계(geojson)를 받아 ADM0_A3 코드별로 모아 public/globe/borders.json 을 만든다.
  좌표는 소수 둘째 자리 도 단위, 다각형마다 bbox 와 고리 목록(첫 고리 = 바깥 테두리, 나머지 = 구멍)을 둔다.
- NASA Blue Marble Next Generation(지형·수심 포함, 2004년 12월) 21600x10800 JPG 를 받아
  public/globe/earth-8k.jpg (8192x4096), earth-4k.jpg (4096x2048) 프로그레시브 JPEG 로 줄인다.
  두 파일 합이 10MB 이하가 되는 가장 높은 품질(80부터 내려감)을 쓴다.
- 받은 원본(약 30MB)은 --cache 폴더에만 두고 저장소에 넣지 않는다.

필요: Python 3, Pillow.  사용: python3 -I scripts/fetch-globe.py [--cache DIR] [--force]
"""
import argparse
import json
import os
import sys
import time
import urllib.request

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "globe")
UA = "gesture-lab-gesture-globe/1.0 (one-off data fetch)"

# natural-earth-vector v5.1.2 태그 (확인한 시점에 살아 있음)
BORDERS_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    "v5.1.2/geojson/ne_50m_admin_0_countries.geojson"
)
# NASA 지구관측소(Visible Earth 가 science.nasa.gov 로 옮겨 간 뒤의 에셋 주소).
# 출처 페이지: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry
BLUE_MARBLE_URL = (
    "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/"
    "bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg"
)

# 소말릴란드 -> 소말리아, 북키프로스 -> 키프로스
MERGE = {"SOL": "SOM", "CYN": "CYP"}
SIZES = [("earth-8k.jpg", (8192, 4096)), ("earth-4k.jpg", (4096, 2048))]
MAX_TOTAL = 10 * 1024 * 1024


def download(url, dest, force, tries=4):
    if os.path.exists(dest) and not force:
        print(f"  캐시 사용: {dest}")
        return
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as r, open(dest + ".part", "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            os.replace(dest + ".part", dest)
            return
        except Exception as e:
            last = e
            print(f"  ! {url} -> {e} (다시 {i + 1})", file=sys.stderr)
            time.sleep(2 * (i + 1))
    raise SystemExit(f"받기 실패: {url}: {last}")


def clean_ring(ring):
    """소수 둘째 자리로 반올림, 이어진 중복점 제거, 닫힌 고리 유지. 4점 미만이면 None."""
    pts = []
    for p in ring:
        q = (round(p[0], 2), round(p[1], 2))
        if not pts or pts[-1] != q:
            pts.append(q)
    if pts and pts[0] != pts[-1]:
        pts.append(pts[0])
    if len(pts) < 4:
        return None
    return pts


def build_borders(src):
    with open(src, encoding="utf-8") as f:
        gj = json.load(f)
    by_code = {}
    order = []
    for feat in gj["features"]:
        props = feat["properties"]
        code = props.get("ADM0_A3")
        if not code or code == "-99":
            raise SystemExit(f"ADM0_A3 없음: {props.get('NAME')}")
        code = MERGE.get(code, code)
        geom = feat["geometry"]
        polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for poly in polys:
            rings = [clean_ring(r) for r in poly]
            if rings[0] is None:
                continue  # 바깥 테두리가 사라진 조각
            rings = [r for r in rings if r is not None]
            xs = [p[0] for p in rings[0]]
            ys = [p[1] for p in rings[0]]
            flat = [[c for p in r for c in p] for r in rings]
            entry = {"bbox": [min(xs), min(ys), max(xs), max(ys)], "rings": flat}
            if code not in by_code:
                by_code[code] = []
                order.append(code)
            by_code[code].append(entry)
    return {"v": 1, "features": [{"code": c, "polys": by_code[c]} for c in order]}


def build_images(src):
    Image.MAX_IMAGE_PIXELS = None
    img = Image.open(src).convert("RGB")
    if img.size != (21600, 10800):
        raise SystemExit(f"예상과 다른 크기: {img.size}")
    resized = [(name, img.resize(size, Image.LANCZOS)) for name, size in SIZES]
    for q in range(80, 40, -5):
        total = 0
        for name, im in resized:
            path = os.path.join(OUT_DIR, name)
            im.save(path, "JPEG", quality=q, progressive=True, optimize=True)
            total += os.path.getsize(path)
        print(f"  품질 {q}: 합계 {total / 1e6:.2f}MB")
        if total <= MAX_TOTAL:
            return q
    raise SystemExit("10MB 이하로 줄일 수 없음")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.expanduser("~/.cache/gesture-globe"))
    ap.add_argument("--force", action="store_true", help="캐시가 있어도 다시 받기")
    args = ap.parse_args()
    os.makedirs(args.cache, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    print("국경 받기")
    gj = os.path.join(args.cache, "ne_50m_admin_0_countries.geojson")
    download(BORDERS_URL, gj, args.force)
    data = build_borders(gj)
    out = os.path.join(OUT_DIR, "borders.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))

    print("위성 이미지 받기")
    jpg = os.path.join(args.cache, "world.topo.bathy.200412.3x21600x10800.jpg")
    download(BLUE_MARBLE_URL, jpg, args.force)
    q = build_images(jpg)

    codes = [f["code"] for f in data["features"]]
    print(f"피처 {len(codes)}개: {' '.join(sorted(codes))}")
    for name in ["borders.json"] + [n for n, _ in SIZES]:
        print(f"{name}: {os.path.getsize(os.path.join(OUT_DIR, name)) / 1e6:.2f}MB")
    print(f"JPEG 품질 {q}")


if __name__ == "__main__":
    main()
