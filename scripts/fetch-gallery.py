#!/usr/bin/env python3
"""허공 미술관(air-gallery) 작품 이미지 받아 오기. 한 번 돌리는 스크립트.

- 각 미술관 API 로 퍼블릭 도메인(메트로폴리탄 isPublicDomain) / CC0(클리블랜드 share_license_status) 를
  다시 확인하고, 아니면 실패로 멈춘다.
- 가장 큰 공개 원본을 받아 public/gallery/<id>.jpg (긴 변 5000px 초과일 때만 줄임) 와
  public/gallery/<id>-s.jpg (긴 변 640px) 를 프로그레시브 JPEG 품질 82 로 만든다.
- 메타데이터를 src/experiments/air-gallery/artworks.data.json 에 쓴다. 한국어 제목·설명은 artworks.ko.ts 에 손으로 쓴다.
- 받은 원본(클리블랜드 TIFF 는 한 점에 약 55MB)은 --cache 폴더에만 두고 저장소에 넣지 않는다.

필요: Python 3, Pillow.  사용: python3 scripts/fetch-gallery.py [--cache DIR] [--force]
"""
import argparse
import json
import os
import sys
import tempfile
import time
import urllib.request

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "gallery")
DATA = os.path.join(ROOT, "src", "experiments", "air-gallery", "artworks.data.json")
UA = "gesture-lab-air-gallery/1.0 (one-off image fetch)"
MET = "https://collectionapi.metmuseum.org/public/collection/v1/objects/"
CMA = "https://openaccess-api.clevelandart.org/api/artworks/"
FULL_MAX = 5000
THUMB_MAX = 640
QUALITY = 82

# 설계 7절의 20점 (순서 = 설계 표 순서)
WORKS = [
    ("met", 436535), ("met", 436532), ("met", 436528), ("met", 436524), ("met", 437980),
    ("cma", 136510), ("cma", 135382), ("cma", 125234), ("cma", 95272),
    ("met", 436947), ("met", 436965), ("met", 436944),
    ("met", 435868), ("met", 435882), ("met", 435875),
    ("met", 438817), ("met", 436155), ("met", 436121),
    ("met", 437430), ("met", 437427),
]


def request(url, tries=6):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as e:  # 메트로폴리탄은 간헐적으로 403 을 낸다
            last = e
            print(f"  ! {url} -> {e} (다시 {i + 1})", file=sys.stderr)
            time.sleep(2 * (i + 1))
    raise SystemExit(f"요청 실패: {url}: {last}")


def get_json(url):
    return json.loads(request(url))


def download(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    data = request(url)
    tmp = path + ".part"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def save_jpeg(img, path, max_side):
    w, h = img.size
    if max(w, h) > max_side:
        k = max_side / max(w, h)
        img = img.resize((round(w * k), round(h * k)), Image.LANCZOS)
    icc = img.info.get("icc_profile")
    kw = {"quality": QUALITY, "progressive": True, "optimize": True}
    if icc:
        kw["icc_profile"] = icc
    img.save(path, "JPEG", **kw)
    return img.size


def met_meta(oid):
    d = get_json(f"{MET}{oid}")
    if d.get("isPublicDomain") is not True:
        raise SystemExit(f"메트로폴리탄 {oid}: 퍼블릭 도메인 표시가 없다. 멈춘다.")
    if not d.get("primaryImage"):
        raise SystemExit(f"메트로폴리탄 {oid}: 원본 이미지 주소가 없다. 멈춘다.")
    return {
        "id": f"met-{oid}",
        "source": "met",
        "objectId": oid,
        "title": d["title"],
        "artist": d["artistDisplayName"],
        "date": d["objectDate"],
        "medium": d["medium"],
        "dimensions": d["dimensions"],
        "museum": "The Metropolitan Museum of Art",
        "credit": d["creditLine"],
        "pageUrl": d["objectURL"],
        "license": "CC0",
    }, d["primaryImage"], d


def cma_meta(oid):
    d = get_json(f"{CMA}{oid}")["data"]
    if d.get("share_license_status") != "CC0":
        raise SystemExit(f"클리블랜드 {oid}: CC0 표시가 없다. 멈춘다.")
    full = (d.get("images") or {}).get("full") or {}
    if not full.get("url"):
        raise SystemExit(f"클리블랜드 {oid}: 원본 이미지 주소가 없다. 멈춘다.")
    creators = d.get("creators") or []
    artist = creators[0]["description"].split(" (")[0] if creators else ""
    return {
        "id": f"cma-{oid}",
        "source": "cma",
        "objectId": oid,
        "accession": d["accession_number"],
        "title": d["title"],
        "artist": artist,
        "date": d["creation_date"],
        "medium": d.get("technique") or "",
        "dimensions": d.get("measurements") or "",
        "museum": "The Cleveland Museum of Art",
        "credit": d.get("credit_line") or "",
        "pageUrl": d["url"],
        "license": "CC0",
    }, full["url"], d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(tempfile.gettempdir(), "air-gallery-cache"))
    ap.add_argument("--force", action="store_true", help="이미 만든 JPEG 도 다시 만든다")
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    # 클리블랜드 원본 TIFF 중 가장 큰 것(빨간 머릿수건)이 약 1.7억 화소다. Pillow 는 이 값의 2배를 넘으면 멈춘다
    Image.MAX_IMAGE_PIXELS = 100_000_000

    out = []
    for source, oid in WORKS:
        meta, url, raw = (met_meta if source == "met" else cma_meta)(oid)
        with open(os.path.join(a.cache, f"{meta['id']}.json"), "w") as f:
            json.dump(raw, f, ensure_ascii=False, indent=1)
        ext = os.path.splitext(url.split("?")[0])[1] or ".jpg"
        src = os.path.join(a.cache, meta["id"] + ext)
        print(f"{meta['id']}: {meta['title']}", file=sys.stderr)
        full_path = os.path.join(OUT_DIR, f"{meta['id']}.jpg")
        thumb_path = os.path.join(OUT_DIR, f"{meta['id']}-s.jpg")
        if a.force or not (os.path.exists(full_path) and os.path.exists(thumb_path)):
            download(url, src)
            with Image.open(src) as im:
                im.load()
                icc = im.info.get("icc_profile")
                img = im.convert("RGB")
                if icc:
                    img.info["icc_profile"] = icc
            save_jpeg(img, full_path, FULL_MAX)
            save_jpeg(img, thumb_path, THUMB_MAX)
        with Image.open(full_path) as f:
            meta["width"], meta["height"] = f.size
        with Image.open(thumb_path) as t:
            meta["thumbWidth"], meta["thumbHeight"] = t.size
        out.append(meta)
        time.sleep(0.3)

    with open(DATA, "w") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write("\n")
    total = sum(os.path.getsize(os.path.join(OUT_DIR, n)) for n in os.listdir(OUT_DIR))
    print(f"{len(out)}점 저장, public/gallery 합계 {total / 1e6:.1f}MB", file=sys.stderr)


if __name__ == "__main__":
    main()
