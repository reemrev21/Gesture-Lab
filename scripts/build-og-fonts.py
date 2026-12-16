#!/usr/bin/env python3
"""OG 이미지(src/app/**/opengraph-image.tsx)에 쓰는 한글 폰트 만들기. 한 번 돌리는 스크립트.

next/og 의 ImageResponse 는 ttf/otf/woff 만 읽고, 기본 글꼴에는 한글이 없다.
원본 한글 폰트는 한 벌에 3MB 안팎이라, 쓸 글자만 남긴 부분 폰트를 assets/og/ 에 둔다.

- Hahmlet: 가변 폰트를 굵기 600 하나로 고정한 뒤 줄인다 (satori 는 가변 축을 읽지 않는다)
- IBM Plex Sans KR Regular: OFL 의 예약 글꼴 이름(Reserved Font Name) "Plex" 는 수정본(부분 폰트도 해당)에
  쓸 수 없어서, 글꼴 안의 이름과 파일 이름을 "Gesture Lab OG Sans" 로 바꾼다
- 남기는 글자
  - 둘 다: 출력 가능한 ASCII, 자주 쓰는 문장 부호, src/lib/archive/experiments.ts 와 OG 파일들에 실제로 나오는 모든 글자
  - Plex(요약·머리말)는 KS X 1001 한글 2,350자를 더 넣는다. Hahmlet(제목)은 획이 많아 실제 쓰는 글자만 둔다
- Hahmlet 에 넣은 글자 목록을 assets/og/hahmlet-chars.txt 에 쓴다. src/lib/og.test.ts 가 실험 제목의 글자가
  모두 들어 있는지 확인하므로, 새 실험을 넣고 테스트가 실패하면 이 스크립트를 다시 돌리면 된다.

필요: Python 3, fonttools (pip install fonttools)
원본은 ~/.cache/gesture-lab-og/ 에 한 번만 받는다 (Google Fonts 저장소, SIL OFL 1.1).
"""

import os
import sys
import urllib.request

try:
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
except ImportError:
    sys.exit("fonttools 가 필요합니다: pip install fonttools")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "og")
CACHE = os.path.join(os.path.expanduser("~"), ".cache", "gesture-lab-og")

GF = "https://github.com/google/fonts/raw/main/ofl"
SOURCES = {
    "hahmlet": (f"{GF}/hahmlet/Hahmlet%5Bwght%5D.ttf", "Hahmlet[wght].ttf"),
    "plex": (f"{GF}/ibmplexsanskr/IBMPlexSansKR-Regular.ttf", "IBMPlexSansKR-Regular.ttf"),
    "license": (f"{GF}/hahmlet/OFL.txt", "OFL-Hahmlet.txt"),
    "license-plex": (f"{GF}/ibmplexsanskr/OFL.txt", "OFL-IBMPlexSansKR.txt"),
}

# 글자를 모을 파일. OG 이미지에 들어갈 문구는 모두 여기 있다
TEXT_FILES = [
    "src/lib/archive/experiments.ts",
    "src/lib/archive/experiments.en.ts",
    "src/components/site/og-images.tsx",
    "src/lib/og.tsx",
]

PUNCT = "·—–…‘’“”→←↔×°※「」『』《》〈〉・"


def fetch(key: str) -> str:
    url, name = SOURCES[key]
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        print(f"받는 중: {name}")
        urllib.request.urlretrieve(url, path)
    return path


def ks_x_1001_hangul() -> set[int]:
    # KS X 1001 에 있는 2,350자는 2바이트다. 파이썬 euc-kr 은 나머지 음절도 8바이트 조합형으로 바꿔 주므로 길이로 가린다
    return {cp for cp in range(0xAC00, 0xD7A4) if len(chr(cp).encode("euc-kr")) == 2}


def used_chars() -> set[int]:
    cps = set(range(0x20, 0x7F))
    cps.update(ord(c) for c in PUNCT)
    for rel in TEXT_FILES:
        path = os.path.join(ROOT, rel)
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                cps.update(ord(c) for c in f.read() if ord(c) >= 0x20 and c not in "​﻿")
    return cps


def rename(font: TTFont, family: str, style: str) -> None:
    """글꼴 이름(name ID 1·2·3·4·6·16·17)을 바꾼다. 저작권(0)·라이선스(13·14) 이름표는 그대로 둔다."""
    ps = f"{family}-{style}".replace(" ", "")
    names = {1: family, 2: style, 3: f"{ps};subset", 4: f"{family} {style}", 6: ps}
    table = font["name"]
    for nid in (16, 17):
        table.removeNames(nameID=nid)
    for record in list(table.names):
        if record.nameID in names:
            table.setName(names[record.nameID], record.nameID, record.platformID, record.platEncID, record.langID)


def build(font: TTFont, cps: set[int], out_name: str) -> None:
    opts = subset.Options()
    opts.layout_features = ["kern", "liga", "ccmp", "locl"]
    opts.name_IDs = ["*"]  # 저작권·라이선스 이름표를 남긴다 (OFL)
    opts.notdef_outline = True
    opts.hinting = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=cps)
    sub.subset(font)
    path = os.path.join(OUT, out_name)
    font.save(path)
    print(f"{out_name}: {os.path.getsize(path) / 1024:.0f} KB")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    used = used_chars()
    plex_cps = used | ks_x_1001_hangul()
    print(f"글자: Hahmlet {len(used)}개, OG Sans(Plex) {len(plex_cps)}개")

    hahmlet = instancer.instantiateVariableFont(TTFont(fetch("hahmlet")), {"wght": 600})
    build(hahmlet, used, "Hahmlet-SemiBold.subset.ttf")
    plex = TTFont(fetch("plex"))
    rename(plex, "Gesture Lab OG Sans", "Regular")
    build(plex, plex_cps, "GestureLabOGSans-Regular.ttf")

    # 실제로 글리프가 있는 글자만 적는다 (원본에 없는 글자는 빠진다)
    cmap = TTFont(os.path.join(OUT, "Hahmlet-SemiBold.subset.ttf")).getBestCmap()
    with open(os.path.join(OUT, "hahmlet-chars.txt"), "w", encoding="utf-8") as f:
        f.write("".join(sorted(chr(cp) for cp in cmap if cp > 0x20)) + "\n")

    for key in ("license", "license-plex"):
        src = fetch(key)
        with open(src, encoding="utf-8") as f, open(os.path.join(OUT, SOURCES[key][1]), "w", encoding="utf-8") as g:
            g.write(f.read())


if __name__ == "__main__":
    main()
